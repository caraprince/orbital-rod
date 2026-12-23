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

  // 從靜止釋放,垂直落下
  function fall({ h, m, shape, ld, tumble, metal = 'w' }) {
    const s = SHAPES[shape], { rho, Tm: TM, Q } = METALS[metal], b = body(shape, m, ld, rho), roll = tumble && shape !== 'sphere';
    // 翻滾時取隨機朝向的平均投影面積(表面積的四分之一)
    const A0 = roll ? (Math.PI * b.D * b.L + Math.PI * b.D * b.D / 2) / 4 : Math.PI * b.D * b.D / 4;
    const cds = roll ? [1, 1.4, 1.2] : s.cd, Rn = roll ? b.D / 2 : s.rn * b.D;
    let t = 0, v = 0, M = m, vmax = 0, qmax = 0, pmax = 0;
    const path = [{ t, h, v, q: 0 }];
    let lastH = h, y = h, n = 0;
    const acc = (y, v, M) => {
      const g = G0 * (RE / (RE + y)) ** 2, A = A0 * (M / m) ** (2 / 3);
      return g - .5 * density(y) * v * v * dragCoef(cds, v / sound(y)) * A / M;
    };
    while (y > 0 && n++ < 200000) {
      const dt = Math.min(y > 2e5 ? 5 : .5, (y > 1.5e5 ? .004 * y : 60) / Math.max(v, 20));
      const a1 = acc(y, v, M), vm = v + a1 * dt / 2, ym = y - v * dt / 2;
      const v2 = v + acc(ym, vm, M) * dt;
      y -= vm * dt; v = v2; t += dt;
      // Sutton–Graves 駐點熱通量,扣掉表面再輻射後用來熔蝕
      const q = 1.7415e-4 * Math.sqrt(density(y) / Rn) * v ** 3;
      const net = q - .5 * 5.67e-8 * TM ** 4;
      if (net > 0) M = Math.max(m * .01, M - net * A0 * (M / m) ** (2 / 3) / Q * dt);
      if (v > vmax) vmax = v;
      if (q > qmax) qmax = q;
      pmax = Math.max(pmax, density(y) * v * v);
      if (Math.abs(lastH - y) > Math.max(400, lastH * .012)) { path.push({ t, h: Math.max(0, y), v, q }); lastH = y; }
    }
    path.push({ t, h: 0, v, q: path[path.length - 1].q });
    return { t, v, m: M, vmax, qmax, pmax, path, body: b, tumble: roll, area: A0, rho };
  }

  // Collins 等人 (2005):1 千噸地表爆炸的尖峰過壓
  const over1kt = r => 75000 * 290 / (4 * r) * (1 + 3 * (290 / r) ** 1.3);
  const overpressure = (r, Eair) => over1kt(r / Math.cbrt(Eair / (TNT * 1000)));
  function radiusFor(p, Eair) {
    let a = 1, b = 1e5;
    for (let i = 0; i < 60; i++) { const c = Math.sqrt(a * b); over1kt(c) > p ? a = c : b = c; }
    return a * Math.cbrt(Eair / (TNT * 1000));
  }

  function impact(f, ground, eta) {
    const g = GROUND[ground], E = .5 * f.m * f.v * f.v, U2 = f.v * f.v, RHO = f.rho;
    const a = Math.cbrt(3 * f.m / (4 * Math.PI * RHO)), rr = g.rho / RHO, mu = g.mu, nu = .33;
    const p2 = G0 * a / U2, p3 = g.Y / (g.rho * U2);
    const piV = g.K1 * (p2 * rr ** ((6 * nu - 2 - mu) / (3 * mu)) + (g.K2 * p3 * rr ** ((6 * nu - 2) / (3 * mu))) ** ((2 + mu) / 2)) ** (-3 * mu / (2 + mu));
    const c = Math.cbrt(piV * f.m / g.rho), R = g.Kr * c, rim = 1.3 * R;
    // 侵徹深度:流體動力極限與剛體減速估計取較小者
    const Leff = f.body.V / f.area * (f.m / (f.body.V * RHO));
    const pen = Math.min(Leff * Math.sqrt(RHO / g.rho), RHO * Leff * U2 / (2 * g.S));
    const Eair = E * eta;
    return {
      E, tnt: E / TNT, Eair, rim, depth: g.Kd * c, pen,
      r20: radiusFor(138e3, Eair), r5: radiusFor(34.5e3, Eair), r1: radiusFor(6.9e3, Eair),
      ejecta: Math.cbrt((2 * R) ** 4 / (112 * .01)),
      mag: .67 * Math.log10(E) - 5.87
    };
  }
  return { RE, TNT, SHAPES, GROUND, METALS, body, fall, impact, density, sound, overpressure };
})();
if (typeof module !== 'undefined') module.exports = Physics;
