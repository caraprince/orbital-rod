// 海上與湖上落點的湧浪:從水面空腔推出的浪往四周傳,遇到淺水變慢、遇到岬角繞行,算出各段海岸何時受到多高的浪。長度單位都是公尺,座標以落點為原點(x 向東、z 向南)
const Swell = (() => {
  const G = 9.81, N = 201, C = N >> 1, clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  // 浪源:振幅取 Wünnemann 等人 (2010) 的坑緣波,週期取爆炸水波的 T = 2π √(空腔半徑 ÷ g)。depth:落點水深
  function source(hit, depth) {
    const R = hit.rim / 1.3, L = Math.cbrt(6 * hit.main.m / hit.rho / Math.PI), h = Math.max(1, depth), T = 2 * Math.PI * Math.sqrt(R / G);
    const A = Math.min(.14 * R, h), q = Math.min(1.2, .5 + 2 * Math.exp(-1.75 * L / h)); return { R, h, T, A, q, L0: G * T * T / 2 / Math.PI, at: r => A * (R / Math.max(r, R)) ** q };
  }
  // 浪高低於 5 公分的地方不看;最遠 300 公里
  const reach = s => clamp(s.R * (s.A / .05) ** (1 / s.q), 6 * s.R, 3e5);
  // 週期 T 的波在水深 h 的 [波數, 群速]
  function speed(T, h) {
    const w = 2 * Math.PI / T; let k = w * w / G / Math.sqrt(Math.tanh(w * w * h / G)); for (let i = 0; i < 4; i++) { const t = Math.tanh(k * h), f = G * k * t - w * w; k -= f / (G * t + G * k * h * (1 - t * t)); }
    const x = 2 * k * h; return [k, w / k * .5 * (1 + (x > 30 ? 0 : x / Math.sinh(x)))];
  }
  // 往外走的 16 個方向
  const STEP = []; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) if (Math.max(Math.abs(i), Math.abs(j)) === 1 || Math.abs(i * j) === 2) STEP.push([i, j, Math.hypot(i, j)]);
  // ground(x, z):高度,水面為 0、海底為負,NaN 為沒有資料。依到達時間由先到後逐格往外推
  function spread(s, half, ground) {
    const cell = 2 * half / N, h = new Float32Array(N * N), when = new Float32Array(N * N).fill(Infinity), way = new Float32Array(N * N), keep = new Float32Array(N * N).fill(1), amp = new Float32Array(N * N), done = new Uint8Array(N * N), P = i => (i - C) * cell;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) h[j * N + i] = ground(P(i), P(j)); const o0 = C * N + C; if (!(h[o0] < 0)) h[o0] = -s.h;
    const table = new Map(), fast = d => { const k = Math.round(Math.log(Math.max(d, 1)) * 12); let v = table.get(k); if (!v) table.set(k, v = speed(s.T, Math.exp(k / 12))); return v; }, c0 = fast(s.h)[1], wave = 2 * Math.PI / fast(s.h)[0];
    // 依時間排序的堆積
    const H = [], up = (t, o) => { let i = H.length; H.push([t, o]); while (i) { const p = (i - 1) >> 1; if (H[p][0] <= t) break; H[i] = H[p]; i = p; } H[i] = [t, o]; }, pop = () => { const a = H[0], b = H.pop(); if (H.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= H.length) break; if (c + 1 < H.length && H[c + 1][0] < H[c][0]) c++; if (H[c][0] >= b[0]) break; H[i] = H[c]; i = c; } H[i] = b; } return a; };
    when[o0] = 0; up(0, o0); const shores = [];
    while (H.length) {
      const [t, o] = pop(); if (done[o]) continue; done[o] = 1; const i = o % N, j = o / N | 0, d = -h[o], c = fast(d)[1], straight = Math.hypot(P(i), P(j));
      // 繞過岬角與島嶼的路越遠,浪越弱(隔音牆的繞射公式,最多 20 分貝);太淺的地方浪會先碎掉,振幅最多約水深的 0.39 倍
      const extra = Math.max(0, way[o] - 1.04 * straight - cell), dim = 10 ** (-Math.min(20, 10 * Math.log10(1 + 20 * extra / wave)) / 20); let a = s.at(way[o]) * Math.sqrt(c0 / c) * keep[o] * dim; const top = .39 * Math.max(d, 3); if (a > top) { keep[o] *= top / a; a = top; } amp[o] = a;
      let dry = 0, rise = 0; for (const [x, y, l] of STEP) {
        const p = i + x, q = j + y; if (p < 0 || q < 0 || p >= N || q >= N) continue; const e = q * N + p; if (!(h[e] < 0)) { if (h[e] >= 0 && l < 1.5) { dry++; rise = Math.max(rise, h[e]); } continue; } if (done[e]) continue;
        // 一次跨兩格時,中間的格子也要是水
        if (l > 2) { const m1 = (j + Math.trunc(y / 2)) * N + i + Math.trunc(x / 2), m2 = (j + Math.sign(y)) * N + i + Math.sign(x); if (!(h[m1] < 0 && h[m2] < 0)) continue; }
        const n = t + l * cell * 2 / (c + fast(-h[e])[1]); if (n < when[e]) { when[e] = n; way[e] = way[o] + l * cell; keep[e] = keep[o]; up(n, e); }
      }
      if (dry) {
        // 溯上高度:Hunt 公式 坡度 × √(波高 × 深水波長),至少等於振幅,最多三倍波高。坡度由岸邊兩格推估
        const slope = clamp((Math.min(rise, 60) + Math.min(d, 60)) / (1.5 * cell), .02, .3), run = Math.max(a, Math.min(slope * Math.sqrt(2 * a * s.L0), 6 * a)); shores.push({ x: P(i), z: P(j), r: straight, a, run, t });
      }
    }
    shores.sort((a, b) => a.t - b.t); return { s, half, cell, h, when, amp, shores, first: shores[0] || null, worst: shores.reduce((m, q) => !m || q.run > m.run ? q : m, null), wide: shores.filter(q => q.run > .5).length * cell };
  }
  // 畫成傳播圖。min:撞擊後幾分鐘,畫出那時的波前;put(文字, x, y, 對齊) 寫字
  const SEA = [[214, 226, 232], [142, 182, 204], [72, 128, 164], [22, 70, 110]], hue = a => { const k = clamp((Math.log10(Math.max(a, .01)) + 1.3) / 3.3) * 2.999, i = Math.floor(k), f = k - i; return SEA[i].map((v, c) => v + (SEA[i + 1][c] - v) * f); };
  const DOT = [[5, '#8a1a0b'], [1, '#d9301a'], [.2, '#e58a4e']];
  function draw(cv, w, { min, len, time, north }) {
    const W = cv.clientWidth, Hh = cv.clientHeight, dpr = Math.min(2, devicePixelRatio); if (!W) return; cv.width = W * dpr; cv.height = Hh * dpr; const g = cv.getContext('2d'); g.scale(dpr, dpr);
    const im = document.createElement('canvas'); im.width = im.height = N; const q = im.getContext('2d'), d = q.createImageData(N, N); for (let o = 0; o < N * N; o++) { const c = w.h[o] < 0 ? w.when[o] < 1e9 ? hue(w.amp[o]) : [201, 204, 203] : Number.isNaN(w.h[o]) ? [201, 204, 203] : [176, 169, 148]; d.data.set([...c, 255], o * 4); } q.putImageData(d, 0, 0);
    // 左右填滿,上下超出的裁掉
    const k = W / (2 * w.half), X = x => W / 2 + x * k, Y = z => (Hh - 24) / 2 + z * k, side = 2 * w.half * k; g.fillStyle = '#c9cccb'; g.fillRect(0, 0, W, Hh); g.imageSmoothingEnabled = true; g.drawImage(im, X(-w.half), Y(-w.half), side, side);
    // 同時到達的線
    const line = (sec, color, wide, dash) => { g.strokeStyle = color; g.lineWidth = wide; g.setLineDash(dash); g.beginPath(); let mark = null; for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) { const o = j * N + i, v = [w.when[o], w.when[o + 1], w.when[o + N + 1], w.when[o + N]]; if (v.some(t => t > 1e9)) continue; const p = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]], cut = []; for (let e = 0; e < 4; e++) { const a = v[e], b = v[e + 1 & 3]; if (a < sec !== b < sec) { const f = (sec - a) / (b - a), A = p[e], B = p[e + 1 & 3]; cut.push([X((A[0] + (B[0] - A[0]) * f - C) * w.cell), Y((A[1] + (B[1] - A[1]) * f - C) * w.cell)]); } } if (cut.length > 1) { g.moveTo(...cut[0]); g.lineTo(...cut[1]); if (cut[0][1] > 16 && cut[0][1] < Hh - 40 && (!mark || cut[0][1] < mark[1])) mark = cut[0]; } } g.stroke(); g.setLineDash([]); return mark; };
    const far = Math.max(...w.when.filter(t => t < 1e9)), every = [2, 5, 10, 20, 30, 60, 120, 300, 600, 1200, 1800, 3600, 7200, 14400].find(t => far / t < 6) || 28800, notes = []; for (let t = every; t < far; t += every) { const m = line(t, '#ffffffcc', 1, [4, 3]); if (m) notes.push([time(t), ...m]); }
    for (const p of w.shores) for (const [lv, c] of DOT) if (p.run >= lv) { g.fillStyle = c; g.fillRect(X(p.x) - 1.6, Y(p.z) - 1.6, 3.2, 3.2); break; }
    if (min > 0 && min * 60 < far) line(min * 60, '#d9301a', 2.5, []);
    g.fillStyle = '#d9301a'; g.beginPath(); g.arc(X(0), Y(0), 4, 0, 7); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 1.2; g.stroke();
    g.font = '500 13px "Barlow Semi Condensed","Noto Sans TC","Microsoft JhengHei",sans-serif'; g.lineJoin = 'round'; const text = (t, x, y, al) => { g.textAlign = al; g.strokeStyle = '#ffffffd9'; g.lineWidth = 3; g.strokeText(t, x, y); g.fillStyle = '#15171a'; g.fillText(t, x, y); }; const used = []; for (const [t, x, y] of notes) { if (used.some(u => Math.abs(u[1] - y) < 15 && Math.abs(u[0] - x) < 60)) continue; used.push([x, y]); text(t, clamp(x, 26, W - 26), y - 3, 'center'); }
    let nice = 1; for (const b of [1, 2, 5]) for (let e = 1; e < 1e6; e *= 10) if (b * e * k < W * .3 && b * e > nice) nice = b * e; g.fillStyle = '#dcdedd'; g.fillRect(0, Hh - 24, W, 24); g.strokeStyle = '#15171a'; g.lineWidth = 2; g.beginPath(); g.moveTo(12, Hh - 17); g.lineTo(12, Hh - 12); g.lineTo(12 + nice * k, Hh - 12); g.lineTo(12 + nice * k, Hh - 17); g.stroke(); g.lineWidth = 0; g.fillStyle = '#15171a'; g.textAlign = 'left'; g.fillText(len(nice), 18 + nice * k, Hh - 8); g.textAlign = 'right'; g.fillText(north, W - 12, Hh - 8);
  }
  return { source, reach, speed, spread, draw };
})();
if (typeof module !== 'undefined') module.exports = Swell;
