// 物理模型:所有單位皆為 SI(公尺、公斤、秒、焦耳、帕)
const Physics = (() => {
  const G0 = 9.80665, RE = 6371e3, TNT = 4.184e9; // TNT:每公噸焦耳數
  // 美國標準大氣密度 [高度 km, 密度 kg/m³],取對數內插
  const ATM = [[0,1.225],[5,.7364],[10,.4135],[15,.1948],[20,.08891],[25,.04008],[30,.01841],[40,3.996e-3],[50,1.027e-3],[60,3.097e-4],[70,8.283e-5],[80,1.846e-5],[90,3.4e-6],[100,5.6e-7],[120,2.2e-8],[150,2.07e-9],[200,2.5e-10],[300,1.9e-11],[500,5.2e-13],[1000,3.6e-15]];
  function density(h) {
    const k = h / 1000;
    if (k <= 0) return 1.225;
    if (k >= 1000) return 0;
    let i = 1; while (ATM[i][0] < k) i++;
    const [a, p] = ATM[i-1], [b, q] = ATM[i];
    return p * Math.pow(q / p, (k - a) / (b - a));
  }
  const sound = h => Math.max(295, 340.3 - 4.1 * h / 1000);

  // cd:[次音速, 穿音速峰值, 高超音速];rn:鼻端曲率半徑/直徑;eta:耦合到空氣震波的能量比例
  const SHAPES = {
    cone:   { name: '尖錐棒', cd: [.12, .35, .12], rn: .08, eta: .08 },
    round:  { name: '圓頭棒', cd: [.2, .6, .92],   rn: .5,  eta: .12 },
    flat:   { name: '平頭棒', cd: [.85, 1.4, 1.7], rn: .8,  eta: .15 },
    sphere: { name: '球體',   cd: [.47, 1, .92],   rn: .5,  eta: .3 }
  };
  // Holsapple 撞擊坑縮放常數(Kr 半徑係數、Kd 深度係數);S:抗侵徹阻力
  const GROUND = {
    soil:  { name: '乾土',        K1: .15, K2: 1, mu: .4,  Y: 3e5,    rho: 1700, Kr: 1.1, Kd: .6,  S: 2e7 },
    soft:  { name: '軟岩、硬土',  K1: .04, K2: 1, mu: .55, Y: 1.3e6,  rho: 2300, Kr: 1.1, Kd: .6,  S: 1e8 },
    hard:  { name: '硬岩',        K1: .06, K2: 1, mu: .55, Y: 1.44e7, rho: 3000, Kr: 1.1, Kd: .6,  S: 6e8 },
    water: { name: '海水',        K1: 1,   K2: 0, mu: .55, Y: 0,      rho: 1000, Kr: .8,  Kd: .75, S: 1e6 }
  };

  // rho:密度;Tm:開始熔化的溫度(K);Q:從常溫加熱到熔化每公斤所需能量(顯熱加熔化熱);k:導熱係數;c:比熱;Y:降伏強度(Pa,概略值);color:外觀
  const METALS = {
    w:  { name: '鎢合金', rho: 17600, Tm: 1750, Q: 1.0e6, k: 100, c: 150, Y: 6e8,   color: 0x9aa1a5 }, // 其中的鎳鐵黏結相先熔化
    os: { name: '鋨',     rho: 22590, Tm: 3306, Q: 7.6e5, k: 88,  c: 135, Y: 5e8,   color: 0x8fa3b8 },
    au: { name: '金',     rho: 19300, Tm: 1337, Q: 2.0e5, k: 280, c: 135, Y: 1.2e8, color: 0xe0b040 },
    du: { name: '貧鈾',   rho: 19050, Tm: 1405, Q: 1.9e5, k: 35,  c: 140, Y: 7.5e8, color: 0x6f7468 },
    pb: { name: '鉛',     rho: 11340, Tm: 601,  Q: 6.2e4, k: 33,  c: 133, Y: 3.3e7, color: 0x70747e },
    fe: { name: '鋼',     rho: 7850,  Tm: 1770, Q: 1.2e6, k: 35,  c: 620, Y: 7e8,   color: 0xb4babd },
    ti: { name: '鈦合金', rho: 4430,  Tm: 1880, Q: 1.3e6, k: 14,  c: 640, Y: 9.1e8, color: 0xa79f98 },
    al: { name: '鋁',     rho: 2700,  Tm: 900,  Q: 1.0e6, k: 160, c: 980, Y: 5e8,   color: 0xdfe3e6 }
  };

  function body(shape, m, ld, rho) {
    const V = m / rho;
    if (shape === 'sphere') { const D = Math.cbrt(6 * V / Math.PI); return { V, D, L: D }; }
    const D = Math.cbrt(4 * V / (Math.PI * ld)); return { V, D, L: D * ld };
  }
  const clamp1 = x => Math.min(1, Math.max(0, x));
  function dragCoef(c, M) {
    if (M < .8) return c[0];
    if (M < 1.2) return c[0] + (c[1] - c[0]) * (M - .8) / .4;
    if (M < 5) return c[1] + (c[2] - c[1]) * (M - 1.2) / 3.8;
    return c[2];
  }

  // 要在真空中以 angle 度的入射角到達地面,從高度 h 釋放時得留多少橫向速度(公尺/秒);90 度為垂直落下
  function sidespeed(h, angle) {
    if (angle >= 90) return 0; const c2 = Math.cos(angle * Math.PI / 180) ** 2, ra = RE + h, W = 2 * G0 * RE * h / ra;
    return Math.sqrt(c2 * RE * RE * W / (ra * ra - c2 * RE * RE));
  }

  // 從高度 h 釋放,沒有向下的速度。path 的 a 為飛過的地心角,g 為速度與水平面的夾角(弧度),M 為剩下的重量比例,n 為塊數
  //
  // 燒蝕:表面先被加熱到熔點,之後多出來的熱才用來熔掉金屬;表面溫度取半無限厚固體受熱的近似解 T² = (4/π) q H / (kρc),H 為累積吸熱。
  //   棒頭用 Sutton–Graves 駐點熱通量,尖頭會越熔越鈍;棒身側面用紊流加熱的概略值。
  // 解體:迎面的壓力加上歪斜造成的彎曲應力,超過材質強度就斷成幾截。碎塊翻滾下落,撐不住就再對半分,越小越結實(Weibull)。
  const PIECE = 2.5, WEAK = .15, SKEW = .01, TUMBLE = .2;
  function fall({ h, m, shape, ld, tumble, metal = 'w', angle = 90 }) {
    const s = SHAPES[shape], { rho, Tm: TM, Q, k: kc, c: cp, Y } = METALS[metal], b = body(shape, m, ld, rho), ball = shape === 'sphere', roll = tumble && !ball, R = b.D / 2, cone = shape === 'cone', Lc = Math.min(.4 * b.L, 5 * R);
    // 翻滾時取隨機朝向的平均投影面積(表面積的四分之一)
    const mean = o => (Math.PI * o.D * o.L + Math.PI * o.D * o.D / 2) / 4, side = sidespeed(h, angle), T0 = 288;
    let t = 0, v = side, vmax = 0, qmax = 0;
    // w:向下的速度;u:橫向的速度;a:飛過的地心角;M:總重;n:塊數;loose:是否翻滾
    let w = 0, u = side, a = 0, lastA = 0, M = m, n = 1, loose = roll, piece = b, area = roll ? mean(b) : Math.PI * R * R, tip = 0, noseLost = 0, H1 = 0, H2 = 0, thin = 1, stress = 0, broke = null, dist = 0; const splits = [];
    const path = [{ t, h, v, q: 0, a, g: side ? 0 : Math.PI / 2, M: 1, n: 1, tip: 0 }];
    let lastH = h, y = h, steps = 0, cds = roll ? [1, 1.4, 1.2] : s.cd;
    const acc = (y, w, u) => {
      const r = RE + y, v = Math.hypot(w, u), D = .5 * density(y) * v * dragCoef(cds, v / sound(y)) * area * n / M;
      return [G0 * (RE / r) ** 2 - u * u / r - D * w, w * u / r - D * u];
    };
    const mark = q => { path.push({ t, h: Math.max(0, y), v, q, a, g: Math.atan2(w, u), M: M / m, n, tip }); lastH = y; lastA = a; };
    // 表面溫度與熔掉的重量;H 為已吸收的熱(每平方公尺)
    // 開始熔化後,往內部傳的熱只剩 (2/π) kρc ΔT² / H。傳回 [新的 H, 熔掉的重量]
    const K = kc * rho * cp * (TM - T0) ** 2, melt = (q, H, A, dt) => { const net = q - 5.67e-8 * TM ** 4, inward = H ? .6366 * K / H : Infinity; return net > 0 && 1.273 * q * H > K ? [H + Math.min(q, inward) * dt, Math.max(0, net - inward) * A / Q * dt] : [H + q * dt, 0]; };
    const chunk = () => { piece = ball ? body('sphere', M / n, 1, rho) : body('flat', M / n, PIECE, rho); area = mean(piece); cds = [1, 1.4, 1.2]; loose = true; };
    while (y > 0 && steps++ < 200000) {
      const dt = Math.min(y > 2e5 ? 5 : .5, (y > 1.5e5 ? .004 * y : 60) / Math.max(v, 20));
      const k1 = acc(y, w, u), wm = w + k1[0] * dt / 2, um = u + k1[1] * dt / 2, ym = y - w * dt / 2, k2 = acc(ym, wm, um);
      y -= wm * dt; a += um / (RE + ym) * dt; w += k2[0] * dt; u += k2[1] * dt; v = Math.hypot(w, u); t += dt; if (broke) dist += v * dt;
      const d = density(y), p = d * v * v, rn = loose ? piece.D / 2 : Math.max(s.rn * b.D, tip), q = 1.7415e-4 * Math.sqrt(d / rn) * v ** 3;
      if (q > 1e4 && M > m * .001) {
        let lost;
        if (loose) { const As = 4 * area * n, qe = q * .15; [H1, lost] = melt(qe, H1, As, dt); }
        else {
          const An = ball || !cone ? Math.PI * R * R * 2 : Math.PI * Math.min(R, rn) ** 2 * 2, qn = q * .6; let x, z; [H1, x] = melt(qn, H1, An, dt); noseLost += x;
          if (cone) tip = Math.min(R, R / Lc * Math.cbrt(3 * noseLost / rho * Lc * Lc / (Math.PI * R * R)));
          const qs = ball ? 0 : 2e-4 * d * v ** 3 * (d * v * b.L / 5e-5 > 1e6 ? 1 : .3); [H2, z] = melt(qs, H2, Math.PI * b.D * b.L, dt); lost = x + z; thin *= 1 - z / M;
          if (cone) { const f = (tip / R) ** 2; cds = s.cd.map((c, i) => c + (SHAPES.round.cd[i] - c) * f); }
        }
        const M2 = Math.max(m * .001, M - lost); area = loose || ball ? area * (M2 / M) ** (2 / 3) : Math.PI * R * R * thin; M = M2;
      }
      // 整根受熱變軟
      const warm = clamp1(1 - (loose ? H1 * 4 * area * n : H2 * Math.PI * b.D * b.L) / (M * cp) / (TM - T0)), hold = Y * Math.max(.05, warm) * n ** WEAK;
      const load = p * (broke || ball ? 1 : .5 * dragCoef(cds, 9) + .764 * (roll ? TUMBLE : SKEW) * ld * ld); if (!broke) stress = Math.max(stress, load / (Y * Math.max(.05, warm)));
      if (load > hold && n < 4096 && M > m * .002) {
        if (!broke) { broke = { h: y, v, t }; n = ball ? 2 : Math.max(2, Math.round(ld / PIECE)); mark(q); } else n *= 2;
        splits.push([Math.sqrt(1.5 * d / rho), dist]); chunk(); mark(q);
      }
      if (v > vmax) vmax = v;
      if (q > qmax) qmax = q;
      if (Math.abs(lastH - y) > Math.max(400, lastH * .012) || a - lastA > .01) mark(q);
    }
    const ang = Math.atan2(w, u), last = path[path.length - 1].q; y = 0; mark(last);
    // 碎塊散開:每次斷裂給一點橫向速度,一路飛散到地面
    const spread = Math.hypot(0, ...splits.map(([k, at]) => k * (dist - at)));
    return { t, v, m: M, n, broke, spread, stress, tip, ang, side, range: a * RE, vmax, qmax, path, body: b, piece, tumble: roll, area, rho };
  }

  // Collins 等人 (2005):1 千噸地表爆炸的尖峰過壓
  const over1kt = r => 75000 * 290 / (4 * r) * (1 + 3 * (290 / r) ** 1.3);
  const overpressure = (r, Eair) => over1kt(r / Math.cbrt(Eair / (TNT * 1000)));
  function radiusFor(p, Eair) {
    let a = 1, b = 1e5;
    for (let i = 0; i < 60; i++) { const c = Math.sqrt(a * b); over1kt(c) > p ? a = c : b = c; }
    return a * Math.cbrt(Eair / (TNT * 1000));
  }

  // 斜向撞擊的坑形,長寬比與偏斜程度為示意值:[角度, 長 ÷ 寬]
  const OVAL = [[20, 1.8], [30, 1.4], [45, 1.15], [60, 1.05], [90, 1]];
  function oval(deg) { if (deg <= 20) return 1.8; if (deg >= 89.5) return 1; let i = 1; while (OVAL[i][0] < deg) i++; const [a, p] = OVAL[i - 1], [b, q] = OVAL[i]; return p + (q - p) * (deg - a) / (b - a); }
  // 從坑心往 (x, z) 方向看,坑緣離平均半徑的倍數;d 帶有 asp(長寬比)與 dir(飛行方向的單位向量)
  function rimAt(d, x, z) {
    if (!(d.asp > 1)) return 1; const l = Math.hypot(x, z) || 1, u = (x * d.dir[0] + z * d.dir[1]) / l, v = (x * d.dir[1] - z * d.dir[0]) / l; return 1 / Math.hypot(u / Math.sqrt(d.asp), v * Math.sqrt(d.asp));
  }
  // 噴出物往前方飛得遠,往來向飛得近
  const lobe = (d, x, z) => 1 + (d.skew || 0) * (x * d.dir[0] + z * d.dir[1]) / (Math.hypot(x, z) || 1);

  function impact(f, ground, eta) {
    // 斷成多塊時,坑由單一碎塊決定;震波介於各炸各的與一起炸之間,看散得多開;散得很開時取面積相當的圓
    const g = GROUND[ground], E = .5 * f.m * f.v * f.v, one = f.m / f.n, U2 = f.v * f.v, RHO = f.rho;
    const a = Math.cbrt(3 * one / (4 * Math.PI * RHO)), rr = g.rho / RHO, mu = g.mu, nu = .33;
    const p2 = G0 * a / U2, p3 = g.Y / (g.rho * U2);
    const piV = g.K1 * (p2 * rr ** ((6 * nu - 2 - mu) / (3 * mu)) + (g.K2 * p3 * rr ** ((6 * nu - 2) / (3 * mu))) ** ((2 + mu) / 2)) ** (-3 * mu / (2 + mu));
    // 斜著撞時,坑徑依 Collins 等人乘上 sin 的立方根,往下穿的深度依 sin
    const sin = Math.sin(f.ang), deg = f.ang * 180 / Math.PI, c = Math.cbrt(piV * one / g.rho * sin), R = g.Kr * c, rim = 1.3 * R;
    // 侵徹深度:流體動力極限與剛體減速估計取較小者
    const Leff = one / RHO / f.area;
    const pen = Math.min(Leff * Math.sqrt(RHO / g.rho), RHO * Leff * U2 / (2 * g.S)) * sin;
    const Eair = E * eta, reach = p => { const r = radiusFor(p, Eair / f.n); return f.n > 1 ? Math.min(Math.sqrt(f.n) * r, f.spread + r * Math.cbrt(1 + (f.n - 1) / (1 + (f.spread / r) ** 2))) : r; };
    return {
      E, tnt: E / TNT, Eair, n: f.n, spread: f.spread, deg, asp: ground === 'water' ? 1 : oval(deg), skew: deg >= 89.5 ? 0 : .95 * Math.cos(f.ang), dir: [1, 0], rim, depth: g.Kd * c, pen,
      r20: reach(138e3), r5: reach(34.5e3), r1: reach(6.9e3),
      ejecta: Math.cbrt((2 * R) ** 4 / (112 * .01)),
      mag: .67 * Math.log10(E) - 5.87
    };
  }
  return { RE, TNT, SHAPES, GROUND, METALS, body, fall, impact, sidespeed, rimAt, lobe, density, sound, overpressure };
})();
if (typeof module !== 'undefined') module.exports = Physics;
