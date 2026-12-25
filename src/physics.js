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
    let w = 0, u = side, a = 0, lastA = 0, M = m, n = 1, loose = roll, piece = b, area = roll ? mean(b) : Math.PI * R * R, tip = 0, noseLost = 0, H1 = 0, H2 = 0, thin = 1, stress = 0, broke = null, end = null, dist = 0; const splits = [];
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
        splits.push([Math.sqrt(1.5 * d / rho), dist]); chunk(); mark(q); end = { y, w, u, a, t, M: M / m, H1, dist, spread: splits.slice(0, -1), k: splits[splits.length - 1][0] };
      }
      if (v > vmax) vmax = v;
      if (q > qmax) qmax = q;
      if (Math.abs(lastH - y) > Math.max(400, lastH * .012) || a - lastA > .01) mark(q);
    }
    const ang = Math.atan2(w, u), last = path[path.length - 1].q; y = 0; mark(last);
    // 碎塊散開:每次斷裂給一點橫向速度,一路飛散到地面
    const spread = Math.hypot(0, ...splits.map(([k, at]) => k * (dist - at)));
    const pieces = end ? shatter({ last: end, n, M: end.M * m, ball, rho, metal }) : null;
    return { pieces, t, v, m: M, n, broke, spread, stress, tip, ang, side, range: a * RE, vmax, qmax, path, body: b, piece, tumble: roll, area, rho };
  }

  // ---------- 每塊碎片 ----------
  const hash = (i, j) => { let h = Math.imul(i + 1, 374761393) ^ Math.imul(j + 1, 668265263); h = Math.imul(h ^ h >>> 13, 1274126177); h = Math.imul(h ^ h >>> 15, 2246822519); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
  // 單一碎塊從最後一次斷裂的位置落到地面
  function tail({ y, w, u, a, H1 }, m, ball, metal) {
    const { rho, Tm, Q, k, c } = METALS[metal], K = k * rho * c * (Tm - 288) ** 2, cd = [1, 1.4, 1.2], b = ball ? body('sphere', m, 1, rho) : body('flat', m, PIECE, rho), A0 = ball ? Math.PI * b.D * b.D / 4 : (Math.PI * b.D * b.L + Math.PI * b.D * b.D / 2) / 4;
    let M = m, area = A0, H = H1, t = 0, s = 0, v = Math.hypot(w, u); const a0 = a;
    for (let i = 0; y > 0 && i < 4000; i++) {
      const D = .5 * density(y) * v * dragCoef(cd, v / sound(y)) * area / M, dt = Math.min(1, Math.max(y, 30) / 40 / Math.max(20, w), .06 / D), e = Math.exp(-D * dt), g = G0 * (RE / (RE + y)) ** 2 - u * u / (RE + y), f = (1 - e) / D;
      y -= w * f + g * (dt - f) / D; const ux = u * f; a += ux / (RE + y); w = w * e + g * f; u *= e; v = Math.hypot(w, u); t += dt; s += v * dt;
      const d = density(Math.max(0, y)), q = 1.7415e-4 * Math.sqrt(d / (b.D / 2)) * v ** 3 * .15;
      if (q > 1e4 && M > m * .02) { const net = q - 5.67e-8 * Tm ** 4, inward = H ? .6366 * K / H : Infinity; if (net > 0 && 1.273 * q * H > K) { M = Math.max(m * .02, M - Math.max(0, net - inward) * 4 * area / Q * dt); H += Math.min(q, inward) * dt; area = A0 * (M / m) ** (2 / 3); } else H += q * dt; }
    }
    return { m: M, v, t, s, x: (a - a0) * RE, ang: Math.atan2(w, u), area };
  }
  // 碎塊大小採指數分布(Grady–Kipp):多數很小、少數很大;超過平均 2.5 倍的會再斷,不列入。由重到輕排
  // 先算幾種重量怎麼落下,其餘用內插。al、cr:沿飛行方向與橫向的落點(公尺),以最重的一塊為原點;late:比第一塊晚多久落地
  function shatter({ last, n, M, ball, rho, metal }) {
    let w = Array.from({ length: n }, (_, i) => Math.min(2.5, Math.max(.03, -Math.log((i + .5) / n)))); const sum = w.reduce((a, b) => a + b), mean = M / n; w = w.map(q => q * n / sum);
    const K = n > 1 ? 9 : 1, lo = Math.log(w[n - 1]), hi = Math.log(w[0]), step = (hi - lo) / (K - 1) || 1, cls = Array.from({ length: K }, (_, i) => tail(last, Math.exp(lo + step * i) * mean, ball, metal));
    const list = w.map((q, i) => {
      const f = Math.min(K - 1.0001, Math.max(0, (Math.log(q) - lo) / step)), j = Math.floor(f), k = f - j, A = cls[j], B = cls[j + 1], mid = key => A[key] + (B[key] - A[key]) * k, ang = mid('ang'), s = mid('s');
      // 每次斷裂都給一點橫向速度,飛得越遠散得越開
      const kick = Math.hypot(last.k * s, ...last.spread.map(([z, at]) => z * (last.dist - at + s))) * .7, r = Math.sqrt(-2 * Math.log(1 - .97 * hash(i, 2))), c = hash(i, 7) * Math.PI * 2;
      return { m: q * mean * (A.m / (Math.exp(lo + step * j) * mean) * (1 - k) + B.m / (Math.exp(lo + step * (j + 1)) * mean) * k), v: Math.exp(Math.log(A.v) * (1 - k) + Math.log(B.v) * k), ang, area: Math.exp(Math.log(A.area) * (1 - k) + Math.log(B.area) * k), al: mid('x') + kick * r * Math.cos(c) / Math.max(.25, Math.sin(ang)), cr: kick * r * Math.sin(c), t: mid('t') };
    });
    const { al, cr } = list[0], first = Math.min(...list.map(p => p.t)); for (const p of list) { p.al -= al; p.cr -= cr; p.late = p.t - first; } return list;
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

  // 一塊(或整根)打進地面的坑
  function dent({ m, v, ang, area }, ground, RHO) {
    const g = GROUND[ground], U2 = v * v, a = Math.cbrt(3 * m / (4 * Math.PI * RHO)), rr = g.rho / RHO, mu = g.mu, nu = .33;
    const p2 = G0 * a / U2, p3 = g.Y / (g.rho * U2);
    const piV = g.K1 * (p2 * rr ** ((6 * nu - 2 - mu) / (3 * mu)) + (g.K2 * p3 * rr ** ((6 * nu - 2) / (3 * mu))) ** ((2 + mu) / 2)) ** (-3 * mu / (2 + mu));
    // 斜著撞時,坑徑依 Collins 等人乘上 sin 的立方根,往下穿的深度依 sin
    const sin = Math.sin(ang), c = Math.cbrt(piV * m / g.rho * sin), R = g.Kr * c;
    // 侵徹深度:流體動力極限與剛體減速估計取較小者
    const Leff = m / RHO / area;
    return { R, rim: 1.3 * R, depth: g.Kd * c, pen: Math.min(Leff * Math.sqrt(RHO / g.rho), RHO * Leff * U2 / (2 * g.S)) * sin };
  }
  // 樹林倒伏的距離,美國國防核子局依試爆資料整理的圖表(AD-763750):針葉林在 1.6、2.7 psi 倒 10%、90%(20 萬噸),闊葉林為 8.5、15 psi(25 萬噸)
  // 爆炸越小、風吹得越短,同樣的壓力吹倒的樹越少:當量差 1000 倍,尺度化距離差 1.7(針葉)與 1.5 倍(闊葉)
  // 傳回 [針葉倒九成, 針葉倒一成, 闊葉倒九成, 闊葉倒一成] 的距離
  function felling(Eair) {
    const kt = Eair / (TNT * 1000), a = Math.min(1.5, (kt / 200) ** .0768), b = Math.min(1.5, (kt / 250) ** .0587); return [radiusFor(18.6e3, Eair) * a, radiusFor(11e3, Eair) * a, radiusFor(103e3, Eair) * b, radiusFor(58.6e3, Eair) * b];
  }
  // 斷成多塊時,坑的數字取最重的一塊(main);r20、r5、r1 是全部能量集中一處的半徑,實際範圍由 strew 合併每一塊算出
  function impact(f, ground, eta) {
    const ps = f.pieces, main = ps ? ps[0] : f, E = ps ? ps.reduce((s, p) => s + .5 * p.m * p.v * p.v, 0) : .5 * f.m * f.v * f.v, { R, rim, depth, pen } = dent(main, ground, f.rho), deg = main.ang * 180 / Math.PI;
    const Eair = E * eta, r1 = radiusFor(6.9e3, Eair), one = r1 / Math.cbrt(E);
    if (ps) for (const p of ps) { p.E = .5 * p.m * p.v * p.v; const q = dent(p, ground, f.rho); p.rim = q.rim; p.depth = q.depth; p.r1 = one * Math.cbrt(p.E); }
    return {
      E, tnt: E / TNT, tnt1: ps ? ps[0].E / TNT : E / TNT, Eair, n: f.n, pieces: ps, m: ps ? ps.reduce((s, p) => s + p.m, 0) : f.m, v: main.v, deg, asp: ground === 'water' ? 1 : oval(deg), skew: deg >= 89.5 ? 0 : .95 * Math.cos(main.ang), dir: [1, 0], rim, depth, pen,
      r20: radiusFor(138e3, Eair), r5: radiusFor(34.5e3, Eair), r1, r10: radiusFor(69e3, Eair), r100: radiusFor(690e3, Eair), fell: felling(Eair),
      ejecta: Math.cbrt((2 * R) ** 4 / (112 * .01)),
      mag: .67 * Math.log10(E) - 5.87
    };
  }
  // ---------- 地形對震波的影響 ----------
  // 1 千噸的過壓反查距離
  const back1kt = (() => { const n = 480, t = Array.from({ length: n }, (_, i) => Math.log(over1kt(Math.exp(i / (n - 1) * 11.5)))); return p => { const q = Math.log(p); let a = 0, b = n - 1; while (b - a > 1) { const c = a + b >> 1; t[c] > q ? a = c : b = c; } return Math.exp((a + (t[a] - q) / (t[a] - t[b])) / (n - 1) * 11.5); }; })();
  // 從 (x0, z0) 往四周每個方向走一遍地形剖面,算出震波能傳多遠:大於 1 傳得比平地遠,小於 1 較近
  // 山後:震波要繞過稜線,多走的路越長(相對於震波長度)衰減越多,用隔音牆的繞射公式(Maekawa)估計,最多 15 分貝
  // 迎著震波的坡:反射使壓力上升;兩側都是山的谷地:震波散不開,衰減較慢(這兩項為示意值)
  // H(x, z) 為地面高度(公尺)。傳回 (x, z) → [倍數, 繞過地形的路程]
  function relief(H, x0, z0, Eair) {
    const NA = 180, NS = 110, r1 = radiusFor(6.9e3, Eair), R = r1 * 1.75, ds = R / NS, unit = Math.cbrt(Eair / (TNT * 1000)), gain = new Float32Array(NA * (NS + 1)).fill(1), way = new Float32Array(NA * (NS + 1)), up = Math.max(2, .012 * r1), h0 = H(x0, z0) + up, wave = .25 * r1, back = Math.max(2, Math.round(.05 * R / ds));
    const ramp = (a, b, x) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); }; let most = 0;
    for (let a = 0; a < NA; a++) {
      const c = Math.cos(a / NA * 2 * Math.PI), s = Math.sin(a / NA * 2 * Math.PI), y = [h0 - up], S = [0], Y = [h0], L = [0]; let walls = 0;
      for (let i = 1; i <= NS; i++) {
        const d = i * ds, x = x0 + c * d, z = z0 + s * d, h = y[i] = H(x, z), t = h + 2;
        // 從爆點拉一條繃緊的線到這裡,被地形頂起的轉折點就是要繞過的稜線
        let k = S.length - 1; while (k && (Y[k] - Y[k - 1]) * (d - S[k]) <= (t - Y[k]) * (S[k] - S[k - 1])) k--;
        const path = L[k] + Math.hypot(d - S[k], t - Y[k]); let over = 0; for (let j = 1; j <= k; j++) over = Math.max(over, Y[j] - (h0 + (t - h0) * S[j] / d));
        // 高程資料有房屋與樹冠的雜訊,高出不到十幾公尺的不算
        const extra = (path - Math.hypot(d, t - h0)) * ramp(8, 25, over), dB = Math.min(15, 10 * Math.log10(1 + 40 * extra / wave));
        const j = Math.max(0, i - back), rise = (h - y[j]) / Math.hypot(h - y[j], (i - j) * ds), hit = 1 + .8 * Math.max(0, rise - .06) * ramp(6, 20, h - y[j]);
        const o = Math.max(40, .25 * d), wall = Math.min(H(x - s * o, z + c * o), H(x + s * o, z - c * o)) - h; walls += ramp(10, 30, wall) * Math.min(.6, wall / o);
        const F = 10 ** (-dB / 20) * hit * (1 + walls / i), o2 = a * (NS + 1) + i, g = d / (unit * back1kt(F * over1kt(d / unit))); gain[o2] = 1 + (Math.min(1.6, g) - 1) * ramp(.01, .04, d / r1); way[o2] = path; if (d < r1 * 1.2) most = Math.max(most, Math.abs(gain[o2] - 1));
        let q = S.length; while (q > 1 && (Y[q - 1] - Y[q - 2]) * (d - S[q - 1]) <= (h - Y[q - 1]) * (S[q - 1] - S[q - 2])) q--;
        S.length = Y.length = L.length = q; L.push(L[q - 1] + Math.hypot(d - S[q - 1], h - Y[q - 1])); S.push(d); Y.push(h);
      }
    }
    const f = (x, z) => { x -= x0; z -= z0; const r = Math.hypot(x, z), u = Math.min(r / ds, NS - .001), v = (Math.atan2(z, x) / (2 * Math.PI) + 1) % 1 * NA, i = Math.floor(u), a = Math.floor(v) % NA, b = (a + 1) % NA, p = u - i, q = v - Math.floor(v), W = NS + 1, m = t => (t[a * W + i] * (1 - p) + t[a * W + i + 1] * p) * (1 - q) + (t[b * W + i] * (1 - p) + t[b * W + i + 1] * p) * q; return [m(gain), r <= R ? Math.max(r, m(way)) : r]; };
    f.most = most; return f;
  }
  const reading = (H, cell, N) => (a, x, z, out) => { const u = (x + H) / cell - .5, v = (z + H) / cell - .5; if (u < 0 || v < 0 || u >= N - 1 || v >= N - 1) return out; const i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, o = j * N + i; return (a[o] * (1 - f) + a[o + 1] * f) * (1 - g) + (a[o + N] * (1 - f) + a[o + N + 1] * f) * g; };
  // 沒有斷裂的棒子落在有起伏的地方:同樣畫成一張災害圖。地形影響不大時維持圓形
  function drape(hit, ground) {
    const f = relief(ground, 0, 0, hit.Eair); if (f.most < .08) return;
    const N = 256, H = 1.75 * hit.r1, cell = 2 * H / N, D = new Float32Array(N * N), A = new Float32Array(N * N), read = reading(H, cell, N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = (i + .5) * cell - H, z = (j + .5) * cell - H, [g, w] = f(x, z); D[j * N + i] = Math.hypot(x, z) / g; A[j * N + i] = w; }
    const at = (x, z) => { const r = Math.hypot(x, z); return [read(D, x, z, r), read(A, x, z, r)]; }, size = lv => { let c = 0; for (const d of D) if (d < lv) c++; return c * cell * cell; };
    Object.assign(hit, { relief: true, shake: hit.tnt, field: { N, H, D, A, cell }, at, home: (x, z, w) => { const [d, a] = at(x, z), r = Math.hypot(x, z) || 1; return [d * (Math.max(0, r - w) + r) / 2 / r, a, 0]; }, span: Math.max(hit.r1, hit.rim * 2.2), eq: [hit.r20, hit.r5, hit.r1].map(l => Math.sqrt(size(l) / Math.PI)) });
  }
  // 把每塊碎片放到地圖上(x 向東、z 向南),再合併成一張災害圖
  // 震波的比例距離為 r / E^(1/3)。多塊同時爆時取 (Σ E / r³) 的 -1/3 次方:離一塊很近時由那塊決定,遠處等於全部能量集中一處
  // 圖上每格存相當距離 D(換算成全部能量集中一處時的距離,可直接和 r20、r5、r1 比)與震波最早到達的時間 A(公尺,以畫面上的波速換算)
  // ground(x, z):地面高度,有給就計入地形的影響
  function strew(hit, ground) {
    const ps = hit.pieces; if (!ps) return ground && drape(hit, ground); const [dx, dz] = hit.dir, cb = Math.cbrt(hit.E); let cx = 0, cz = 0;
    for (const p of ps) { p.x = p.al * dx - p.cr * dz; p.z = p.al * dz + p.cr * dx; cx += p.x * p.E / hit.E; cz += p.z * p.E / hit.E; p.far = Math.hypot(p.x, p.z); }
    const reach = ps.map(p => p.far + Math.max(p.r1, 3 * p.rim)).sort((a, b) => a - b), whole = Math.hypot(cx, cz) + hit.r1, most = reach[Math.floor((ps.length - 1) * .93)], N = 256;
    // 能量夠集中時,遠處的震波會合併,範圍比單塊大
    // 散得太遠時,現場畫面只取最重一塊的周圍,完整的分布看碎片落點圖
    joint = most < 1.5 * hit.r1 ? Math.max(most, whole) : most, span = Math.max(ps[0].r1, hit.rim * 2.2, Math.min(joint, Math.max(8 * ps[0].r1, 260))), H = Math.max(whole, reach[reach.length - 1], span * 1.3) * 1.05, cell = 2 * H / N, wave = span * .46;
    // 落地先後照實際順序,時間壓縮在 3.4 秒內
    const lag = ps.map(p => p.late).sort((a, b) => a - b)[ps.length >> 1] + .3; for (const p of ps) { p.wait = 3.4 * p.late / (p.late + lag); }
    const base = Math.min(...ps.map(p => p.wait)); for (const p of ps) p.wait -= base;
    // 最重的幾十塊逐塊算,其餘先併成一團一團,再補上近處
    const TOP = 48, G = 8, heap = new Map(); for (const p of ps.slice(TOP)) { const k = Math.floor((p.x / H + 1) / 2 * G) * 99 + Math.floor((p.z / H + 1) / 2 * G), o = heap.get(k) || { x: 0, z: 0, E: 0, wait: 9 }; o.x += p.x * p.E; o.z += p.z * p.E; o.E += p.E; o.wait = Math.min(o.wait, p.wait); heap.set(k, o); }
    const eta = hit.Eair / hit.E;
    // 夠集中時當成一次爆炸來算地形的影響,否則最重的幾塊各算各的
    const one = ground && most < 1.5 * hit.r1 ? relief(ground, 0, 0, hit.Eair) : null, each = new Map(); if (ground && !one) for (const p of ps.slice(0, 8)) each.set(p, relief(ground, p.x, p.z, p.E * eta)); hit.relief = !!(one ? one.most > .08 : [...each.values()].some(f => f.most > .08));
    const src = [...ps.slice(0, TOP), ...[...heap.values()].map(o => ({ x: o.x / o.E, z: o.z / o.E, E: o.E, wait: o.wait, soft: H / G * .6 }))], sum = new Float32Array(N * N), D = new Float32Array(N * N), A = new Float32Array(N * N).fill(1e9);
    const put = (p, i0, i1, j0, j1) => { const soft = Math.max(p.soft || 0, cell * .45) ** 2, w = p.wait * wave, f = hit.relief && (one || each.get(p)); for (let j = j0; j < j1; j++) { const z = (j + .5) * cell - H - p.z; for (let i = i0; i < i1; i++) { const x = (i + .5) * cell - H - p.x, q = x * x + z * z, r = Math.sqrt(q), o = j * N + i, s = Math.max(q, soft); const g = f ? f(x + p.x, z + p.z)[0] : 1; sum[o] += p.E * g * g * g / (s * Math.sqrt(s)); if (r + w < A[o]) A[o] = r + w; } } };
    for (const p of src) put(p, 0, N, 0, N);
    for (const p of ps.slice(TOP)) { const i = Math.floor((p.x + H) / cell), j = Math.floor((p.z + H) / cell), k = Math.min(20, Math.ceil(p.r1 * 1.4 / cell)); put(p, Math.max(0, i - k), Math.min(N, i + k + 1), Math.max(0, j - k), Math.min(N, j + k + 1)); }
    for (let o = 0; o < sum.length; o++) D[o] = cb / Math.cbrt(sum[o]);
    const field = { N, H, D, A, cell }, read = reading(H, cell, N);
    // 一棟建築的相當距離:w 為半寬。取中心與最近牆面的平均,和整根落下時的算法相同;hits:直接砸中它的塊數
    const near = ps.slice(0, 400), at = (x, z) => { const r = Math.hypot(x, z); return [read(D, x, z, r), read(A, x, z, r)]; };
    const home = (x, z, w) => { let [d, a] = at(x, z), hits = 0; for (const p of near) { const r = Math.hypot(x - p.x, z - p.z); if (r < w) hits++; if (r < p.r1 + w) d = Math.min(d, (Math.max(0, r - w) + r) / 2 * cb / Math.cbrt(p.E) / (hit.relief ? (one || each.get(p))?.(x, z)[0] ?? 1 : 1)); } return [d, a, hits]; };
    // 三種程度各自的總面積。格子分不出來的小範圍,把每塊的圓加起來並扣掉重疊
    const size = lv => { const part = ps[0].r1 * lv / hit.r1; let c = 0; for (const d of D) if (d < lv) c++; c *= cell * cell; if (part > 3 * cell) return c; const all = ps.reduce((s, p) => s + Math.PI * (p.r1 * lv / hit.r1) ** 2, 0), room = Math.PI * Math.max(most, ps[0].r1) ** 2; return Math.max(c, room * (1 - Math.exp(-all / room))); };
    // 夠集中時,地面的反應以全部能量計算,否則只看最重的一塊
    Object.assign(hit, { shake: most < hit.r1 ? hit.tnt : hit.tnt1, field, at, home, span, eq: [hit.r20, hit.r5, hit.r1].map(l => Math.sqrt(size(l) / Math.PI)) });
  }
  return { RE, TNT, SHAPES, GROUND, METALS, body, fall, impact, strew, sidespeed, rimAt, lobe, density, sound, overpressure };
})();
if (typeof module !== 'undefined') module.exports = Physics;
