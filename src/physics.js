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

  // rho:密度;Tm:開始熔化的溫度(K);Q:從常溫加熱到熔化每公斤所需能量(顯熱加熔化熱);color:外觀
  const METALS = {
    w:  { name: '鎢合金', rho: 17600, Tm: 1750, Q: 1.0e6, color: 0x9aa1a5 }, // 其中的鎳鐵黏結相先熔化
    os: { name: '鋨',     rho: 22590, Tm: 3306, Q: 7.6e5, color: 0x8fa3b8 },
    au: { name: '金',     rho: 19300, Tm: 1337, Q: 2.0e5, color: 0xe0b040 },
    du: { name: '貧鈾',   rho: 19050, Tm: 1405, Q: 1.9e5, color: 0x6f7468 },
    pb: { name: '鉛',     rho: 11340, Tm: 601,  Q: 6.2e4, color: 0x70747e },
    fe: { name: '鋼',     rho: 7850,  Tm: 1770, Q: 1.2e6, color: 0xb4babd },
    ti: { name: '鈦合金', rho: 4430,  Tm: 1880, Q: 1.3e6, color: 0xa79f98 },
    al: { name: '鋁',     rho: 2700,  Tm: 900,  Q: 1.0e6, color: 0xdfe3e6 }
  };

  function body(shape, m, ld, rho) {
    const V = m / rho;
    if (shape === 'sphere') { const D = Math.cbrt(6 * V / Math.PI); return { V, D, L: D }; }
    const D = Math.cbrt(4 * V / (Math.PI * ld)); return { V, D, L: D * ld };
  }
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

  // 從高度 h 釋放,沒有向下的速度。path 的 a 為飛過的地心角,g 為速度與水平面的夾角(弧度)
  function fall({ h, m, shape, ld, tumble, metal = 'w', angle = 90 }) {
    const s = SHAPES[shape], { rho, Tm: TM, Q } = METALS[metal], b = body(shape, m, ld, rho), roll = tumble && shape !== 'sphere';
    // 翻滾時取隨機朝向的平均投影面積(表面積的四分之一)
    const A0 = roll ? (Math.PI * b.D * b.L + Math.PI * b.D * b.D / 2) / 4 : Math.PI * b.D * b.D / 4;
    const cds = roll ? [1, 1.4, 1.2] : s.cd, Rn = roll ? b.D / 2 : s.rn * b.D;
    const side = sidespeed(h, angle);
    let t = 0, v = side, M = m, vmax = 0, qmax = 0, pmax = 0;
    // w:向下的速度;u:橫向的速度;a:飛過的地心角
    let w = 0, u = side, a = 0, lastA = 0;
    const path = [{ t, h, v, q: 0, a, g: side ? 0 : Math.PI / 2 }];
    let lastH = h, y = h, n = 0;
    const acc = (y, w, u, M) => {
      const r = RE + y, v = Math.hypot(w, u), A = A0 * (M / m) ** (2 / 3), D = .5 * density(y) * v * dragCoef(cds, v / sound(y)) * A / M;
      return [G0 * (RE / r) ** 2 - u * u / r - D * w, w * u / r - D * u];
    };
    while (y > 0 && n++ < 200000) {
      const dt = Math.min(y > 2e5 ? 5 : .5, (y > 1.5e5 ? .004 * y : 60) / Math.max(v, 20));
      const k1 = acc(y, w, u, M), wm = w + k1[0] * dt / 2, um = u + k1[1] * dt / 2, ym = y - w * dt / 2, k2 = acc(ym, wm, um, M);
      y -= wm * dt; a += um / (RE + ym) * dt; w += k2[0] * dt; u += k2[1] * dt; v = Math.hypot(w, u); t += dt;
      // Sutton–Graves 駐點熱通量,扣掉表面再輻射後用來熔蝕
      const q = 1.7415e-4 * Math.sqrt(density(y) / Rn) * v ** 3;
      const net = q - .5 * 5.67e-8 * TM ** 4;
      if (net > 0) M = Math.max(m * .01, M - net * A0 * (M / m) ** (2 / 3) / Q * dt);
      if (v > vmax) vmax = v;
      if (q > qmax) qmax = q;
      pmax = Math.max(pmax, density(y) * v * v);
      if (Math.abs(lastH - y) > Math.max(400, lastH * .012) || a - lastA > .01) { path.push({ t, h: Math.max(0, y), v, q, a, g: Math.atan2(w, u) }); lastH = y; lastA = a; }
    }
    const ang = Math.atan2(w, u); path.push({ t, h: 0, v, q: path[path.length - 1].q, a, g: ang });
    return { t, v, m: M, ang, side, range: a * RE, vmax, qmax, pmax, path, body: b, tumble: roll, area: A0, rho };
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
    const g = GROUND[ground], E = .5 * f.m * f.v * f.v, U2 = f.v * f.v, RHO = f.rho;
    const a = Math.cbrt(3 * f.m / (4 * Math.PI * RHO)), rr = g.rho / RHO, mu = g.mu, nu = .33;
    const p2 = G0 * a / U2, p3 = g.Y / (g.rho * U2);
    const piV = g.K1 * (p2 * rr ** ((6 * nu - 2 - mu) / (3 * mu)) + (g.K2 * p3 * rr ** ((6 * nu - 2) / (3 * mu))) ** ((2 + mu) / 2)) ** (-3 * mu / (2 + mu));
    // 斜著撞時,坑徑依 Collins 等人乘上 sin 的立方根,往下穿的深度依 sin
    const sin = Math.sin(f.ang), deg = f.ang * 180 / Math.PI, c = Math.cbrt(piV * f.m / g.rho * sin), R = g.Kr * c, rim = 1.3 * R;
    // 侵徹深度:流體動力極限與剛體減速估計取較小者
    const Leff = f.body.V / f.area * (f.m / (f.body.V * RHO));
    const pen = Math.min(Leff * Math.sqrt(RHO / g.rho), RHO * Leff * U2 / (2 * g.S)) * sin;
    const Eair = E * eta;
    return {
      E, tnt: E / TNT, Eair, deg, asp: ground === 'water' ? 1 : oval(deg), skew: deg >= 89.5 ? 0 : .95 * Math.cos(f.ang), dir: [1, 0], rim, depth: g.Kd * c, pen,
      r20: radiusFor(138e3, Eair), r5: radiusFor(34.5e3, Eair), r1: radiusFor(6.9e3, Eair),
      ejecta: Math.cbrt((2 * R) ** 4 / (112 * .01)),
      mag: .67 * Math.log10(E) - 5.87
    };
  }
  return { RE, TNT, SHAPES, GROUND, METALS, body, fall, impact, sidespeed, rimAt, lobe, density, sound, overpressure };
})();
if (typeof module !== 'undefined') module.exports = Physics;
