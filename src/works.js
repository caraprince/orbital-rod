// 橋梁與水壩:從地圖資料找出位置,算出橋哪裡斷、壩會不會潰,以及潰堤後的洪水怎麼流。長度單位都是公尺,座標以地圖原點為準
const Works = (() => {
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), smooth = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
  const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };

  // ---------- 橋梁 ----------
  // 圖磚邊緣切開的橋先接回去。lines:[{ l: [x, z, x, z, …], w 寬, rail }]
  function join(lines) {
    const list = lines.slice().sort((a, b) => b.l.length - a.l.length), out = [], near = (a, i, b, j) => Math.hypot(a[i] - b[j], a[i + 1] - b[j + 1]) < 1.5;
    while (list.length) {
      const o = list.pop(); let l = o.l;
      for (let again = true; again;) {
        again = false;
        for (let i = 0; i < list.length; i++) {
          const q = list[i]; if (q.w !== o.w || q.rail !== o.rail) continue; const m = q.l, e = l.length - 2, f = m.length - 2, turn = a => { const r = []; for (let k = a.length - 2; k >= 0; k -= 2) r.push(a[k], a[k + 1]); return r; };
          if (near(l, e, m, 0)) l = l.concat(m.slice(2)); else if (near(l, e, m, f)) l = l.concat(turn(m).slice(2)); else if (near(l, 0, m, f)) l = m.concat(l.slice(2)); else if (near(l, 0, m, 0)) l = turn(m).concat(l.slice(2)); else continue;
          list.splice(i, 1); again = true; break;
        }
      }
      out.push({ ...o, l });
    }
    return out;
  }
  // 切成一跨一跨,算出橋面高度。H:地面高度;傳回離原點由近到遠的橋跨
  const SPANS = 1400;
  function bridges(lines, H, wet) {
    const spans = []; let id = 0;
    for (const { l, w, rail } of join(lines)) {
      const at = [0]; for (let i = 2; i < l.length; i += 2) at.push(at.at(-1) + Math.hypot(l[i] - l[i - 2], l[i + 1] - l[i - 1])); const L = at.at(-1); if (L < 8) continue;
      const n = Math.max(1, Math.round(L / (L > 400 ? 40 : 26))), pos = s => { let i = 1; while (i < at.length - 1 && at[i] < s) i++; const k = clamp((s - at[i - 1]) / (at[i] - at[i - 1] || 1)), a = i * 2 - 2; return [l[a] + (l[a + 2] - l[a]) * k, l[a + 1] + (l[a + 3] - l[a + 1]) * k]; };
      const pts = [], h0 = H(l[0], l[1]), h1 = H(l.at(-2), l.at(-1)), over = Array.from({ length: 21 }, (_, i) => wet(...pos(L * i / 20))).filter(Boolean).length, big = L > 500 && over > 12, rise = L < 25 ? 1 : L < 80 ? 3 : big ? 24 : 6, ramp = big ? L * .15 : 45;
      for (let i = 0; i <= n; i++) { const s = L * i / n, [x, z] = pos(s), g = H(x, z), e = Math.min(1, s / ramp, (L - s) / ramp); pts.push([x, z, Math.max(h0 + (h1 - h0) * i / n + rise * e, g + .8 + (rise - 1) * e), g]); }
      for (let i = 0; i < n; i++) spans.push({ a: pts[i], b: pts[i + 1], w, rail, id, x: (pts[i][0] + pts[i + 1][0]) / 2, z: (pts[i][1] + pts[i + 1][1]) / 2, u: hash(id + .3, i), v: hash(i, id + .7) });
      id++;
    }
    spans.sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z)); spans.length = Math.min(spans.length, SPANS); return spans.length ? { spans, n: new Set(spans.map(s => s.id)).size } : null;
  }
  // 每一跨的下場:0 完好、1 變形錯位、2 斷落、3 被撞擊坑吞掉。約 5 psi 開始受損(動壓 0.6 psi),10 psi 以上算斷落
  function strain(q, hit) {
    const r = Math.hypot(q.x, q.z), [D] = hit.at ? hit.at(q.x, q.z) : [r], k = .85 + .3 * q.u;
    if (r < hit.rim * 1.05 * Physics.rimAt(hit, q.x, q.z)) return 3; if (hit.pieces?.slice(1, 400).some(p => Math.hypot(p.x - q.x, p.z - q.z) < p.rim + q.w / 2)) return 2;
    return D < hit.r10 * k ? 2 : D < hit.r5 * k ? 1 : 0;
  }
  // 斷了幾座
  function cut(b, hit) { const s = new Set(), t = new Set(); for (const q of b.spans) { const k = strain(q, hit); if (k > 1) s.add(q.id); else if (k) t.add(q.id); } for (const i of s) t.delete(i); return [s.size, t.size]; }

  // ---------- 水壩 ----------
  // 找離落點最近的壩:優先用地圖上標示的壩體;沒有標示時,找湖面外緣緊接著陡降的地方。R:最遠找到哪裡
  function dam(m) {
    if (!m.hill) return null; const { H } = m.hill, N = 512, px = m.sea[0], cell = 2 * m.inner / N, lakes = new Map(), at = (x, z) => { const i = Math.floor((x + m.inner) / cell), j = Math.floor((z + m.inner) / cell); return i < 1 || j < 1 || i >= N - 1 || j >= N - 1 ? -1 : j * N + i; };
    // 從湖邊 (x, z) 往各方向找比水面低很多的地方,中途不能有比壩頂更高的山
    const drop = (x, z, level, far) => { let best = null; for (let a = 0; a < 24; a++) { const c = Math.cos(a / 12 * Math.PI), s = Math.sin(a / 12 * Math.PI); let low = 0; for (let d = 20; d <= far; d += 20) { const h = H(x + c * d, z + s * d), o = at(x + c * d, z + s * d); if (h > level + 14 || o < 0 || px[o * 4] > 200 && h > level - 5) break; const f = level - h; if (f > low * 1.08 + 1) { low = f; if (!best || f / (d + 120) > best.f / (best.d + 120)) best = { f, d, x: x + c * d, z: z + s * d, c, s }; } } } return best; };
    const lakeAt = o => { for (const l of lakes.values()) if (l.seen[o]) return l; const f = Nature.flood(px, 180, o); if (f) lakes.set(o, f); return f; }; let best = null;
    const keep = (x, z, q, l, sure, pts) => { const r = Math.hypot(x + q.c * q.d * .4, z + q.s * q.d * .4), w = sure ? r - q.f * 6 : r + 1e5 - q.f * 40; if (!best || w < best.w) best = { w, x: x + q.c * Math.min(q.d * .4, 60), z: z + q.s * Math.min(q.d * .4, 60), toe: [q.x, q.z], h: q.f, l, sure, pts, edge: [x, z] }; };
    for (const p of m.dams) for (let i = 0; i < p.length; i += 2) {
      // 離壩體最近的湖面
      let o = -1, near = 1e9; const k = Math.ceil(180 / cell), c = at(p[i], p[i + 1]); if (c < 0) continue; const ci = c % N, cj = c / N | 0;
      for (let b = Math.max(1, cj - k); b < Math.min(N - 1, cj + k); b += 1) for (let a = Math.max(1, ci - k); a < Math.min(N - 1, ci + k); a += 1) { const q = b * N + a, d = (a - ci) ** 2 + (b - cj) ** 2; if (d < near && px[q * 4] > 200 && px[q * 4] < 240) { near = d; o = q; } } if (o < 0) continue;
      const l = lakeAt(o); if (!l || l.n * cell * cell < 1e4) continue; const x = (o % N + .5) * cell - m.inner, z = ((o / N | 0) + .5) * cell - m.inner, q = drop(x, z, H(x, z), 320); if (q && q.f > 8) keep(x, z, q, l, true, p);
    }
    if (!best) for (let j = 2; j < N - 2; j += 2) for (let i = 2; i < N - 2; i += 2) {
      const o = j * N + i, v = px[o * 4]; if (v < 200 || v > 240 || px[o * 4 + 2] > 10) continue; const x = (i + .5) * cell - m.inner, z = (j + .5) * cell - m.inner, q = drop(x, z, H(x, z), 260); if (!q || q.f < 25 || q.f / q.d < .22) continue;
      const l = lakeAt(o); if (l && l.n * cell * cell > 5e4) keep(x, z, q, l, false);
    }
    if (!best) return null; const { l, h } = best; let area = l.n * cell * cell, deepest = 1; for (let i = 0; i < N * N; i++) if (l.seen[i]) deepest = Math.max(deepest, px[i * 4 + 2] / 4);
    if (l.open) { const k = 2 * m.outer / N, i = Math.floor((best.edge[0] + m.outer) / k), j = Math.floor((best.edge[1] + m.outer) / k); let g = null; for (let a = 0; a < 25 && !g; a++) g = Nature.flood(m.sea[1], 180, (j + a % 5 - 2) * N + i + (a / 5 | 0) - 2); if (g) area = Math.max(area, g.n * k * k); }
    // 庫容沒有資料,當成谷地的楔形:面積 × 壩高 ÷ 3
    return { x: best.x, z: best.z, toe: best.toe, edge: best.edge, h, area, volume: area * h / 3, seen: l.seen, deepest, sure: best.sure, open: l.open, pts: best.pts || [best.x, best.z] };
  }
  // 會不會潰堤:撞擊坑挖穿壩頂(深過出水高度,取 4 公尺或壩高的 8%),或壩體大半承受 100 psi 以上
  function breach(d, hit) {
    if (!d) return null; const need = Math.max(4, .08 * d.h); let r = 1e9, x = 0, z = 0; for (let i = 0; i < d.pts.length; i += 2) { const q = Math.hypot(d.pts[i], d.pts[i + 1]); if (q < r) { r = q; x = d.pts[i]; z = d.pts[i + 1]; } }
    const [D] = hit.at ? hit.at(x, z) : [r], hitBy = [{ x: 0, z: 0, rim: hit.rim, depth: hit.depth }, ...(hit.pieces || []).slice(1, 200).map(p => ({ x: p.x, z: p.z, rim: p.rim, depth: p.depth }))].filter(p => { for (let i = 0; i < d.pts.length; i += 2) if (Math.hypot(p.x - d.pts[i], p.z - d.pts[i + 1]) < p.rim + 25) return true; return false; });
    const deep = Math.max(0, ...hitBy.map(p => p.depth)), broke = deep >= need || D < hit.r100 && hit.r100 > .3 * d.h;
    // Froehlich (1995) 潰壩尖峰流量(立方公尺/秒)與缺口寬度(公尺)
    return { broke, need, deep, D, r, x, z, peak: .607 * d.volume ** .295 * d.h ** 1.24, wide: .1803 * d.volume ** .32 * d.h ** .19 };
  }

  // ---------- 洪水 ----------
  // 在地形上解二維淺水流(局部慣性近似,Bates 等人 2010)。每次呼叫 step(毫秒) 算一段,算完 done 為真
  // map 每格四個數:洪水到達的秒數、最高水面(相對於地圖原點)、一小時後剩下的水深比例、最大水深
  const M = 160, G = 9.81, LAST = 3600;
  function flood(m, d, b, half) {
    const H = m.hill.H, dx = 2 * half / M, z = new Float32Array(M * M), h = new Float32Array(M * M), qx = new Float32Array(M * M), qy = new Float32Array(M * M), came = new Float32Array(M * M).fill(1e5), top = new Float32Array(M * M), fast = new Float32Array(M * M), C = i => (i + .5) * dx - half, I = x => clamp(Math.floor((x + half) / dx), 1, M - 2);
    for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) z[j * M + i] = H(C(i), C(j));
    const ti = I(d.toe[0]), tj = I(d.toe[1]), src = []; { const R = Math.max(1, Math.min(8, Math.round(b.wide / 2 / dx))); for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { const a = ti + i, q = tj + j, o = q * M + a; if (a > 2 && q > 2 && a < M - 3 && q < M - 3 && i * i + j * j <= R * R + 1 && z[o] < z[tj * M + ti] + d.h * .3) src.push(o); } }
    // 水面不會漲得比水庫的一半還高,超過的水晚一點才流得出來
    const lid = z[tj * M + ti] + d.h * .5; let owe = 0;
    // 庫水往下游走,不倒灌回水庫
    const wall = new Uint8Array(M * M); { const N = 512, c = 2 * m.inner / N; for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) { const a = Math.floor((C(i) + m.inner) / c), q = Math.floor((C(j) + m.inner) / c); if (a >= 0 && q >= 0 && a < N && q < N && d.seen[q * N + a]) wall[j * M + i] = 1; } }
    let t = 0, i0 = ti - 2, i1 = ti + 2, j0 = tj - 2, j1 = tj + 2, out = 0; const tau = d.volume / b.peak;
    const S = {
      half, n: M, done: false, t: 0, tau, map: null, came, top,
      step(ms) {
        const stop = performance.now() + ms;
        while (t < LAST && performance.now() < stop) {
          let deep = .5; i0 = Math.max(1, i0 - 1); j0 = Math.max(1, j0 - 1); i1 = Math.min(M - 2, i1 + 1); j1 = Math.min(M - 2, j1 + 1); let a0 = M, a1 = 0, b0 = M, b1 = 0;
          for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const v = h[j * M + i]; if (v > .02) { if (v > deep) deep = v; if (i < a0) a0 = i; if (i > a1) a1 = i; if (j < b0) b0 = j; if (j > b1) b1 = j; } } if (a1) { i0 = Math.max(1, a0 - 1); i1 = Math.min(M - 2, a1 + 1); j0 = Math.max(1, b0 - 1); j1 = Math.min(M - 2, b1 + 1); }
          const dt = Math.min(8, .6 * dx / Math.sqrt(G * deep)), give = owe + b.peak * smooth(0, 60, t + dt) * Math.exp(-t / tau) * dt, each = give / (dx * dx * src.length); owe = give; for (const o of src) { const v = clamp(lid - z[o] - h[o], 0, each); h[o] += v; owe -= v * dx * dx; }
          // o 與它左邊(上邊)那格之間的單寬流量
          const face = (q, o, p) => { if (wall[o] || wall[p]) { q[o] = 0; return; } const a = z[o] + h[o], c = z[p] + h[p], f = Math.max(a, c) - Math.max(z[o], z[p]); if (f < .02) { q[o] = 0; return; } const v = (q[o] - G * f * dt * (a - c) / dx) / (1 + G * dt * .0025 * Math.abs(q[o]) / (f * f * Math.cbrt(f))), most = f * Math.sqrt(G * f); q[o] = clamp(v, -most, most); };
          for (let j = j0; j <= j1 + 1; j++) for (let i = i0; i <= i1 + 1; i++) { const o = j * M + i; face(qx, o, o - 1); face(qy, o, o - M); }
          // 一格流出的水不能超過它現有的水
          for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const o = j * M + i, w = (Math.max(0, -qx[o]) + Math.max(0, qx[o + 1]) + Math.max(0, -qy[o]) + Math.max(0, qy[o + M])) * dt / dx; if (w > h[o]) { const k = h[o] / w; if (qx[o] < 0) qx[o] *= k; if (qx[o + 1] > 0) qx[o + 1] *= k; if (qy[o] < 0) qy[o] *= k; if (qy[o + M] > 0) qy[o + M] *= k; } }
          t += dt; for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const o = j * M + i; let v = h[o] + (qx[o] - qx[o + 1] + qy[o] - qy[o + M]) * dt / dx; if (v < 1e-4) v = 0; if (i < 2 || j < 2 || i > M - 3 || j > M - 3) { out += v; v = 0; } h[o] = v; if (v > .3 && came[o] > 9e4) came[o] = t; if (v > .1) { top[o] = Math.max(top[o], v); fast[o] = Math.max(fast[o], v * 0 + Math.max(Math.abs(qx[o]), Math.abs(qy[o]))); } }
        }
        S.t = t; if (t >= LAST) finish(); return S.done;
      },
      // 某處的 [到達秒數, 最大水深, 最大水深 × 流速]
      at(x, y) { if (Math.max(Math.abs(x), Math.abs(y)) > half * .98) return null; const o = I(y) * M + I(x); return came[o] < 9e4 ? [came[o], top[o], fast[o]] : null; }
    };
    function finish() {
      const a = new Float32Array(M * M * 4); let n = 0, far = 0;
      for (let o = 0; o < M * M; o++) { const wet = came[o] < 9e4; a[o * 4] = came[o]; a[o * 4 + 1] = wet ? z[o] + top[o] : 0; a[o * 4 + 2] = wet ? clamp(h[o] / top[o]) : 0; a[o * 4 + 3] = top[o]; if (wet) { n++; far = Math.max(far, Math.hypot(C(o % M) - d.toe[0], C(o / M | 0) - d.toe[1])); } }
      // 往外多鋪幾格,水邊才會依地形的高低切齊
      for (let k = 0; k < 4; k++) { const b = a.slice(); for (let j = 1; j < M - 1; j++) for (let i = 1; i < M - 1; i++) { const o = j * M + i; if (b[o * 4] < 9e4) continue; let c = 0, s = [0, 0, 0]; for (const p of [o - 1, o + 1, o - M, o + M]) if (b[p * 4] < 9e4) { c++; for (let q = 0; q < 3; q++) s[q] += b[p * 4 + q]; } if (c) for (let q = 0; q < 3; q++) a[o * 4 + q] = s[q] / c; } }
      for (let o = 0; o < M * M; o++) if (a[o * 4] > 9e4) a[o * 4 + 1] = -5e3; S.map = a; S.area = n * dx * dx; S.far = far; S.edge = out > 0; S.done = true;
    }
    return S;
  }
  return { bridges, strain, cut, dam, breach, flood };
})();
