// 自然景物的破壞:陡坡被震落的走山,以及湖水的蒸發與水位下降。長度單位都是公尺,座標以地圖原點為準
const Nature = (() => {
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), smooth = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
  const N = 512;

  // ---------- 走山 ----------
  // 從陡坡挑出崩塌的起點,沿最陡的方向往下流。o:{ X 場景 100 單位的公尺數, rim, r1, wet(x, z) 是否為水面 }
  // 傳回 { data 每格 [高度變化, 範圍, 滑到的秒數, 離中線的距離], half, list 每道崩塌的路線 }
  function slides(hill, o) {
    const { X, rim, r1 } = o, half = 2.2 * X, cell = 2 * half / N, S = 100 / X, step = Math.max(10, X * .02), H = hill.H; if (half > hill.R) return null;
    let q = 90210; const rnd = () => (q = q * 16807 % 2147483647) / 2147483647, grad = (x, z) => [(H(x + step, z) - H(x - step, z)) / (2 * step), (H(x, z + step) - H(x, z - step)) / (2 * step)];
    const seeds = []; for (let i = 0; i < 2600; i++) {
      const a = rnd() * Math.PI * 2, r = rim * 1.3 + (Math.min(1.25 * r1, half * .8) - rim * 1.3) * Math.sqrt(rnd()), x = r * Math.cos(a), z = r * Math.sin(a), tan = Math.hypot(...grad(x, z));
      const push = 1.35 - .85 * r / r1; if (tan > .42 && !o.wet(x, z)) seeds.push({ x, z, r, push, w: Math.min(tan, 1.2) * push * (.75 + .5 * rnd()) });
    }
    seeds.sort((a, b) => b.w - a.w); const list = [], data = new Float32Array(N * N * 4);
    for (const p of seeds) {
      if (list.length >= 14) break; if (list.some(l => l.pts.some(c => Math.hypot(c[0] - p.x, c[1] - p.z) < l.w * 1.5 + X * .05))) continue;
      const max = X * (.3 + .55 * p.push * rnd()), ds = Math.max(cell, max / 90), pts = [];
      // 先往上找到崩崖,再往下一路滑到緩坡
      let x = p.x, z = p.z; for (let s = 0; s < max * .3; s += ds) { const [gx, gz] = grad(x, z), g = Math.hypot(gx, gz); if (g < .3 || o.wet(x, z)) break; pts.unshift([x, z]); x += gx / g * ds; z += gz / g * ds; }
      let ux = 0, uz = 0, slow = 0, top = pts.length; x = p.x; z = p.z; for (let s = 0; s < max && slow < max * .22; s += ds) { if (o.wet(x, z)) slow += ds * 2;
        const [gx, gz] = grad(x, z), g = Math.hypot(gx, gz) || 1e-6; ux = ux * .7 - gx / g * .3; uz = uz * .7 - gz / g * .3; const l = Math.hypot(ux, uz) || 1; x += ux / l * ds; z += uz / l * ds; if (g < .2) slow += ds; pts.push([x, z]);
      }
      const L = pts.length * ds, fall = H(...pts[0]) - H(...pts.at(-1)); if (pts.length < 10 || fall < L * .2) continue;
      const w = Math.max(2.5 * cell, L * (.13 + .1 * rnd())), deep = w * .24, t0 = p.r * S / 46 + .4 + rnd() * 1.1, dur = 1.8 + 1.6 * rnd();
      pts.forEach(([px, pz], i) => {
        const [ax, az] = pts[Math.max(0, i - 3)], [bx, bz] = pts[Math.min(pts.length - 1, i + 3)], dl = Math.hypot(bx - ax, bz - az) || 1, nx = (bx - ax) / dl, nz = (bz - az) / dl;
        const u = i / (pts.length - 1), wide = w * (.45 + .55 * smooth(0, .18, u) + .75 * smooth(.55, .95, u)) * (.9 + .2 * Math.sin(i * .7 + p.r)), n = Math.ceil(wide / cell), ci = Math.floor((px + half) / cell), cj = Math.floor((pz + half) / cell);
        const cut = smooth(0, .05, u) * (1 - smooth(.42, .64, u)), heap = smooth(.52, .74, u) * (1 - .6 * smooth(.9, 1, u)), end = 1 - smooth(.94, 1, u) * .5;
        for (let j = Math.max(1, cj - n); j <= Math.min(N - 2, cj + n); j++) for (let k = Math.max(1, ci - n); k <= Math.min(N - 2, ci + n); k++) {
          const wx = (k + .5) * cell - half, wz = (j + .5) * cell - half, e = (1 - ((wx - px) ** 2 + (wz - pz) ** 2) / (wide * wide)) * end, c = (j * N + k) * 4; if (e <= data[c + 1]) continue;
          data[c] = deep * (heap * .75 * e - (o.wet(wx, wz) ? 0 : cut * Math.sqrt(e))); data[c + 1] = e; data[c + 2] = t0 + u * dur; data[c + 3] = (wx - px) * nz - (wz - pz) * nx + p.r;
        }
      });
      list.push({ pts, w, deep, t0, dur, top });
    }
    if (!list.length) return null;
    // 範圍外的格子沿用鄰格的時間,邊緣內插才不會提早出現
    for (let n = 0; n < 2; n++) { const t = data.slice(); for (let i = N; i < N * N - N; i++) if (!t[i * 4 + 1] && !t[i * 4 + 2]) for (const d of [1, -1, N, -N]) if (t[(i + d) * 4 + 2]) { data[i * 4 + 2] = t[(i + d) * 4 + 2]; data[i * 4 + 3] = t[(i + d) * 4 + 3]; break; } }
    return { data, n: N, half, list, deep: Math.max(...list.map(l => l.deep)), at(x, z) { const i = Math.floor((x + half) / cell), j = Math.floor((z + half) / cell); if (i < 0 || j < 0 || i >= N || j >= N) return null; const c = (j * N + i) * 4; return data[c + 1] > .12 ? data.subarray(c, c + 4) : null; }, grad };
  }

  // ---------- 湖泊 ----------
  // 從落點找出相連的湖面。sea:[近, 遠] 的水面圖,近圖的藍色為離岸距離(每 4 代表一格)
  function flood(px, only) {
    const c = N / 2 * N + N / 2, seen = new Uint8Array(N * N), stack = [c]; if (px[c * 4] < 200) return null; seen[c] = 1; let n = 0, open = false;
    while (stack.length) { const i = stack.pop(), x = i % N, y = i / N | 0; n++; if (!x || !y || x === N - 1 || y === N - 1) { open = true; continue; } for (const j of [i - 1, i + 1, i - N, i + N]) if (!seen[j] && px[j * 4] > only) { seen[j] = 1; stack.push(j); } }
    return { seen, n, open };
  }
  function basin(m) {
    const [near, far] = m.sea, c = (N / 2 * N + N / 2) * 4; for (let i = 0; i < N * N; i++) near[i * 4 + 3] = 0; if (near[c] < 200) return null; if (near[c] > 240) return { ocean: true };
    const f = flood(near, 180), cell = 2 * m.inner / N; let area = f.n * cell * cell, deepest = 0; const hist = new Float64Array(65);
    for (let i = 0; i < N * N; i++) if (f.seen[i]) { near[i * 4 + 3] = 255; const d = Math.round(near[i * 4 + 2] / 4); hist[d]++; deepest = Math.max(deepest, d); }
    if (f.open) { const g = flood(far, 180), k = 2 * m.outer / N; if (g) area = Math.max(area, g.n * k * k); }
    // 沒有各湖的水深資料,依面積估計(日月潭約 8 平方公里、深 27 公尺)
    return { area, hist, deepest: Math.max(1, deepest), cell, open: f.open, depth: clamp(.2 * area ** .31, 1.5, 60) };
  }
  const BOIL = 4186 * 80 + 2.257e6; // 把 1 公斤 20°C 的水煮成蒸汽所需的能量
  const steam = E => E / BOIL; // 公斤
  // 撞擊讓湖水少掉多少:蒸發的量,加上濺到湖外的量。傳回 { drop 水位下降, low 退縮的格數, dry }
  function drain(b, hit) {
    if (!b || b.ocean) return null; const { hist, deepest, cell, depth, area } = b, at = i => depth * Math.min(1, (i - .5) / deepest);
    let full = 0; hist.forEach((n, i) => { if (i) full += n * at(i); }); full *= cell * cell; if (b.open) full = Math.max(full, area * depth * .6);
    const bowl = Math.PI / 2 * hit.rim ** 2 * Math.min(hit.depth, depth), out = 1 - clamp(area / (Math.PI * (hit.rim * 2.5) ** 2)), lost = steam(hit.E) / 1000 + bowl * out;
    if (lost >= full * .97) return { drop: depth, low: 66, dry: true };
    if (b.open) return { drop: lost / area, low: 0, dry: false };
    let a = 0, z = depth; for (let k = 0; k < 40; k++) { const h = (a + z) / 2; let v = 0; hist.forEach((n, i) => { if (i) v += n * Math.min(h, at(i)); }); if (v * cell * cell < lost) a = h; else z = h; }
    return { drop: a, low: a / depth * deepest, dry: false };
  }
  return { slides, basin, drain, steam };
})();
