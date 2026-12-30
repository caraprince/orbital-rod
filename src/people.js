// 傷亡估計:讀歐盟 GHS-POP 的人口網格(約 90 公尺一格),再依每一處的震波強度乘上傷亡比例
const People = (() => {
  // 整個地球是一個 12 GB 的檔案,切成 512 × 512 的小塊;只讀落點周圍的幾塊,每塊最多約 1 MB
  const FILE = 'https://jrc-ghsl.s3.eu-central-1.amazonaws.com/ghs-pop/r2023a/4326/3asec/2025/GHS_POP_E2025_GLOBE_R2023A_4326_3ss_V1_0.tif', RAD = Math.PI / 180, RE = 6371e3;
  async function read(from, n) {
    const r = await fetch(FILE, { headers: { Range: `bytes=${from}-${from + n - 1}` }, signal: AbortSignal.timeout?.(3e4) }); if (r.status !== 206) throw Error('HTTP ' + r.status);
    return r.arrayBuffer();
  }
  // BigTIFF 檔頭:找出網格的大小、起點,以及每一小塊放在哪裡
  let head = null;
  const open = () => head ||= read(0, 4096).then(b => {
    const v = new DataView(b), u64 = o => Number(v.getBigUint64(o, true)); if (v.getUint16(0, true) !== 0x4949 || v.getUint16(2, true) !== 43) throw Error('人口資料格式不符');
    const at = u64(8), tag = {}; for (let i = 0, n = u64(at); i < n; i++) { const o = at + 8 + i * 20, t = v.getUint16(o + 2, true); tag[v.getUint16(o, true)] = { n: u64(o + 4), o: o + 12, v: t === 3 ? v.getUint16(o + 12, true) : t === 4 ? v.getUint32(o + 12, true) : u64(o + 12) }; }
    // 只認得這份檔案的寫法:64 位元浮點數、Deflate 壓縮、不做差分
    if (tag[258].v !== 64 || tag[339].v !== 3 || tag[259].v !== 8 || tag[317] && tag[317].v !== 1) throw Error('人口資料格式不符');
    const f = o => v.getFloat64(o, true), S = tag[322].v; return { W: tag[256].v, H: tag[257].v, S, across: Math.ceil(tag[256].v / S), offs: tag[324].v, lens: tag[325].v, px: f(tag[33550].v), py: f(tag[33550].v + 8), lon: f(tag[33922].v + 24), lat: f(tag[33922].v + 32) };
  }).catch(e => { head = null; throw e; });
  const tiles = new Map();
  function tile(h, i) {
    let t = tiles.get(i); if (t) { tiles.delete(i); tiles.set(i, t); return t; }
    t = (async () => {
      const [a, b] = await Promise.all([read(h.offs + 8 * i, 8), read(h.lens + 4 * i, 4)]), z = await read(Number(new DataView(a).getBigUint64(0, true)), new DataView(b).getUint32(0, true));
      const raw = await new Response(new Blob([z]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer(); return Float32Array.from(new Float64Array(raw));
    })().catch(e => { tiles.delete(i); throw e; });
    tiles.set(i, t); if (tiles.size > 12) tiles.delete(tiles.keys().next().value); return t;
  }
  // 讀落點四周 R 公尺內的人口。傳回 (x, z) → 每平方公尺的人數,x 向東、z 向南
  async function load(lat, lon, R) {
    if (lat > 84 || lat < -60) return () => 0; // 這些地方沒有常住人口
    const h = await open(), cos = Math.cos(lat * RAD), turn = Math.round(360 / h.px), col = x => (lon + x / (RE * cos * RAD) - h.lon) / h.px, row = z => (h.lat - lat + z / (RE * RAD)) / h.py, S = h.S, got = new Map(), wait = [];
    const id = (c, r) => Math.floor(r / S) * h.across + Math.floor(c / S), wrap = c => (Math.floor(c) % turn + turn) % turn;
    for (let r = Math.floor(row(-R) / S); r <= Math.floor(row(R) / S); r++) for (let c = Math.floor(col(-R)); ; c = Math.min(c + S, Math.floor(col(R)))) { const k = id(wrap(c), r * S); if (r >= 0 && r * S < h.H && !got.has(k)) { got.set(k, null); wait.push(tile(h, k).then(t => got.set(k, t))); } if (c >= Math.floor(col(R))) break; }
    await Promise.all(wait); const cell = h.px * RAD * RE * cos * h.py * RAD * RE;
    return (x, z) => { const c = wrap(col(x)), r = Math.floor(row(z)), v = got.get(id(c, r))?.[r % S * S + c % S]; return v > 0 ? v / cell : 0; };
  }
  // 死亡與受傷的比例,取自美國國會技術評估局《The Effects of Nuclear War》(1979) 的底特律案例:12 psi 以上、5 到 12、2 到 5、1 到 2 psi
  const DEAD = [1, .5, .05, 0], HURT = [0, .4, .45, .25];
  const levels = hit => [hit.r12, hit.r5, hit.r2, hit.r1];
  // 要讀多大範圍的人口
  const reach = hit => Math.max(hit.r1 * 1.3, hit.rim * 1.1, hit.field ? hit.field.H : 0);
  // k:災害半徑的倍數,用來估計上下限。傳回 [死亡, 受傷, 範圍內的人數]
  function toll(hit, dens, k = 1) {
    const lv = levels(hit).map(r => r * k), N = 360, R = Math.max(lv[3], hit.rim, hit.field ? hit.field.H : 0), step = 2 * R / N, out = [0, 0, 0];
    const add = (o, i, n) => { o[0] += n * DEAD[i]; o[1] += n * HURT[i]; o[2] += n; };
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = (i + .5) * step - R, z = (j + .5) * step - R, r = Math.hypot(x, z), d = r < hit.rim ? 0 : hit.at ? hit.at(x, z)[0] : r; if (d >= lv[3]) continue;
      const n = dens(x, z); if (n) add(out, d < lv[0] ? 0 : d < lv[1] ? 1 : d < lv[2] ? 2 : 3, n * step * step);
    }
    // 碎片散得很開時,每塊的範圍比格子還小,改為逐塊相加,並扣掉重疊
    const ps = hit.pieces; if (!ps || ps[0].r1 * k > 3 * hit.field.cell) return out;
    const sum = [0, 0, 0], far = ps.map(p => p.far + p.r1 * k).sort((a, b) => a - b)[Math.floor((ps.length - 1) * .93)]; let all = 0;
    for (const p of ps) { let past = 0; const n = dens(p.x, p.z); lv.forEach((l, i) => { const a = Math.PI * Math.max(l * p.r1 / hit.r1, p.rim) ** 2; if (n) add(sum, i, n * (a - past)); past = a; }); all += past; }
    const q = all / (Math.PI * far * far), keep = q > 1e-6 ? (1 - Math.exp(-q)) / q : 1; return sum[2] * keep > out[2] ? sum.map(v => v * keep) : out;
  }
  return { load, toll, reach };
})();
