// 傷亡估計:讀歐盟 GHSL 的人口與建築體積網格(約 90 公尺一格),推估白天與夜晚各有多少人,再依每一處的震波強度乘上傷亡比例
const People = (() => {
  // 每一種資料都是涵蓋整個地球的大檔案,切成 512 × 512 的小塊;只讀落點周圍的幾塊
  const ROOT = 'https://jrc-ghsl.s3.eu-central-1.amazonaws.com/', RAD = Math.PI / 180, RE = 6371e3, KM = RE * RAD / 1000;
  const url = (set, res) => { const N = set.toUpperCase().replace(/-/g, '_'); return `${ROOT}${set}/r2023a/4326/${res}asec/2025/${N}_E2025_GLOBE_R2023A_4326_${res}ss_V1_0.tif`; };
  const POP = 'ghs-pop', NRES = 'ghs-built-v-nres', VOL = 'ghs-built-v';
  async function read(file, from, n) {
    const r = await fetch(file, { headers: { Range: `bytes=${from}-${from + n - 1}` }, signal: AbortSignal.timeout?.(3e4) }); if (r.status !== 206) throw Error('HTTP ' + r.status);
    return r.arrayBuffer();
  }
  // TIFF 檔頭(一般與 BigTIFF 兩種):找出網格的大小、起點,以及每一小塊放在哪裡
  const heads = new Map();
  function open(file) {
    let h = heads.get(file); if (h) return h;
    h = read(file, 0, 4096).then(b => {
      const v = new DataView(b), u16 = o => v.getUint16(o, true), u32 = o => v.getUint32(o, true), big = u16(2) === 43, ptr = o => big ? Number(v.getBigUint64(o, true)) : u32(o); if (u16(0) !== 0x4949 || !big && u16(2) !== 42) throw Error('網格資料格式不符');
      const at = ptr(big ? 8 : 4), tag = {}, n = big ? ptr(at) : u16(at); for (let i = 0; i < n; i++) { const o = at + (big ? 8 + i * 20 : 2 + i * 12), p = o + (big ? 12 : 8); tag[u16(o)] = { t: u16(o + 2), v: u16(o + 2) === 3 ? u16(p) : u16(o + 2) === 4 ? u32(p) : ptr(p), ptr: ptr(p) }; }
      // 只認得這幾份檔案的寫法:64 位元浮點數或 32 位元整數、Deflate 壓縮、不做差分
      const float = tag[258].v === 64 && tag[339].v === 3; if (!float && (tag[258].v !== 32 || tag[339].v !== 1) || tag[259].v !== 8 || tag[317] && tag[317].v !== 1) throw Error('網格資料格式不符');
      const f = o => v.getFloat64(o, true), S = tag[322].v, px = tag[33550].ptr, o = tag[33922].ptr; return { file, float, S, H: tag[257].v, across: Math.ceil(tag[256].v / S), offs: tag[324].ptr, wide: tag[324].t === 16, lens: tag[325].ptr, px: f(px), py: f(px + 8), lon: f(o + 24), lat: f(o + 32) };
    }).catch(e => { heads.delete(file); throw e; });
    heads.set(file, h); return h;
  }
  const tiles = new Map();
  function tile(h, i) {
    const key = h.file + i; let t = tiles.get(key); if (t) { tiles.delete(key); tiles.set(key, t); return t; }
    t = (async () => {
      const w = h.wide ? 8 : 4, [a, b] = await Promise.all([read(h.file, h.offs + w * i, w), read(h.file, h.lens + 4 * i, 4)]), v = new DataView(a), z = await read(h.file, h.wide ? Number(v.getBigUint64(0, true)) : v.getUint32(0, true), new DataView(b).getUint32(0, true));
      const raw = await new Response(new Blob([z]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer(); return Float32Array.from(h.float ? new Float64Array(raw) : new Uint32Array(raw));
    })().catch(e => { tiles.delete(key); throw e; });
    tiles.set(key, t); if (tiles.size > 36) tiles.delete(tiles.keys().next().value); return t;
  }
  // 讀落點四周 R 公尺內的一種網格。傳回 (x, z) → 那一格的數值除以格子面積,x 向東、z 向南(公尺)
  async function grid(file, lat, lon, R) {
    const h = await open(file), cos = Math.cos(lat * RAD), turn = Math.round(360 / h.px), col = x => (lon + x / (RE * cos * RAD) - h.lon) / h.px, row = z => (h.lat - lat + z / (RE * RAD)) / h.py, S = h.S, got = new Map(), wait = [];
    const id = (c, r) => Math.floor(r / S) * h.across + Math.floor(c / S), wrap = c => (Math.floor(c) % turn + turn) % turn;
    for (let r = Math.floor(row(-R) / S); r <= Math.floor(row(R) / S); r++) for (let c = Math.floor(col(-R)); ; c = Math.min(c + S, Math.floor(col(R)))) { const k = id(wrap(c), r * S); if (r >= 0 && r * S < h.H && !got.has(k)) { got.set(k, null); wait.push(tile(h, k).then(t => got.set(k, t))); } if (c >= Math.floor(col(R))) break; }
    await Promise.all(wait); const cell = h.px * RAD * RE * cos * h.py * RAD * RE;
    return (x, z) => { const c = wrap(col(x)), r = Math.floor(row(z)), v = got.get(id(c, r))?.[r % S * S + c % S]; return v > 0 ? v / cell : 0; };
  }

  // ---------- 日夜人口 ----------
  // GHS-POP 是居住人口,當作深夜。平日白天假設 AWAY 的人離家上班、上學或外出,去處依非住宅建築的體積與距離分配,總人數不變。
  // 市中心的辦公樓常被資料歸為住宅:每人分到的「住宅」體積遠高於當地平均時,多出來的部分取 SHARE 當作辦公與商業用途。
  // 參數以東京、倫敦、紐約、台灣共 28 個區的官方日夜人口校準:DIST 為通勤距離的尺度(公里),CROWD 讓工作地點往大量聚集的地方集中
  const AWAY = .6, DIST = 4, SHARE = .3, SPARE = .5, CROWD = .6, FAR = 20;
  async function town(lat, lon, R) {
    const near = Math.ceil(R / 1000) + 1, half = near + 2 * FAR, N = 2 * half + 1, W = half * 1000 + 500, [p, n, v] = await Promise.all([POP, NRES, VOL].map(s => grid(url(s, 30), lat, lon, W + 1000)));
    // 換成 1 公里的方格;每格取 4 點平均
    const P = new Float32Array(N * N), J = new Float32Array(N * N), G = new Float32Array(N * N), F = new Float32Array(N * N), res = new Float32Array(N * N), non = new Float32Array(N * N); let sp = 0, sv = 0;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const o = j * N + i; let a = 0, b = 0, c = 0; for (const [e, f] of [[-250, -250], [250, -250], [-250, 250], [250, 250]]) { const x = (i - half) * 1000 + e, z = (j - half) * 1000 + f; a += p(x, z); b += n(x, z); c += v(x, z); } P[o] = a * 2.5e5; non[o] = b * 2.5e5; res[o] = Math.max(0, c - b) * 2.5e5; sp += P[o]; sv += res[o]; }
    if (sp < 1) return null; const each = sv / sp;
    for (let o = 0; o < N * N; o++) { F[o] = res[o] > 0 ? SHARE * Math.max(0, 1 - SPARE * each * P[o] / res[o]) : 0; const m = non[o] + F[o] * res[o]; G[o] = (m / 1e6 + 1e-3) ** CROWD; J[o] = m * G[o]; }
    const K = []; for (let b = -FAR; b <= FAR; b++) for (let a = -FAR; a <= FAR; a++) { const d = Math.hypot(a, b); if (d <= FAR) K.push([a, b, Math.exp(-d / DIST)]); }
    const near2 = (A, m, B) => { for (let j = m; j < N - m; j++) for (let i = m; i < N - m; i++) { let s = 0; for (const [a, b, k] of K) s += k * A[(j + b) * N + i + a]; B[j * N + i] = s; } return B; };
    // 每個住處把外出的人分給附近的去處,再從去處加總。附近沒有去處時留在原地
    const A = near2(J, FAR, new Float32Array(N * N)), Q = new Float32Array(N * N), stay = new Float32Array(N * N).fill(1); for (let o = 0; o < N * N; o++) if (A[o] > 1) { Q[o] = AWAY * P[o] / A[o]; stay[o] = 1 - AWAY; }
    const I = near2(Q, 2 * FAR, new Float32Array(N * N)); for (let o = 0; o < N * N; o++) I[o] *= G[o];
    const at = (T, x, z) => { const u = Math.min(N - 1.001, Math.max(0, x / 1000 + half)), w = Math.min(N - 1.001, Math.max(0, z / 1000 + half)), i = Math.floor(u), j = Math.floor(w), f = u - i, g = w - j, o = j * N + i; return (T[o] * (1 - f) + T[o + 1] * f) * (1 - g) + (T[o + N] * (1 - f) + T[o + N + 1] * f) * g; };
    return (x, z, pop, nres, vol) => at(stay, x, z) * pop + at(I, x, z) * (nres + at(F, x, z) * Math.max(0, vol - nres));
  }
  // 傳回 (x, z) → [夜晚, 平日白天] 每平方公尺的人數
  async function load(lat, lon, R) {
    if (lat > 84 || lat < -60) return () => [0, 0]; // 這些地方沒有常住人口
    const [p, n, v, day] = await Promise.all([...[POP, NRES, VOL].map(s => grid(url(s, 3), lat, lon, R)), town(lat, lon, R)]);
    return (x, z) => { const a = p(x, z); return [a, day ? day(x, z, a, n(x, z), v(x, z)) : a]; };
  }
  // 平日各時刻有多少外出的人已經離家,0 為深夜、1 為上班時間(假設值)
  const CLOCK = [[0, 0], [5.5, 0], [9, 1], [16.5, 1], [19, .45], [23, 0], [24, 0]];
  function out(hour) { let i = 1; while (i < CLOCK.length - 1 && CLOCK[i][0] < hour) i++; const [a, p] = CLOCK[i - 1], [b, q] = CLOCK[i]; return p + (q - p) * Math.min(1, Math.max(0, (hour - a) / (b - a))); }

  // 死亡與受傷的比例,取自美國國會技術評估局《The Effects of Nuclear War》(1979) 的底特律案例:12 psi 以上、5 到 12、2 到 5、1 到 2 psi
  const DEAD = [1, .5, .05, 0], HURT = [0, .4, .45, .25];
  const levels = hit => [hit.r12, hit.r5, hit.r2, hit.r1];
  // 要讀多大範圍的人口
  const reach = hit => Math.max(hit.r1 * 1.3, hit.rim * 1.1, hit.field ? hit.field.H : 0);
  // k:災害半徑的倍數,用來估計上下限。傳回夜晚與平日白天各自的 [死亡, 受傷, 範圍內的人數]
  function toll(hit, dens, k = 1) {
    const lv = levels(hit).map(r => r * k), N = 360, R = Math.max(lv[3], hit.rim, hit.field ? hit.field.H : 0), step = 2 * R / N, all2 = [[0, 0, 0], [0, 0, 0]];
    const add = (o, i, n) => { o[0] += n * DEAD[i]; o[1] += n * HURT[i]; o[2] += n; };
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = (i + .5) * step - R, z = (j + .5) * step - R, r = Math.hypot(x, z), d = r < hit.rim ? 0 : hit.at ? hit.at(x, z)[0] : r; if (d >= lv[3]) continue;
      const [n, m] = dens(x, z), q = d < lv[0] ? 0 : d < lv[1] ? 1 : d < lv[2] ? 2 : 3; if (n) add(all2[0], q, n * step * step); if (m) add(all2[1], q, m * step * step);
    }
    // 碎片散得很開時,每塊的範圍比格子還小,改為逐塊相加,並扣掉重疊
    const ps = hit.pieces; if (!ps || ps[0].r1 * k > 3 * hit.field.cell) return all2;
    const sum = [[0, 0, 0], [0, 0, 0]], far = ps.map(p => p.far + p.r1 * k).sort((a, b) => a - b)[Math.floor((ps.length - 1) * .93)]; let all = 0;
    for (const p of ps) { let past = 0; const n = dens(p.x, p.z); lv.forEach((l, i) => { const a = Math.PI * Math.max(l * p.r1 / hit.r1, p.rim) ** 2; for (const t of [0, 1]) add(sum[t], i, n[t] * (a - past)); past = a; }); all += past; }
    const q = all / (Math.PI * far * far), keep = q > 1e-6 ? (1 - Math.exp(-q)) / q : 1; return sum.map((s, t) => s[2] * keep > all2[t][2] ? s.map(v => v * keep) : all2[t]);
  }
  return { load, toll, reach, out };
})();
