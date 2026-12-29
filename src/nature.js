// 自然景物的破壞:陡坡的走山與雪崩、地面裂縫、土壤液化,以及湖水的蒸發與水位下降。長度單位都是公尺,座標以地圖原點為準
const Nature = (() => {
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), smooth = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
  const N = 512;

  // ---------- 走山 ----------
  // 從陡坡挑出崩塌的起點,沿最陡的方向往下流。o:{ X 場景 100 單位的公尺數, rim, r1, wet(x, z) 是否為水面, snowy(x, z) 是否積雪, rain 雨勢 0–1:下雨時較緩的坡也會崩 }
  // 傳回 { data 每格 [高度變化, 範圍, 滑到的秒數(雪崩另加 100), 離中線的距離], half, list 每道崩塌的路線 }
  function slides(hill, o) {
    const { X, rim, r1, rain = 0 } = o, half = 2.2 * X, cell = 2 * half / N, S = 100 / X, step = Math.max(10, X * .02), H = hill.H; if (half > hill.R) return null;
    let q = 90210; const rnd = () => (q = q * 16807 % 2147483647) / 2147483647, grad = (x, z) => [(H(x + step, z) - H(x - step, z)) / (2 * step), (H(x, z + step) - H(x, z - step)) / (2 * step)];
    const seeds = []; for (let i = 0; i < 2600; i++) {
      const a = rnd() * Math.PI * 2, r = rim * 1.3 + (Math.min(1.25 * r1, half * .8) - rim * 1.3) * Math.sqrt(rnd()), x = r * Math.cos(a), z = r * Math.sin(a), tan = Math.hypot(...grad(x, z));
      const push = (1.35 - .85 * r / r1) * (1 + .25 * rain); const snow = r > rim * 3 && o.snowy(x, z); if (tan > (snow ? .36 : .42 - .07 * rain) && !o.wet(x, z)) seeds.push({ x, z, r, push, snow, w: Math.min(tan, 1.2) * push * (.75 + .5 * rnd()) });
    }
    seeds.sort((a, b) => b.w - a.w); const list = [], many = [0, 0], data = new Float32Array(N * N * 4);
    for (const p of seeds) {
      if (many[+p.snow] >= 14 + 6 * rain) continue; if (list.some(l => l.pts.some(c => Math.hypot(c[0] - p.x, c[1] - p.z) < l.w * 1.5 + X * .05))) continue;
      const max = X * (.3 + .55 * p.push * rnd()) * (p.snow ? 1.25 : 1), ds = Math.max(cell, max / 90), pts = [];
      // 先往上找到崩崖,再往下一路滑到緩坡
      let x = p.x, z = p.z; for (let s = 0; s < max * .3; s += ds) { const [gx, gz] = grad(x, z), g = Math.hypot(gx, gz); if (g < .3 || o.wet(x, z)) break; pts.unshift([x, z]); x += gx / g * ds; z += gz / g * ds; }
      let ux = 0, uz = 0, slow = 0; x = p.x; z = p.z; for (let s = 0; s < max && slow < max * .22; s += ds) { if (o.wet(x, z)) slow += ds * 2;
        const [gx, gz] = grad(x, z), g = Math.hypot(gx, gz) || 1e-6; ux = ux * .7 - gx / g * .3; uz = uz * .7 - gz / g * .3; const l = Math.hypot(ux, uz) || 1; x += ux / l * ds; z += uz / l * ds; if (g < .2) slow += ds; pts.push([x, z]);
      }
      const L = pts.length * ds, fall = H(...pts[0]) - H(...pts.at(-1)); if (pts.length < 10 || fall < L * .2) continue;
      const w = Math.max(2.5 * cell, L * (p.snow ? .17 + .12 * rnd() : .13 + .1 * rnd())), deep = w * (p.snow ? .09 : .24), t0 = p.r * S / 46 + .4 + rnd() * 1.1, dur = (p.snow ? 1.5 : 1.8) + 1.6 * rnd(); many[+p.snow]++;
      pts.forEach(([px, pz], i) => {
        const [ax, az] = pts[Math.max(0, i - 3)], [bx, bz] = pts[Math.min(pts.length - 1, i + 3)], dl = Math.hypot(bx - ax, bz - az) || 1, nx = (bx - ax) / dl, nz = (bz - az) / dl;
        const u = i / (pts.length - 1), wide = w * (.45 + .55 * smooth(0, .18, u) + .75 * smooth(.55, .95, u)) * (.9 + .2 * Math.sin(i * .7 + p.r)), n = Math.ceil(wide / cell), ci = Math.floor((px + half) / cell), cj = Math.floor((pz + half) / cell);
        const cut = smooth(0, .05, u) * (1 - smooth(.42, .64, u)), heap = smooth(.52, .74, u) * (1 - .6 * smooth(.9, 1, u)), end = 1 - smooth(.94, 1, u) * .5;
        for (let j = Math.max(1, cj - n); j <= Math.min(N - 2, cj + n); j++) for (let k = Math.max(1, ci - n); k <= Math.min(N - 2, ci + n); k++) {
          const wx = (k + .5) * cell - half, wz = (j + .5) * cell - half, e = (1 - ((wx - px) ** 2 + (wz - pz) ** 2) / (wide * wide)) * end, c = (j * N + k) * 4; if (e <= data[c + 1]) continue;
          data[c] = deep * (heap * .75 * e - (o.wet(wx, wz) ? 0 : cut * Math.sqrt(e))); data[c + 1] = e; data[c + 2] = t0 + u * dur + (p.snow ? 100 : 0); data[c + 3] = (wx - px) * nz - (wz - pz) * nx + p.r;
        }
      });
      list.push({ pts, w, deep, t0, dur, snow: p.snow });
    }
    if (!list.length) return null;
    // 範圍外的格子沿用鄰格的時間,邊緣內插才不會提早出現
    for (let n = 0; n < 2; n++) { const t = data.slice(); for (let i = N; i < N * N - N; i++) if (!t[i * 4 + 1] && !t[i * 4 + 2]) for (const d of [1, -1, N, -N]) if (t[(i + d) * 4 + 2]) { data[i * 4 + 2] = t[(i + d) * 4 + 2]; data[i * 4 + 3] = t[(i + d) * 4 + 3]; break; } }
    return { data, n: N, half, list, deep: Math.max(...list.map(l => l.deep)), at(x, z) { const i = Math.floor((x + half) / cell), j = Math.floor((z + half) / cell); if (i < 0 || j < 0 || i >= N || j >= N) return null; const c = (j * N + i) * 4; return data[c + 1] > .12 ? data.subarray(c, c + 4) : null; }, grad };
  }

  // ---------- 積雪 ----------
  // 雪線高度(公尺):以緯度與季節推估海平面氣溫,每上升 1 公里降 6.5 度,攝氏零度再往上 700 公尺
  function snowline(lat, day = new Date()) {
    const doy = (day - new Date(day.getFullYear(), 0, 0)) / 864e5, a = Math.abs(lat), cold = Math.cos((doy - 20) / 365 * 2 * Math.PI) * (lat < 0 ? -1 : 1);
    return Math.max(900, (27 - .0065 * a * a - .25 * a * cold) / 6.5 * 1000 + 700);
  }

  // ---------- 地面裂縫與土壤液化 ----------
  // 液化半徑:文獻中單次爆炸讓飽和砂土液化的尺度化距離約 2–8 m/kg^(1/3),越鬆散越遠,這裡取 5
  const shaken = hit => 5 * Math.cbrt(hit.tnt * 1000);
  // 容易液化的程度 0–1:低平,而且近水或接近海平面。高樓多的地方高程有雜訊,坡度取較長的距離
  function loose(m) {
    if (!m?.hill) return null; const { H, base } = m.hill, px = m.sea[0], cell = 2 * m.inner / N, s = Math.max(40, m.hill.R / 200);
    return (x, z) => {
      const i = Math.floor((x + m.inner) / cell), j = Math.floor((z + m.inner) / cell); if (i < 0 || j < 0 || i >= N || j >= N) return 0; const c = (j * N + i) * 4; if (px[c] > 70) return 0;
      const flat = 1 - smooth(.04, .1, Math.hypot(H(x + s, z) - H(x - s, z), H(x, z + s) - H(x, z - s)) / (2 * s)), far = px[c + 1] / 4 * cell, near = px[c + 1] > 250 ? 0 : 1 - smooth(80, 300, far);
      return flat * Math.max(near * .9, 1 - smooth(5, 13, base + H(x, z)));
    };
  }
  // 估計會液化的面積(平方公尺)
  function soaked(m, hit) {
    const f = loose(m), R = shaken(hit); if (!f) return 0; let n = 0; const k = 24, c = R / k;
    for (let i = -k; i < k; i++) for (let j = -k; j < k; j++) { const x = (i + .5) * c, z = (j + .5) * c, r = Math.hypot(x, z); if (r < R && r > hit.rim && f(x, z) > .4) n++; }
    return n * c * c;
  }
  // 畫成一張圖:紅為裂縫、綠為液化程度、藍為噴砂的砂堆。S:一公尺的場景長度
  function crust(m, hit, S, hard) {
    let q = 5113; const rnd = () => (q = q * 16807 % 2147483647) / 2147483647, R = shaken(hit), half = Math.max(1.4 * hit.r5, 1.1 * R, 2.2 * hit.rim), PX = 1024, k = PX / (2 * half), u = k / S;
    const cv = document.createElement('canvas'); cv.width = cv.height = PX; const g = cv.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, PX, PX); g.globalCompositeOperation = 'lighter'; g.lineCap = g.lineJoin = 'round';
    const at = v => (v + half) * k, f = hard ? null : loose(m), boils = [], M = 128, wide = clamp(3 * S, .2, .62), W = 24, grid = Array.from({ length: W * W }, rnd);
    // 地下水與砂層分布不均,液化區一塊一塊的
    const patch = (x, z) => { const u = (x / half + 1) * (W - 1.01) / 2, v = (z / half + 1) * (W - 1.01) / 2, i = Math.floor(u), j = Math.floor(v), a = smooth(0, 1, u - i), b = smooth(0, 1, v - j), G = (p, q) => grid[q * W + p]; return .25 + 1.15 * ((G(i, j) * (1 - a) + G(i + 1, j) * a) * (1 - b) + (G(i, j + 1) * (1 - a) + G(i + 1, j + 1) * a) * b); };
    if (f) {
      const c = document.createElement('canvas'), h = c.getContext('2d'), d = h.createImageData(M, M); c.width = c.height = M;
      for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) { const x = ((i + .5) / M * 2 - 1) * half, z = ((j + .5) / M * 2 - 1) * half, r = Math.hypot(x, z), o = (j * M + i) * 4; d.data[o + 1] = r < R ? 255 * Math.min(1, f(x, z) * patch(x, z)) * (1 - .5 * (r / R) ** 2) * (1 - smooth(.85, 1, r / R)) : 0; d.data[o + 3] = 255; }
      h.putImageData(d, 0, 0); g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, PX, PX);
      for (let i = 0; i < 900 && boils.length < 90; i++) {
        const a = rnd() * 6.283, r = hit.rim * 1.3 + (R * .92 - hit.rim * 1.3) * Math.sqrt(rnd()), x = r * Math.cos(a), z = r * Math.sin(a), w = (1 + 2.2 * rnd() ** 2) / S; if (r < hit.rim * 1.3 || f(x, z) * patch(x, z) < .55 || boils.some(b => Math.hypot(b[0] - x, b[1] - z) < b[2] + w)) continue;
        boils.push([x, z, w]); const p = g.createRadialGradient(at(x), at(z), 0, at(x), at(z), w * k); p.addColorStop(0, '#0000ff'); p.addColorStop(1, '#000000'); g.fillStyle = p; g.beginPath(); g.arc(at(x), at(z), w * k, 0, 7); g.fill();
      }
    }
    // 一條裂縫:曲折前進,越往外越細,偶爾分岔
    const line = (x, z, a, L, w, turn, forks) => {
      const n = Math.max(5, Math.round(L * S / 1.3)), p = [[x, z]]; let b = a; for (let i = 0; i < n; i++) { b += (rnd() - .5) * 1.1; b += (a - b) * .45; a += turn / n; x += Math.cos(b) * L / n; z += Math.sin(b) * L / n; p.push([x, z]); if (forks && rnd() < 2.2 / n) line(x, z, b + (rnd() < .5 ? -1 : 1) * (.5 + .5 * rnd()), L * (.2 + .25 * rnd()), w * .6, 0, 0); }
      for (const [style, m2, add] of [['#480000', 2.4, 2], ['#ff0000', 1, 0]]) for (let i = 0; i < n; i++) { g.strokeStyle = style; g.globalCompositeOperation = 'lighten'; g.lineWidth = Math.max(1.2, w * u * m2 * (1 - .8 * i / n)) + add; g.beginPath(); g.moveTo(at(p[i][0]), at(p[i][1])); g.lineTo(at(p[i + 1][0]), at(p[i + 1][1])); g.stroke(); }
    };
    const rays = 15; for (let i = 0; i < rays; i++) { const a = (i + .7 * rnd()) / rays * 6.283, r0 = hit.rim * (1.02 + .3 * rnd()) * Physics.rimAt(hit, Math.cos(a), Math.sin(a)); line(Math.cos(a) * r0, Math.sin(a) * r0, a, Math.max(hit.r5 * (.45 + .8 * rnd()), hit.rim * .8), wide * (.7 + .5 * rnd()), 0, 1); }
    for (let i = 0; i < 9; i++) { const a = rnd() * 6.283, r = hit.rim * (1.25 + 1.5 * rnd()), s = .5 + .9 * rnd(); line(Math.cos(a) * r, Math.sin(a) * r, a + 1.571 + s / 2 - .2, r * s, wide * .7, s, 0); }
    // 液化的岸邊往水的方向滑動,拉出與岸平行的裂縫
    if (f) { const px = m.sea[0], cell = 2 * m.inner / N, D = (x, z) => px[(clamp(Math.floor((z + m.inner) / cell), 0, N - 1) * N + clamp(Math.floor((x + m.inner) / cell), 0, N - 1)) * 4 + 1]; let n = 0;
      for (let i = 0; i < 500 && n < 12; i++) { const a = rnd() * 6.283, r = R * .95 * Math.sqrt(rnd()), x = r * Math.cos(a), z = r * Math.sin(a), d = D(x, z), e = 3 * cell, gx = D(x + e, z) - D(x - e, z), gz = D(x, z + e) - D(x, z - e); if (r < hit.rim * 1.5 || d < 8 || d > 110 || f(x, z) < .45 || Math.hypot(gx, gz) < 6) continue; n++; line(x, z, Math.atan2(gx, -gz), R * (.12 + .2 * rnd()), wide * .8, 0, 0); } }
    return { cv, half, boils };
  }

  // ---------- 火災延燒 ----------
  // 從起火點往四周逐格推進,算出每一處幾分鐘後燒到。o:{ half 涵蓋的半寬, homes, seeds [[x, z]], wood(x, z)、grass(x, z)、water(x, z) 是否為該地類, wx 天氣, wind 風向 }
  // 樹林與草地順風的速度取風速的 10%(Cruz、Alexander 2019,乾燥時的經驗法則),再依溼度、雨勢與積雪減慢。房屋裡的東西多半不受雨淋,所以街區只稍微變慢
  // 街區無風時每小時 40 公尺,每多 1 公尺/秒的風順向快 35%,是假設值
  const FN = 161;
  function burn({ half, homes, seeds, wood, grass, water, wx, wind }) {
    const cell = 2 * half / FN, kind = new Uint8Array(FN * FN), when = new Float32Array(FN * FN).fill(1e5), P = i => (i + .5) * cell - half, I = x => Math.floor((x + half) / cell), at = (x, z) => { const i = I(x), j = I(z); return i < 0 || j < 0 || i >= FN || j >= FN ? -1 : j * FN + i; };
    const damp = clamp(1.3 - .0125 * wx.rh, .05, 1) * (1 - .9 * wx.wet) * (1 - .9 * wx.white), U = wx.wind, wild = Math.max(2, 360 * U * .6 * damp), base = Math.max(1.5, 40 * damp), town = 40 * (1 - .3 * wx.wet) * (1 - .15 * wx.white);
    // 每種地類的 [順風, 側風, 逆風] 速度(公尺/小時):0 空地(靠飛火跨過)、1 樹林、2 草地、3 房屋、4 水面
    const V = [[town * (.2 + .07 * U), town * .12, town * .08], [base + wild, base + wild * .3, base], [(base + wild) * 1.6, base + wild * .4, base], [town * (1 + .35 * U), town * (1 + .1 * U), town * .8], null];
    for (let j = 0; j < FN; j++) for (let i = 0; i < FN; i++) { const x = P(i), z = P(j); kind[j * FN + i] = water(x, z) ? 4 : wood(x, z) ? 1 : grass(x, z) ? 2 : 0; }
    for (const h of homes) { const r = h[4] + 6, a = I(h[0] - r), b = I(h[0] + r), c = I(h[1] - r), d = I(h[1] + r); for (let j = Math.max(0, c); j <= Math.min(FN - 1, d); j++) for (let i = Math.max(0, a); i <= Math.min(FN - 1, b); i++) if (kind[j * FN + i] !== 4) kind[j * FN + i] = 3; }
    // 時間以 2 分鐘為一階分桶,由先到後
    const B = Array.from({ length: 260 }, () => []), put = (t, o) => { const k = Math.floor(t / 2); if (k < B.length) B[k].push(o); }; for (const [x, z] of seeds) { const o = at(x, z); if (o >= 0) { when[o] = 0; put(0, o); } }
    for (const q of B) for (let n = 0; n < q.length; n++) { const o = q[n], i = o % FN, j = o / FN | 0, t = when[o]; for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) { if (!x && !y || Math.abs(x) + Math.abs(y) === 4 || (!x || !y) && Math.abs(x + y) === 2) continue; const a = i + x, b = j + y; if (a < 0 || b < 0 || a >= FN || b >= FN) continue; const e = b * FN + a, v = V[kind[e]]; if (!v) continue; const l = Math.hypot(x, y), c = (x * wind.x + y * wind.z) / l, s = Math.sqrt(Math.max(0, 1 - c * c)), u = 1 / Math.hypot(c / (c > 0 ? v[0] : v[2]), s / v[1]), m = t + l * cell / u * 60; if (m < when[e] - .01) { when[e] = m; put(m, e); } } }
    const time = (x, z) => { const o = at(x, z); return o < 0 ? 1e5 : when[o]; }; let area = 0; for (let o = 0; o < FN * FN; o++) if (kind[o] === 1 && when[o] < 360) area++; return { time, wood: area * cell * cell };
  }
  // 屋內起火:2 psi 以上會因瓦斯、電線與翻倒的火源起火,約每 1.5 萬平方公尺樓地板一處(假設值)
  const lights = (homes, hit) => homes.filter((h, i) => { if (h[2] < hit.rim) return false; const D = hit.home ? hit.home(h[0], h[1], h[4])[0] : h[2]; return D < hit.r2 && ((Math.sin(i * 127.1 + 31.7) * 43758.5453) % 1 + 1) % 1 < 4 * h[4] * h[4] * Math.max(1, h[3] / 3.3) / 15000; }).map(h => [h[0], h[1]]);

  // ---------- 湖泊 ----------
  // 從落點找出相連的湖面。sea:[近, 遠] 的水面圖,近圖的藍色為離岸距離(每 4 代表一格)
  function flood(px, only, c = N / 2 * N + N / 2) {
    const seen = new Uint8Array(N * N), stack = [c]; if (px[c * 4] < 200) return null; seen[c] = 1; let n = 0, open = false;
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
  // 會被吹倒的樹林面積(平方公尺)。kind(x, z):1 為闊葉、0 為針葉
  function felled(m, hit, kind) {
    const f = hit.fell, R = Math.min(Math.max(...f) * 1.6, m.inner), k = 90, c = R / k; let n = 0, all = 0;
    for (let i = -k; i < k; i++) for (let j = -k; j < k; j++) { const x = (i + .5) * c, z = (j + .5) * c; if (m.mask(x, z, 1) < 200) continue; all++; const D = hit.at ? hit.at(x, z)[0] : Math.hypot(x, z), q = kind(x, z) * 2; n += 1 - clamp((D - f[q]) / (f[q + 1] - f[q])); }
    return all ? n * c * c : null;
  }
  return { burn, lights, felled, flood, slides, basin, drain, steam, snowline, shaken, soaked, crust };
})();
