// 介面、狀態與投放流程
(async () => {
  const $ = id => document.getElementById(id), P = Physics, { clamp, mix } = Scenes, ease = k => k * k * (3 - 2 * k), { t: tr } = I18n;
  const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const CITIES = [['台北', 25.034, 121.565], ['高雄', 22.627, 120.301], ['東京', 35.677, 139.65], ['香港', 22.302, 114.177], ['新加坡', 1.29, 103.852], ['雪梨', -33.869, 151.209], ['倫敦', 51.507, -.128], ['巴黎', 48.857, 2.352], ['開羅', 30.044, 31.236], ['紐約', 40.713, -74.006], ['舊金山', 37.775, -122.419], ['里約熱內盧', -22.907, -43.173], ['撒哈拉沙漠', 23.4, 12], ['內華達沙漠', 38.2, -116.5], ['南極點', -90, 0], ['太平洋中央', 5, -160]];
  const PRE = [['索爾計畫長棒', { v0: 0, ang: 90, h: 1000, m: 9, mat: 'w', shape: 'cone', ld: 20, tum: false }], ['太空邊緣小棒', { v0: 0, ang: 90, h: 100, m: .1, mat: 'w', shape: 'cone', ld: 15, tum: false }], ['翻滾的平頭棒', { v0: 0, ang: 90, h: 1000, m: 9, mat: 'w', shape: 'flat', ld: 12, tum: true }], ['十萬噸巨棒', { v0: 0, ang: 90, h: 36000, m: 100000, mat: 'w', shape: 'round', ld: 20, tum: false }], ['車里雅賓斯克隕石', { v0: 19, ang: 20, h: 1000, m: 12000, mat: 'stone', shape: 'sphere' }], ['錫霍特-阿林鐵隕石', { v0: 14, ang: 41, h: 1000, m: 90, mat: 'iron', shape: 'sphere' }]];
  const COL = { rim: '#15171a', r20: '#8a1a0b', r5: '#d9301a', r1: '#e58a4e' };
  const DIRS = [[0, '往北'], [45, '往東北'], [90, '往東'], [135, '往東南'], [180, '往南'], [225, '往西南'], [270, '往西'], [315, '往西北']];
  // 初速對照(公里/秒)。隕石的數值:約 11 為下限、典型小行星碎片約 17、車里雅賓斯克約 19、獅子座流星雨約 71
  const SPEEDS = [[0, '靜止釋放'], [11.2, '最慢的隕石'], [17, '典型的隕石'], [19, '車里雅賓斯克隕石'], [71, '獅子座流星雨']];
  let s = { v0: 0, h: 1000, m: 9, mat: 'w', shape: 'cone', ld: 20, tum: false, ang: 90, dir: 90, soil: 'soft', lat: 25.034, lon: 121.565, view: 'globe', done: false };
  const ok = o => o && ['h', 'm', 'ld', 'lat', 'lon'].every(k => Number.isFinite(o[k])) && P.SHAPES[o.shape] && P.GROUND[o.soil] && (o.ang === undefined || o.ang >= 20 && o.ang <= 90) && (o.v0 === undefined || o.v0 >= 0 && o.v0 <= 72) && (o.dir === undefined || DIRS.some(d => d[0] === o.dir)) && (o.mat === undefined || Object.hasOwn(P.METALS, o.mat));
  try { const o = JSON.parse(localStorage.getItem('rod1')); if (ok(o)) s = { ...s, ...o, view: 'globe', done: false }; } catch {}
  await new Promise(r => { const f = d => { if (ok(d)) s = { ...s, ...d }; r(); }; window.claude?.hot?.ready ? window.claude.hot.ready(f) : f(window.claude?.hot?.data); setTimeout(r, 1500); });
  window.claude?.hot?.snapshot(() => s);

  // ---------- 數字格式 ----------
  const sig = (x, n = 2) => { const a = Math.abs(x); if (!a) return '0'; const v = a >= 10 ** n ? Math.round(a / 10 ** (Math.floor(Math.log10(a)) - n + 1)) * 10 ** (Math.floor(Math.log10(a)) - n + 1) : +a.toPrecision(n); return v.toLocaleString('zh-TW', { maximumFractionDigits: 4 }); };
  const len = m => m >= 1000 ? sig(m / 1000) + tr(' 公里') : m >= 1 ? sig(m) + tr(' 公尺') : sig(m * 100) + tr(' 公分');
  const area = a => a >= 1e6 ? sig(a / 1e6) + ' km²' : a >= 1e4 ? sig(a / 1e4) + tr(' 公頃') : sig(a) + ' m²';
  const tnt = t => t >= 1e6 ? sig(t / 1e6) + tr(' 百萬噸') : t >= 1e4 ? (I18n.lang === 'en' ? sig(t / 1e3) + ' kt' : sig(t / 1e4) + ' 萬噸') : t >= 1 ? sig(t) + tr(' 噸') : sig(t * 1000) + tr(' 公斤');
  const time = t => t >= 5400 ? sig(t / 3600) + tr(' 小時') : t >= 100 ? tr('{0} 分 {1} 秒', Math.floor(t / 60), Math.floor(t % 60)) : t.toFixed(0) + tr(' 秒');
  const kg = m => m >= 1000 ? sig(m / 1000) + ' ' + tr('公噸') : m >= 1 ? sig(m) + ' kg' : sig(m * 1000) + ' g', speed = v => v >= 1000 ? spd(v) : sig(v) + ' m/s';
  const psi = p => p >= 6.9e6 ? tr('超過 {0} psi', '1,000') : p < 69 ? tr('不到 0.01 psi') : sig(p / 6895) + ' psi';
  const spd = v => (v / 1000).toFixed(2) + ' km/s';

  // ---------- 載入 ----------
  const sizes = { 'earth.jpg': 1461877, 'relief.jpg': 27252, 'lights.jpg': 182898, 'clouds.jpg': 301094, 'world.json': 1253000, 'sfx.mp3': 416176 }, got = {}, total = Object.values(sizes).reduce((a, b) => a + b);
  async function load(name) {
    // build.py 合成的單一檔案把資料放在頁面裡;分開的檔案則用 fetch
    const el = document.getElementById('data:' + name);
    if (el) { const t = el.textContent; el.remove(); $('loadP').value = 100; return name.endsWith('.json') ? new Blob([t]) : new Blob([Uint8Array.from(atob(t), c => c.charCodeAt(0))]); }
    const r = await fetch(name); if (!r.ok) throw Error(name);
    const rd = r.body.getReader(), parts = []; got[name] = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got[name] += value.length; $('loadP').value = Object.values(got).reduce((a, b) => a + b) / total * 100; }
    return new Blob(parts);
  }
  load('sfx.mp3').then(Sound.load).catch(e => console.warn('音效錄音載入失敗,只用合成音效', e));
  const texture = async b => { const img = new Image(); img.src = URL.createObjectURL(b); await img.decode(); const t = new THREE.Texture(img); t.needsUpdate = true; return t; };
  let ren, post, globe, chase, site, world;
  try {
    ren = new THREE.WebGLRenderer({ canvas: $('cv'), antialias: true, alpha: true }); ren.setClearColor(0, 1);
    ren.outputEncoding = THREE.sRGBEncoding; ren.shadowMap.enabled = true; ren.shadowMap.type = THREE.PCFSoftShadowMap; ren.shadowMap.autoUpdate = false; ren.setPixelRatio(Math.min(2, devicePixelRatio));
    const [e, r, l, c, w] = await Promise.all(['earth.jpg', 'relief.jpg', 'lights.jpg', 'clouds.jpg', 'world.json'].map(load));
    world = JSON.parse(await w.text());
    const tex = await texture(e); tex.encoding = THREE.sRGBEncoding; tex.anisotropy = Math.min(8, ren.capabilities.getMaxAnisotropy());
    // 灰階圖只存一個色版,少佔顯示記憶體
    const gray = async b => { const t = await texture(b); if (ren.capabilities.isWebGL2) t.format = THREE.RedFormat; t.anisotropy = tex.anisotropy; return t; };
    globe = Scenes.Globe(tex, await texture(r), await gray(l), await gray(c), world); chase = Scenes.Chase(); site = Scenes.Site(); post = Post(ren);
  } catch (err) { console.error(err); $('loadP').hidden = true; $('loadT').textContent = tr(ren ? '地球影像載入失敗,請重新整理頁面。' : '這個瀏覽器無法使用 WebGL,看不到 3D 畫面。'); return; }

  // ---------- 落點查詢 ----------
  const inRing = (r, x, y) => { let c = false; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if ((r[i + 1] > y) !== (r[j + 1] > y) && x < (r[j] - r[i]) * (y - r[i + 1]) / (r[j + 1] - r[i + 1]) + r[i]) c = !c; return c; };
  const country = (lat, lon) => lat < -89 ? '南極洲' : world.find(c => c.p.some(p => inRing(p[0], lon, lat) && !p.slice(1).some(h => inRing(h, lon, lat))))?.n;

  // ---------- 計算與顯示 ----------
  let fall, hit, water, rings, anim = null, real = 'wait', known = null, job = 0, wait = 0;
  const svg = (id, f) => { const e = $(id), w = e.clientWidth, h = e.clientHeight; if (w) e.innerHTML = f(w, h); };
  // 依金屬顏色調明暗,mix 是混入白色的比例
  const tint = (k, mix = 0) => { const c = P.METALS[s.mat].color; return `rgb(${[c >> 16, c >> 8 & 255, c & 255].map(v => Math.round((v + (255 - v) * mix) * k)).join()})`; };
  function drawRod() {
    const { D, L } = fall.body;
    svg('rod', (w, h) => {
      const man = 1.7, tall = Math.max(D, man), k = Math.min((w - 90) / (L + 1), (h - 40) / tall), y = h - 28, x = 14, l = L * k, r = Math.max(1.5, D * k / 2), my = man * k;
      const n = Math.min(l * .4, r * 5), cy = y - r;
      const d = s.shape === 'sphere' ? `M${x} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0` : s.shape === 'cone' ? `M${x} ${cy}L${x + n} ${cy - r}H${x + l}V${cy + r}H${x + n}Z` : s.shape === 'round' ? `M${x + r} ${cy - r}H${x + l}V${cy + r}H${x + r}A${r} ${r} 0 0 1 ${x + r} ${cy - r}Z` : `M${x} ${cy - r}H${x + l}V${cy + r}H${x}Z`;
      const px = x + (s.shape === 'sphere' ? 2 * r : l) + Math.max(16, my * .4), u = my / 17;
      return `<defs><linearGradient id="gm" x2="0" y2="1"><stop stop-color="${tint(1, .75)}"/><stop offset=".45" stop-color="${tint(.92)}"/><stop offset="1" stop-color="${tint(.4)}"/></linearGradient></defs><path d="M0 ${y}H${w}" stroke="#7f8584"/><path d="${d}" fill="url(#gm)"/>
      <g fill="#d9301a"><circle cx="${px}" cy="${y - 15.2 * u}" r="${1.8 * u}"/><path d="M${px - 2.4 * u} ${y - 13 * u}h${4.8 * u}v${6 * u}h${-1 * u}v${7 * u}h${-2.8 * u}v${-7 * u}h${-1 * u}z"/></g>
      <text x="14" y="${h - 9}">${s.shape === 'sphere' ? tr('直徑 {0}', len(D)) : tr('長 {0},直徑 {1}', len(L), len(D))}</text><text x="${w - 12}" y="${h - 9}" text-anchor="end" style="fill:#a32110">${tr('人 1.7 公尺')}</text>`;
    });
  }
  function drawChart() {
    svg('chart', (w, h) => {
      const l = 40, r = w - 14, t = 24, b = h - 40, H = s.h, vm = Math.max(fall.vmax / 1000 * 1.08, .5);
      const x = a => l + (r - l) * (1 - Math.log10(1 + a / 1000) / Math.log10(1 + H)), y = v => b - (b - t) * v / 1000 / vm;
      const step = [.1, .2, .5, 1, 2, 5, 10, 20].find(q => vm / q <= 4.5); let g = '';
      for (let v = 0; v <= vm; v += step) g += `<path d="M${l} ${y(v * 1000)}H${r}" stroke="#aeb2b1"/><text x="${l - 6}" y="${y(v * 1000) + 4}" text-anchor="end">${+v.toFixed(1)}</text>`;
      for (const k of [0, 10, 100, 1000, 10000]) if (k < H * .7) g += `<text x="${x(k * 1000)}" y="${b + 17}" text-anchor="${k ? 'middle' : 'end'}">${k ? k.toLocaleString() : tr('地面')}</text>`;
      const a = x(Math.min(1e5, H * 1000));
      return `<rect x="${a}" y="${t}" width="${r - a}" height="${b - t}" fill="#b4c6d3"/><text x="${r - 5}" y="${b - 8}" text-anchor="end">${tr('大氣層')}</text>${g}<path d="M${fall.path.map(p => x(p.h).toFixed(1) + ' ' + y(p.v).toFixed(1)).join('L')}" fill="none" stroke="#d9301a" stroke-width="2.5"/>${fall.broke ? `<circle cx="${x(fall.broke.h)}" cy="${y(fall.broke.v)}" r="4.5" fill="#15171a"/><text x="${x(fall.broke.h) + (x(fall.broke.h) > (l + r) / 2 ? -9 : 9)}" y="${Math.min(b - 6, y(fall.broke.v) + 18)}" text-anchor="${x(fall.broke.h) > (l + r) / 2 ? 'end' : 'start'}">${tr('斷裂')}</text>` : ''}<text x="4" y="15">km/s</text><text x="${(l + r) / 2}" y="${h - 7}" text-anchor="middle">${tr('高度(公里,對數刻度)')}</text>`;
    });
  }
  function drawCut() {
    svg('cut', (w, h) => {
      const cut = hit.skew ? hit.dir : hit.axis || hit.dir, R = hit.rim * P.rimAt(hit, ...cut), D = hit.depth, slant = hit.skew ? 1 / Math.tan(Math.max(.3, fall.ang)) : 0, pen = Math.max(hit.pen, D), tip = hit.bed ? Math.atan(-(hit.bed.sx * cut[0] + hit.bed.sz * cut[1])) : 0, g = 72 + Math.abs(tip) * 26, k = Math.min((w * .56) / (2 * R), (h - g - 34) / pen, 40 / (D * .22)), c = w * .5, rx = R * k, dp = D * k, lip = D * .22 * k;
      const nice = [1, 2, 5, 10, 20, 50, 100, 200, 500].filter(q => q * k < w * .3).pop() || .5, bk = 30 * k, house = bk < 58 && bk > 3;
      // tip:沿剖面方向的坡度,地面跟著傾斜;坑底在畫面上的位置為 (bx, by)
      const deg = tip * 180 / Math.PI, bx = c - dp * Math.sin(tip), by = g + dp * Math.cos(tip);
      return `<g transform="rotate(${deg.toFixed(1)} ${c} ${g})"><path d="M${-w} ${g}H${c - rx * 1.7}Q${c - rx * 1.1} ${g} ${c - rx} ${g - lip}Q${c} ${g + 2 * dp + lip} ${c + rx} ${g - lip}Q${c + rx * 1.1} ${g} ${c + rx * 1.7} ${g}H${2 * w}V${3 * h}H${-w}Z" fill="${water ? '#3d7d96' : '#85705c'}"/></g>
      ${house && !tip ? `<rect x="10" y="${g - bk}" width="${bk * .5}" height="${bk}" fill="#f5f3ee" stroke="#555"/><text x="10" y="${g - bk - 6}">${tr('10 層樓')}</text>` : ''}
      <path d="M${bx} ${by}l${(pen - D) * k * slant} ${(pen - D) * k}" stroke="#15171a" stroke-width="3"/>${slant ? `<path d="M${bx - 46 * slant / Math.hypot(1, slant)} ${by - 46 / Math.hypot(1, slant)}L${bx} ${by}" stroke="#d9301a" stroke-width="2" stroke-dasharray="5 4"/>` : ''}<text x="${Math.min(w - 110, bx + 8 + (pen - D) * k * slant)}" y="${Math.min(h - 8, g + pen * k + 4)}" style="fill:#fff">${tr('穿入 {0}', len(hit.pen))}</text>
      <text x="${c}" y="16" text-anchor="middle">${tr(hit.asp > 1.02 ? '坑長 {0},深 {1}' : '坑寬 {0},深 {1}', len(2 * hit.rim * Math.sqrt(hit.asp)), len(D))}</text>${hit.bed?.raw > .07 ? `<text x="${w - 12}" y="36" text-anchor="end">${tr('坡度 {0} 度', Math.round(Math.atan(hit.bed.raw) * 180 / Math.PI))}</text>` : ''}
      <path d="M12 ${h - 24}v5h${nice * k}v-5" fill="none" stroke="#fff" stroke-width="2"/><text x="12" y="${h - 6}" style="fill:#fff">${len(nice)}</text>`;
    });
  }
  // 碎片落點圖:上方為北,圓點大小依重量,底色為三種災害範圍
  function drawFrag() {
    if (!hit?.pieces) return; const ps = hit.pieces, F = hit.field;
    svg('frag', (w, h) => {
      // 涵蓋九成以上的碎片與災害範圍;飛得特別遠的用箭頭註明
      let x0 = 0, x1 = 0, z0 = 0, z1 = 0; const grow = (x, z, r) => { x0 = Math.min(x0, x - r); x1 = Math.max(x1, x + r); z0 = Math.min(z0, z - r); z1 = Math.max(z1, z + r); };
      const lim = ps.map(p => p.far).sort((a, b) => a - b)[Math.floor((ps.length - 1) * .95)]; for (const p of ps) if (p.far <= lim) grow(p.x, p.z, p.r1); { const c = F.cell; for (let j = 0; j < F.N; j += 2) for (let i = 0; i < F.N; i += 2) if (F.D[j * F.N + i] < hit.r1) grow((i + .5) * c - F.H, (j + .5) * c - F.H, c); }
      const k = Math.min((w - 36) / (x1 - x0 || 1), (h - 62) / (z1 - z0 || 1)), X = x => w / 2 + (x - (x0 + x1) / 2) * k, Y = z => (h - 22) / 2 + (z - (z0 + z1) / 2) * k; let g = '';
      // 災害範圍畫成一格一格的底色
      const px = 4; for (const [lv, c] of [[hit.r1, '#e58a4e66'], [hit.r5, '#d9301a88'], [hit.r20, '#8a1a0b']]) { let d = ''; for (let y = 0; y < h - 24; y += px) { let from = -1; for (let x = 0; x <= w; x += px) { const on = x < w && hit.at((x + px / 2 - w / 2) / k + (x0 + x1) / 2, (y + px / 2 - (h - 22) / 2) / k + (z0 + z1) / 2)[0] < lv; if (on && from < 0) from = x; if (!on && from >= 0) { d += `M${from} ${y}h${x - from}v${px}H${from}z`; from = -1; } } } if (d) g += `<path d="${d}" fill="${c}"/>`; }
      for (const p of ps.slice(0, 1500).reverse()) if (X(p.x) > 0 && X(p.x) < w && Y(p.z) > 0 && Y(p.z) < h - 24) g += `<circle cx="${X(p.x).toFixed(1)}" cy="${Y(p.z).toFixed(1)}" r="${(1 + 3.6 * Math.cbrt(p.m / ps[0].m)).toFixed(1)}" fill="${p === ps[0] ? '#fff' : '#15171a'}" stroke="${p === ps[0] ? '#15171a' : '#fff'}" stroke-width="${p === ps[0] ? 2 : .6}"/>`;
      const nice = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000].filter(q => q * k < w * .35).pop() || .5;
      g += `<path d="M12 ${h - 22}v5h${nice * k}v-5" fill="none" stroke="#15171a" stroke-width="2"/><text x="${18 + nice * k}" y="${h - 13}">${len(nice)}</text><text x="${w - 12}" y="${h - 8}" text-anchor="end">${tr('上方為北')}</text>`;
      if (hit.skew) { const [a, b] = hit.dir, x = w - 34, y = 34; g += `<path d="M${x - a * 18} ${y - b * 18}L${x + a * 18} ${y + b * 18}M${x + a * 18 - (a * .8 + b * .6) * 9} ${y + b * 18 - (b * .8 - a * .6) * 9}L${x + a * 18} ${y + b * 18}L${x + a * 18 - (a * .8 - b * .6) * 9} ${y + b * 18 - (b * .8 + a * .6) * 9}" stroke="#15171a" stroke-width="2.5" fill="none"/>`; }
      return g;
    });
    const wide = [Math.max(...ps.map(p => p.al)) - Math.min(...ps.map(p => p.al)), Math.max(...ps.map(p => p.cr)) - Math.min(...ps.map(p => p.cr))].sort((a, b) => b - a), harm = ps.filter(p => p.r1 > 5).length, sp = I18n.lang === 'en' ? ' ' : '';
    $('fragNote').textContent = [hit.air?.r1 > 0 ? tr('底色包含空中爆炸造成的範圍。') : '', tr('共 {0} 塊,散在長 {1}、寬 {2}的範圍,白點是最重的一塊。', ps.length.toLocaleString(), len(wide[0]), len(wide[1])), !harm ? tr('每塊的震波都很小,主要是直接砸中的危險。') : harm < ps.length ? tr('其中 {0} 塊的震波能震破 5 公尺外的玻璃,其餘主要是直接砸中的危險。', harm.toLocaleString()) : ''].filter(Boolean).join(sp);
    const show = ps.slice(0, 6), rest = ps.slice(6); $('pieces').innerHTML = `<tr><th>${tr('重量')}</th><th>${tr('落地速度')}</th><th>${tr(water ? '空腔寬' : '坑寬')}</th><th>${tr('玻璃破裂')}</th></tr>` + show.map(p => `<tr><td>${kg(p.m)}</td><td>${speed(p.v)}</td><td>${len(2 * p.rim)}</td><td>${len(p.r1)}</td></tr>`).join('') + (rest.length ? `<tr><td colspan="4" style="text-align:left">${tr('其餘 {0} 塊合計 {1}', rest.length.toLocaleString(), kg(rest.reduce((a, p) => a + p.m, 0)))}</td></tr>` : '');
  }
  const LS = { m: [.1, 1e5], h: [100, 40000] };
  const toS = (k, v) => 1000 * Math.log(v / LS[k][0]) / Math.log(LS[k][1] / LS[k][0]), fromS = (k, x) => { const v = LS[k][0] * (LS[k][1] / LS[k][0]) ** (x / 1000), p = 10 ** (Math.floor(Math.log10(v)) - 1); return +(Math.round(v / p) * p).toPrecision(3); };
  const POS = '可以貼上 Google 地圖的座標或 Plus Code,例如 24°47\'15.4"N 120°59\'51.3"E';
  let guessed = false; // 短的 Plus Code 靠目前落點推算,提示要留到落點再移動為止
  const posBad = (bad, guess) => { guessed = !!guess; $('pos').setAttribute('aria-invalid', bad); $('posNote').classList.toggle('bad', bad); $('posNote').textContent = tr(guess ? '這是短的 Plus Code,已取最靠近原本落點的位置。地點不對時,請先把落點移到那附近,再貼一次' : bad ? '看不懂這個座標。請先寫緯度再寫經度,例如 24.78761, 120.99758,或貼上 Plus Code' : POS); };
  function sync() {
    for (const k of ['m', 'h']) { if (document.activeElement !== $(k + 'N')) $(k + 'N').value = s[k]; $(k + 'R').value = toS(k, s[k]); }
    if (document.activeElement !== $('ldN')) $('ldN').value = s.ld; $('ldR').value = s.ld; $('tum').checked = s.tum; if (document.activeElement !== $('angN')) $('angN').value = s.ang; $('angR').value = s.ang; $('dir').value = s.dir; $('dirBox').hidden = s.ang >= 90;
    if (document.activeElement !== $('v0N')) $('v0N').value = s.v0; $('v0R').value = s.v0; $('v0S').value = SPEEDS.some(q => q[0] === s.v0) ? s.v0 : '';
    { const air = fall.path.find(p => p.h <= 1e5) || fall.path[0], low = s.v0 * 1000 < fall.side - 1; $('v0Note').textContent = [low ? tr('這個入射角至少要有 {0} 的橫向速度,所以用它當初速。', spd(fall.side)) : s.v0 ? '' : tr('0 是靜止釋放,只靠重力加速。'), s.h > 100 ? tr('到 100 公里高時約 {0}。', spd(air.v)) : '', air.v >= 11200 ? tr('已經是隕石的速度。') : ''].filter(Boolean).join(I18n.lang === 'en' ? ' ' : ''); }
    $('angNote').textContent = s.ang >= 90 ? tr('90 度是垂直落下。調小之後,棒子會帶著橫向速度,斜著切入大氣。') : tr('投放時帶著 {0} 的橫向速度,從 {1}外斜著飛來。', spd(fall.side), len(fall.range)) + (Math.abs(hit.deg - s.ang) > 2 ? tr('空氣阻力把它拉彎,落地時約 {0} 度。', Math.round(hit.deg)) : ''); $('soil').value = s.soil; $('mat').value = s.mat;
    if (document.activeElement !== $('pos')) { const v = Coord.format(s.lat, s.lon), same = $('pos').value === v; $('pos').value = v; posBad(false, same && guessed); }
    document.querySelectorAll('#shapes button').forEach(b => b.setAttribute('aria-pressed', b.dataset.k === s.shape));
    $('ldBox').hidden = $('tumBox').hidden = s.shape === 'sphere';
    const i = CITIES.findIndex(c => Math.hypot(c[1] - s.lat, c[2] - s.lon) < .01); $('city').value = i;
    document.querySelectorAll('#presets button').forEach((b, i) => b.setAttribute('aria-pressed', Object.entries(PRE[i][1]).every(([k, v]) => s[k] === v)));
  }
  const coord = () => { $('coord').textContent = `${Math.abs(s.lat).toFixed(2)}°${s.lat < 0 ? 'S' : 'N'} ${Math.abs(s.lon).toFixed(2)}°${s.lon < 0 ? 'W' : 'E'}`; };
  function calc() {
    if (real && real !== 'wait' ? Math.hypot(...real.toXZ(s.lat, s.lon)) > 3 * real.X : real === null && !(known && known.lat === s.lat && known.lon === s.lon)) real = 'wait';
    const off = real && real !== 'wait' ? real.toXZ(s.lat, s.lon) : null, near = off && Math.max(Math.abs(off[0]), Math.abs(off[1])) < real.inner;
    const land = country(s.lat, s.lon), ci = CITIES.find(c => Math.hypot(c[1] - s.lat, c[2] - s.lon) < .01); water = known && known.lat === s.lat && known.lon === s.lon ? known.water : near ? real.mask(...off, 0) > 200 : !land && !(ci && ci[0] !== '太平洋中央');
    const eta = P.SHAPES[s.shape].eta;
    const drop = metal => { const f = P.fall({ h: s.h * 1000, m: s.m * 1000, shape: s.shape, ld: s.ld, tumble: s.tum, metal, angle: s.ang, v0: s.v0 * 1000 }); return [f, P.impact(f, water ? 'water' : s.soil, eta)]; };
    [fall, hit] = drop(s.mat); hit.right = s.dir <= 180; hit.dir = [Math.sin(s.dir * Math.PI / 180), -Math.cos(s.dir * Math.PI / 180)]; hit.hard = s.soil === 'hard'; P.strew(hit); const flat = hit.eq || [hit.r20, hit.r5, hit.r1];
    // 讀到地形後,再算一次山坡與谷地的影響
    if (off && real.hill && Math.max(Math.abs(off[0]), Math.abs(off[1])) < real.outer * .5) { const H = (x, z) => real.hill.H(x + off[0], z + off[1]); P.perch(hit, H); P.strew(hit, H); } const eq = hit.eq || flat;
    const mt = P.METALS[s.mat], left = hit.m / (s.m * 1000), note = [tr('密度 {0} g/cm³,約 {1}°C 開始熔化。', sig(mt.rho / 1000, 3), sig(mt.Tm - 273, 3))];
    if (left < .5) note.push(tr(mt.rock ? '在空中大多化為粉塵與蒸氣,落地只剩 {0}% 的重量。' : '在空中熔掉大半,落地只剩 {0}% 的重量。', sig(left * 100)));
    if (s.mat !== 'w') { const [f, i] = drop('w'); if (f.pieces) { i.dir = hit.dir; P.strew(i); } note.push(tr('落地速度 {0},玻璃破裂半徑 {1}。同重量的鎢合金棒是 {2} 和 {3}。', spd(hit.v), len(flat[2]), spd(i.v), len(i.eq ? i.eq[2] : i.r1))); }
    if (fall.broke) note.push(tr('在 {0}高空撐不住而斷裂,碎成約 {1} 塊落地。', len(fall.broke.h), sig(fall.n))); else if (s.shape !== 'sphere' && fall.stress > .6) note.push(tr('受力最大時已達強度的 {0}%,差一點就斷。', Math.round(fall.stress * 100)));
    $('matNote').textContent = note.join(I18n.lang === 'en' ? ' ' : '');
    rings = [[hit.rim, COL.rim, water ? '水面空腔邊緣' : '撞擊坑邊緣'], [eq[0], COL.r20, water ? '船體嚴重受損' : '鋼筋混凝土建築嚴重損毀'], [eq[1], COL.r5, water ? '上層結構損毀' : '一般住宅倒塌'], [eq[2], COL.r1, '玻璃破裂、輕微受損']];
    $('place').textContent = tr(ci ? ci[0] : land || (water ? '海洋' : '陸地'));
    coord();
    const z = Math.round(clamp(Math.log2(4e7 * Math.cos(s.lat * Math.PI / 180) / (hit.r1 * 5 + 1)) + 1, 3, 18)); $('osm').href = `https://www.openstreetmap.org/?mlat=${s.lat.toFixed(5)}&mlon=${s.lon.toFixed(5)}#map=${z}/${s.lat.toFixed(5)}/${s.lon.toFixed(5)}`;
    $('soil').disabled = water; $('soilNote').hidden = !water; $('etaT').textContent = Math.round(eta * 100) + '%';
    $('oV').textContent = spd(hit.v); $('oVs').textContent = tr(hit.pieces ? '最大碎塊的落地速度,約 {0} 馬赫' : '落地速度,約 {0} 馬赫', sig(hit.v / 340));
    $('oE').textContent = tnt(hit.tnt); const hi = hit.tnt / 15000; $('oEs').textContent = hi >= 1 ? tr('TNT 當量,廣島原子彈的 {0} 倍', sig(hi)) : hi > 1e-5 ? tr('TNT 當量,廣島原子彈的 1/{0}', sig(1 / hi)) : tr('TNT 當量,遠小於一般炸彈'); if (hit.air && hit.air.E > hit.E) $('oEs').textContent = tr('TNT 當量(只算落地),另在空中放掉 {0}', tnt(hit.air.E / P.TNT));
    $('oC').textContent = len(2 * hit.rim); $('oCs').textContent = tr(fall.n > 1 ? water ? '最大碎塊的水面空腔直徑' : '最大碎塊的撞擊坑直徑' : water ? '水面空腔直徑(隨即回填)' : hit.asp > 1.02 ? '撞擊坑平均直徑' : '撞擊坑直徑'); $('oA').textContent = area(Math.PI * eq[2] ** 2);
    const mx = Math.max(...rings.map(r => r[0]));
    $('bars').innerHTML = rings.map(([r, c, t], i) => `<div><span style="--c:${i ? c : '#8f979b'}">${tr(t)}</span><i style="width:${Math.max(.6, r / mx * 100)}%;background:${i ? c : '#8f979b'}"></i><b>${len(r)}</b></div>`).join('');
    const rows = [['落下總時間', time(fall.t)], ['最高速度', spd(fall.vmax)], ['大氣奪走的動能', Math.max(0, (1 - hit.E / (.5 * s.m * 1000 * (2 * 9.80665 * s.h * 1000 / (1 + s.h * 1000 / P.RE) + fall.start ** 2))) * 100).toFixed(1) + '%'], [P.METALS[s.mat].rock ? '熔蝕與化為粉塵的重量' : '熔蝕掉的重量', (100 * (1 - hit.m / (s.m * 1000))).toFixed(2) + '%'], ...(fall.broke ? [['斷裂高度', len(fall.broke.h)], ['落地的碎塊數(估計)', sig(fall.n)], ['最大與最小碎塊', tr('{0}、{1}', kg(hit.pieces[0].m), kg(hit.pieces[hit.n - 1].m))], ['最慢的碎塊落地速度', speed(hit.pieces[hit.n - 1].v)], ['最後一塊晚多久落地', time(Math.max(...hit.pieces.map(p => p.late)))]] : [['最大受力佔強度的比例', fall.stress < .01 ? tr('不到 1%') : Math.round(fall.stress * 100) + '%']]), ...(hit.air && hit.air.E > .01 * P.TNT ? [['解體時在空中放掉的能量', tnt(hit.air.E / P.TNT) + ' TNT'], ['空中爆炸的高度(平均)', len(hit.air.h)], ['空中爆炸在地面的最大過壓', psi(hit.air.top) + (hit.air.top > 1000 && hit.air.top < 6900 ? tr(',仍可能震破部分玻璃') : '')]] : []), ['鼻端最大熱通量', sig(fall.qmax / 1e6) + ' MW/m²'], ['落地動能', sig(hit.E / 1e9) + ' GJ'], ['穿入深度', len(hit.pen)], ['相當地震規模', hit.mag < 0 ? tr('小於 0') : hit.mag.toFixed(1)]];
    if (fall.side) { rows.splice(2, 0, ['落地角度', Math.round(hit.deg) + '°'], ['投放時的橫向速度', spd(fall.side)], ['投放點到落點的水平距離', len(fall.range)]); if (hit.asp > 1.02) rows.push(['撞擊坑長 × 寬(示意)', len(2 * hit.rim * Math.sqrt(hit.asp)) + ' × ' + len(2 * hit.rim / Math.sqrt(hit.asp))]); }
    if (off && Math.hypot(...off) < 1 && real.b.total) { const n = [0, 0, 0], unit = tr(real.b.merged ? ' 處' : ' 棟'); let struck = 0; real.b.dist.forEach((d, i) => { const h = real.b.homes[i], [r, , hits] = hit.home ? hit.home(h[0], h[1], h[4]) : [d]; if (hits) struck++; if (r < hit.r20) n[0]++; else if (r < hit.r5) n[1]++; else if (r < hit.r1) n[2]++; }); if (hit.pieces) rows.push(['被碎片直接砸中的建築', struck.toLocaleString() + unit]); rows.push(['嚴重損毀的建築', n[0].toLocaleString() + unit], ['倒塌的建築', n[1].toLocaleString() + unit], ['玻璃破裂的建築', n[2].toLocaleString() + unit]); }
    if (hit.bed?.tan && hit.bed.raw > .07) { const pc = (a, b) => { const v = Math.round((a / b - 1) * 100); return (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v) + '%'; }; rows.push(['落點的坡度', Math.round(Math.atan(hit.bed.raw) * 180 / Math.PI) + '°'], ['和坡面的夾角', Math.round(hit.phi) + '°'], ['坡度對撞擊坑的影響', tr('寬 {0},深 {1}', pc(hit.rim, hit.flat.rim), pc(hit.depth, hit.flat.depth))]); }
    if (hit.stagger < -.02) rows.push(['碎片先後落地讓玻璃破裂的範圍', tr('比同時落地小 {0}%', Math.round(-hit.stagger * 100))]);
    if (hit.relief) { const q = (eq[2] / flat[2]) ** 2 - 1; rows.push(['地形讓玻璃破裂的範圍', Math.abs(q) < .02 ? tr('面積和平地差不多,形狀改變') : tr(q < 0 ? '比平地小 {0}%' : '比平地大 {0}%', Math.round(Math.abs(q) * 100))]); }
    if (water) {
      const w = Nature.steam(hit.E) / 1000, l = off && Math.hypot(...off) < 1 && real.lake ? Nature.drain(real.lake, hit) : null; rows.push(['最多能煮乾的水', w >= 1 ? sig(w) + ' ' + tr('公噸') : sig(w * 1000) + ' kg']);
      if (l) rows.push(['湖面下降(估計)', l.dry ? tr('整座見底') : l.drop < .01 ? tr('不到 1 公分') : len(l.drop)]);
    }
    if (!water && !hit.hard && off && Math.hypot(...off) < 1) { const a = Nature.soaked(real, hit.field ? { ...hit, tnt: hit.shake } : hit); if (a > 100) rows.push(['可能液化的面積(估計)', area(a)]); }
    if (off && Math.hypot(...off) < 1) {
      const a = Nature.felled(real, hit, site.kindAt); if (a > 100) rows.push(['被震波吹倒的樹林(估計)', area(a)]);
      if (real.bridges) { const [n, h] = Works.cut(real.bridges, hit); if (n || h) rows.push(['斷落的橋梁與高架道路', tr('{0} 座,另有 {1} 座受損', n, h)]); }
      const D = real.dam, b = Works.breach(D, hit); if (b) {
        const r = b.r; if (r < 3 * hit.r1 || b.broke) rows.push([D.sure ? '附近的水壩' : '附近的水壩(依地形推測)', r < 60 ? tr('就在落點') : tr('在{0} {1}', tr(['東方', '東南方', '南方', '西南方', '西方', '西北方', '北方', '東北方'][Math.round(Math.atan2(b.z, b.x) / Math.PI * 4 + 8) % 8]), len(r))], ['水壩', b.broke ? tr('潰堤') : b.deep ? tr('沒有潰堤:坑深 {0},挖穿要 {1}', len(b.deep), len(b.need)) : tr('沒有潰堤')]);
        if (b.broke) rows.push(['潰堤尖峰流量(估計)', tr('每秒 {0} 立方公尺', (+b.peak.toPrecision(2)).toLocaleString())]);
      }
    }
    if (!water) rows.push(['噴出物覆蓋(厚 1 公分)', len(hit.ejecta)]);
    $('more').innerHTML = list(rows); extra = {}; soaked = scorched = null; tide(off);
    drawRod(); drawChart(); drawCut(); $('fragBox').hidden = !hit.pieces; drawFrag(); sync(); daylight();
    globe.setRings(rings.slice(1).map(r => [r[0], r[1]]));
    build(); fetchMap(); forecast(); census();
    try { localStorage.setItem('rod1', JSON.stringify(s)); } catch {}
  }
  const list = rows => rows.map(([a, b]) => `<dt>${tr(a)}</dt><dd>${b}</dd>`).join('');
  // 晚一點才算好的數據,補在詳細數據後面;同一個名字的會換掉舊的
  let extra = {}; const append = (key, rows) => { extra[key]?.remove(); const e = extra[key] = document.createElement('div'); e.className = 'more'; e.innerHTML = list(rows); $('more').append(e); };
  // ---------- 傷亡 ----------
  // 人口要連線讀取,停下來一會兒才算;算好之前舊數字變淡
  let headJob = 0, headT = 0, crowd = null;
  const heads = n => n > 0 && n < 1 ? tr('不到 1 人') : n >= 1e4 && I18n.lang !== 'en' ? sig(n / 1e4) + ' 萬人' : sig(Math.round(n)) + tr(' 人');
  function census() {
    const id = ++headJob, shot = hit, { lat, lon } = s, R = People.reach(shot), old = crowd && crowd.lat === lat && crowd.lon === lon; clearTimeout(headT); counts = null; tally();
    const show = (a, b, dim) => { $('oD').textContent = a; $('oH').textContent = b; for (const k of ['oD', 'oH']) $(k).classList.toggle('old', dim); };
    if (old) for (const k of ['oD', 'oH']) $(k).classList.add('old'); else show('…', '…', true);
    headT = setTimeout(async () => {
      if (!old || crowd.R < R) { try { const at = await People.load(lat, lon, R * 1.2); if (id !== headJob) return; crowd = { lat, lon, R: R * 1.2, at }; } catch (e) { if (id !== headJob) return; console.warn('人口資料載入失敗', e); show('—', '—', true); append('toll', [['傷亡', tr('讀不到人口資料')]]); return; } }
      // 進入空氣的能量減半與加倍時,半徑約為 0.79 與 1.26 倍
      counts = [1, .5 ** (1 / 3), 2 ** (1 / 3)].map(k => People.toll(shot, crowd.at, k)); tally();
    }, old ? 150 : 600);
  }
  // 依現場光線的時刻,把夜晚與平日白天的人數按比例混合
  let counts = null;
  const hour = () => sunMode === 'auto' ? Sky.sun(s.lat, s.lon, Date.now()).time : { day: 12, dusk: 18, night: 0 }[sunMode];
  function tally() {
    const w = People.out(hour()), when = w > .8 ? '平日白天' : w < .15 ? '夜晚' : '平日早晚'; $('oDs').textContent = tr('預估死亡({0})', tr(when).toLowerCase()); $('oHs').textContent = tr('預估受傷({0})', tr(when).toLowerCase()); if (!counts) return;
    const [m, a, b] = counts.map(([n, d]) => n.map((v, i) => v + (d[i] - v) * w)), span = i => { const v = [m[i], a[i], b[i]], lo = heads(Math.min(...v)), hi = heads(Math.max(...v)), same = [' 萬人', tr(' 人')].find(u => u && lo.endsWith(u) && hi.endsWith(u)); return lo === hi ? lo : tr('{0} 到 {1}', same ? lo.slice(0, -same.length) : lo, hi); };
    $('oD').textContent = heads(m[0]); $('oH').textContent = heads(m[1]); for (const k of ['oD', 'oH']) $(k).classList.remove('old'); const [n, d] = counts[0], both = v => tr('{0}、{1}', heads(v[0]), heads(v[1]));
    append('toll', [['震波範圍內的人數(估計)', heads(m[2])], ['死亡的可能範圍', span(0)], ['受傷的可能範圍', span(1)], ['平日白天的死亡、受傷', both(d)], ['夜晚的死亡、受傷', both(n)]]);
  }
  // ---------- 湧浪 ----------
  let swell = null, swellKey = '', swellJob = 0, swellT = 0, floor = null;
  function tide(off) {
    const ready = water && real !== 'wait' && (!real || off && Math.hypot(...off) < 1) && Math.abs(s.lat) < 84, key = ready ? [s.lat, s.lon, hit.rim.toPrecision(5), real ? real.X : 0].join() : ''; $('swellBox').hidden = !water;
    if (key && key === swellKey && swell) return surge(); swellKey = key; swell = null; const id = ++swellJob; clearTimeout(swellT); site.surge([0, 1, 1]); $('swellNote').textContent = tr(water ? '正在計算湧浪' : ''); $('swell').hidden = true; if (!key) return;
    swellT = setTimeout(async () => {
      const m = real, lake = m?.lake && !m.lake.ocean ? m.lake : null, shot = hit; let src = Swell.source(shot, lake ? lake.depth : 4000), half = Swell.reach(src); if (lake) half = Math.min(half, m.outer);
      // 高度資料依範圍分級,範圍差不多時沿用
      const size = 1000 * 1.5 ** Math.ceil(Math.log(half / 1000) / Math.log(1.5)), at = [s.lat, s.lon, size].join(); let g = null;
      if (!lake) { if (floor?.at === at) g = floor.g; else { try { g = await RealMap.seabed(s.lat, s.lon, size); } catch (e) { console.warn('海深資料載入失敗', e); } if (id !== swellJob) return; floor = { at, g }; } if (!g) { $('swellNote').textContent = tr('讀不到這裡的海深資料,無法計算湧浪。'); return; } src = Swell.source(shot, Math.max(3, -g(0, 0) || 0)); half = Math.min(half, Math.max(Swell.reach(src), 200)); }
      // 地圖範圍內的海岸線以地圖為準
      const N = 512, wet = (x, z) => { const r = Math.max(Math.abs(x), Math.abs(z)); if (!m || r > m.outer * .98) return null; const k = r < m.inner * .98 ? 0 : 1, R = k ? m.outer : m.inner; return m.sea[k][(Math.floor((z / R + 1) * N / 2) * N + Math.floor((x / R + 1) * N / 2)) * 4] > 70; };
      const ground = (x, z) => { const w = wet(x, z), h = g ? g(x, z) : 0; if (lake) return w ? -lake.depth : Math.max(1, m.hill ? m.hill.H(x, z) : 1); return w === null ? h < 0 ? h : Math.max(.5, h) : w ? Math.min(-2, h) : Math.max(1, h || 0); };
      swell = Swell.spread(src, half, ground); swell.lake = !!lake; surge();
    }, 300);
  }
  // 把算好的湧浪放進面板和現場
  function surge() {
    const w = swell, near = w.shores.filter(q => real && q.r < real.inner * 1.1).reduce((a, q) => !a || q.run > a.run ? q : a, null); site.surge(near ? [near.run, near.r, w.s.q] : [0, 1, 1]);
    const rows = [['推出的浪高(離落點 {0}處)', len(2 * w.s.at(3 * w.s.R)), len(3 * w.s.R)]]; if (w.first) { rows.push(['浪最先到岸', tr('{0}後,在 {1}外', time(w.first.t), len(w.first.r))], ['岸邊最高溯上(估計)', tr('{0},{1}後到達', len(w.worst.run), time(w.worst.t))]); if (w.wide) rows.push(['溯上超過 50 公分的岸線長度', len(w.wide)]); } 
    append('swell', rows.map(([a, b, c]) => [tr(a, c), b])); $('swell').hidden = false;
    $('swellNote').textContent = w.first ? tr('越深的藍色浪越高,白線是同時到達的位置,岸邊的紅點代表水會沖上陸地。') + (I18n.lang === 'en' ? ' ' : '') + tr('投放後拉動災後時間,紅線是那時的波前。') : tr(w.lake ? '這道浪在湖裡傳 {0}就低於 5 公分,到不了岸邊。' : '這道浪傳 {0}外就低於 5 公分,到不了岸邊。', len(w.half)); drawSwell();
  }
  function drawSwell() { if (water && swell && !$('swell').hidden) Swell.draw($('swell'), swell, { min: s.done ? later : 0, len, time: t => t < 60 ? tr('{0} 秒', t) : t < 5400 ? tr('{0} 分鐘', t / 60) : tr('{0} 小時', t / 3600), north: tr('上方為北') }); }
  // ---------- 火災延燒 ----------
  let scorched = null;
  function fireRows() {
    const F = site.blaze; if (!F || scorched === F) return; scorched = F; const rows = [], homes = (site.map ? site.map.b : null); if (homes) rows.push(['六小時內延燒的建築(估計)', F.n.toLocaleString() + tr(homes.merged ? ' 處' : ' 棟')]); if (F.wood > 100 || F.dry?.wood > 100) rows.push(['六小時內燒掉的樹林(估計)', area(F.wood)]);
    const sum = q => q.n * 200 + q.wood; if (F.dry && sum(F.dry) > 200) { const cut = Math.round((1 - sum(F) / sum(F.dry)) * 100); if (cut > 1) rows.push(['潮溼讓延燒的範圍', tr('比晴天小 {0}%', cut)]); } append('fire', rows);
  }
  // 洪水算好後補上淹水的範圍;算是在投放之後才開始
  let soaked = null;
  function floodRows() {
    const F = site.burst; if (!F?.done || soaked === F) return; soaked = F; const n = real.b.homes.reduce((a, h) => a + !!F.at(h[0], h[1]), 0);
    append('flood', [['洪水淹過的面積(現場範圍內)', area(F.area)], ['淹水超過 30 公分的建築', n.toLocaleString() + tr(real.b.merged ? ' 處' : ' 棟')]]);
  }
  // ---------- 線上地圖 ----------
  function fetchMap() {
    const X = site.span(hit), { lat, lon } = s;
    if (real === null && known?.lat === lat && known.lon === lon) return;
    if (real && real !== 'wait' && real.lat === lat && real.lon === lon && X < real.X * 1.35 && X > real.X / 1.6) return;
    const id = ++job; clearTimeout(wait);
    wait = setTimeout(async () => {
      let m = null; try { m = await RealMap.load(lat, lon, X); } catch (e) { console.warn('線上地圖載入失敗', e); }
      if (id !== job) return;
      real = m; const old = water;
      // 粗略國界判斷海陸會有誤差,以地圖為準;動畫進行中不改數據
      known = { lat, lon, water: m && !anim && !m.river ? m.water : water };
      paint(); if (anim) build(); else { calc(); if (known.water !== old) sync(); view(s.view); }
    }, 350);
  }
  // ---------- 地面樣式:衛星影像或地圖 ----------
  // 先用地圖畫出現場,影像到齊後再換上
  let look = 'photo'; try { if (localStorage.getItem('rodGnd') === 'map') look = 'map'; } catch {}
  function paint() {
    const m = real; if (!m || m === 'wait') { $('gndNote').textContent = ''; return; } const show = p => { if (m === real) dress(m, p); };
    if (look === 'map') return show(null);
    if (!m.shot) $('gndNote').textContent = '';
    (m.shot ||= RealMap.photo(m, country(m.lat, m.lon)).catch(e => { console.warn('衛星影像載入失敗', e); return null; })).then(p => { if (look === 'photo') show(p); });
  }
  function dress(m, p) {
    if (site.map === m) site.skin((p || m).near, (p || m).far, !!p);
    $('shot').innerHTML = p ? tr('影像') + ' ' + p.credit.map(c => c.credit.map(([t, u]) => `<a href="${u}" target="_blank" rel="noopener">${tr(t)}</a>`).join(' by ') + (c.note ? ' ' + c.note : '')).join('、') + ' · ' : '';
    $('gndNote').textContent = look === 'photo' && !p ? tr('這裡讀不到衛星影像,先用地圖代替。') : '';
  }
  $('gnd').value = look; $('gnd').onchange = e => { look = e.target.value; try { localStorage.setItem('rodGnd', look); } catch {} paint(); };
  function build() {
    const off = real && real !== 'wait' ? real.toXZ(s.lat, s.lon) : [0, 0];
    // 還沒換上新落點的地圖就撞擊時,先不畫舊地圖
    site.build(hit, water, rings, (s.done || anim) && Math.hypot(...off) >= 1 ? 'wait' : real); site.slide(...off);
    $('labels').innerHTML = site.labels.map((l, i) => `<span style="background:${l.c};${i === 3 ? 'color:#15171a' : ''}">${tr(['坑緣', '損毀', water ? '受損' : '倒塌', '玻璃'][i])} ${len(rings[i][0])}</span>`).join('');
  }
  const touch = matchMedia('(pointer:coarse)').matches;
  function view(v) {
    s.view = v; $('vGlobe').setAttribute('aria-pressed', v === 'globe'); $('vSite').setAttribute('aria-pressed', v === 'site'); $('vSite').disabled = $('vGlobe').disabled = $('lang').disabled = !!anim; $('vAim').hidden = !(v === 'site' && s.done); $('vSite').textContent = tr(s.done ? '撞擊現場' : '落點地圖'); $('credit').hidden = !(v === 'site' && real && real !== 'wait');
    $('hint').textContent = v === 'site' ? site.info + (s.done && hit.pieces ? tr(',共 {0} 塊碎片落地', sig(fall.n)) : '') + (s.done && site.burst ? tr(',水壩潰堤,拉動時間可看洪水') : '') + tr(s.done ? hit.skew ? ',箭頭是飛來的方向,拖曳可環顧' : ',拖曳可環顧' : touch ? '。拖曳地圖移動落點,雙指可旋轉' : '。拖曳地圖移動落點,右鍵拖曳可旋轉') : tr(s.done ? '落點上的圓圈為真實比例,放大也很小。移動地球可換落點' : '移動地球,讓紅色標記對準落點');
  }
  const wrap = lon => ((lon + 180) % 360 + 360) % 360 - 180;
  const reaim = () => { s.done = false; later = 0; $('laterR').value = 0; $('go').textContent = tr('投放'); };
  function move(lat, lon, go) { s.lat = clamp(lat, -90, 90); s.lon = wrap(lon); known = null; dirty = false; reaim(); Sound.stop(1); globe.target(s.lat, s.lon, go); calc(); view('globe'); }
  // 拖曳時落點跟著畫面中央走;放開後 settle 才重算並載入地圖
  let dirty = false;
  function slide(lat, lon) {
    s.lat = lat; s.lon = wrap(lon); known = null; dirty = true; if (s.done) { Sound.stop(1); reaim(); view(s.view); }
    globe.target(s.lat, s.lon, false); coord(); if (s.view === 'site') { globe.cur.lat = s.lat; globe.cur.lon = s.lon; if (real && real !== 'wait') site.slide(...real.toXZ(s.lat, s.lon)); }
  }
  const settle = () => { if (dirty) { dirty = false; calc(); view(s.view); } };
  const pan = (x, z) => { if (Math.abs(s.lat) < 84) { const p = RealMap.frame(s.lat, s.lon).toLatLon(x, z); slide(clamp(p[0], -84.5, 84.5), p[1]); } };
  let raf = 0; const change = o => { if (anim) return; Sound.stop(1); Object.assign(s, o); cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { calc(); view(s.view); }); };

  // ---------- 投放 ----------
  const at = t => { const p = fall.path; let a = 0, b = p.length - 1; while (b - a > 1) { const c = a + b >> 1; p[c].t <= t ? a = c : b = c; } const A = p[a], B = p[b], k = clamp((t - A.t) / (B.t - A.t || 1)); return { t, h: A.h + (B.h - A.h) * k, v: A.v + (B.v - A.v) * k, q: A.q + (B.q - A.q) * k, a: A.a + (B.a - A.a) * k, g: A.g + (B.g - A.g) * k, M: A.M + (B.M - A.M) * k, blunt: (A.tip + (B.tip - A.tip) * k) / (fall.body.D / 2), n: A.n }; };
  // 追蹤鏡頭的進度換成落下的時間;會斷裂時,留一段時間看它散開
  const clock = k => {
    const { t1, tb } = anim, T = fall.t, two = (k, t2, k2, end) => k < k2 ? t1 + (t2 - t1) * k / k2 : t2 + (end - t2) * (k - k2) / (1 - k2); if (!tb) return two(k, anim.t2, anim.k2, T);
    const cut = 1 - mix(.12, .52, clamp((T - tb) / 3)); if (k > cut) return tb + (T - tb) * ((k - cut) / (1 - cut)) ** 1.7;
    return tb > anim.t2 ? two(k / cut, anim.t2, anim.k2, tb) : t1 + (tb - t1) * k / cut;
  };
  const lock = b => { $('go').textContent = tr(b ? '略過動畫' : '再投放一次'); document.querySelectorAll('#panel input,#panel select,#panel button:not(#go)').forEach(e => e.disabled = b); if (!b) $('soil').disabled = water; $('hud').hidden = !b; $('hint').hidden = b; };
  function finish() { if (!anim?.hit) Sound.stop(); Sound.far(false); anim = null; s.done = true; $('stage').classList.remove('film'); site.cur.film = null; site.cur.dist = 270; globe.setDrop(null); globe.setBlast(null); play(false); site.cur.el = .62; lock(false); build(); setLater(0); view('site'); }
  // 震波以每秒 46 單位擴散,玻璃在它掃過一半範圍時碎裂
  const boom = () => { const n = real && real !== 'wait' ? real.b.homes.some(([x, z, r, , w]) => { const q = hit.home ? hit.home(x, z, w)[0] : r; return r > hit.rim && q < hit.r1; }) : real === null && !water; const slow = !!anim?.film;
    // 電影式運鏡在撞擊瞬間放慢,玻璃碎裂與震波傳到的時間也跟著拉長
    Sound.impact({ rock: P.METALS[s.mat].rock, tnt: hit.tnt, v: hit.v, water, glass: n ? (slow ? 2.4 : 1.1) : null, fire: !water && hit.v > 900 && hit.tnt > .02, rain: wx.snow ? 0 : wx.wet, late: slow ? .65 : .3 }); if (anim) anim.hit = true; };
  $('go').onclick = () => {
    if (anim) return finish();
    settle(); play(false); setLater(0); Stats.drop(s); Sound.release();
    if (innerWidth <= 640) scrollTo({ top: 0 });
    const cine = film && !calm; s.done = false; build(); ren.compile(site.scene, site.cam); site.cur.az = hit.skew ? site.clearView(sideOn(), .3) - (calm ? 0 : .1) : site.clearView(.6) - (calm ? 0 : .2); site.cur.el = calm ? .62 : .36; site.cur.dist = 270;
    if (calm) { boom(); return finish(); }
    const split = Math.min(120e3, s.h * 600), t1 = fall.path.find(p => p.h <= split).t;
    chase.setRod(s.shape, s.ld, fall.tumble, P.METALS[s.mat], water); ren.compile(chase.scene, chase.cam); globe.stopFly();
    // 最後 14 公里放慢,看得清楚穿過雲層;本來就慢的棒子照原速度
    const t2 = fall.path.find(p => p.h <= Math.min(14e3, split)).t, k2 = clamp(1 - (fall.t - t2) / (fall.t - t1), .4, .55);
    anim = { c: 0, t1, t2, k2, A: cine ? 7 : 4.8, B: cine ? 10 : 6, C: cine ? 1.9 : .45, tb: fall.broke?.t, n: 1, film: cine, az: site.cur.az, low: cine ? clamp(site.above(site.cur.az) + .04, .07, .6) : 0 }; $('stage').classList.toggle('film', cine); view('globe'); lock(true);
  };
  // ---------- 電影式運鏡 ----------
  // 太空:很快移到軌道面的正側面,整條入射弧線都入鏡,最後靠近剩下的一段(在 Globe 裡)。墜落:三個鏡頭,先由後方繞到側面,再貼近棒頭仰看,最後俯衝地面;會斷裂時最後改為側面遠景。撞擊:低角度等它落下,撞擊瞬間放慢,再往後上方拉開
  let film = true; try { film = localStorage.getItem('rodCam') !== 'std'; } catch {}
  $('camM').value = film ? 'film' : 'std'; $('camM').onchange = e => { film = e.target.value === 'film'; try { localStorage.setItem('rodCam', film ? 'film' : 'std'); } catch {} };
  // 每個鏡頭:[開始, 結束, 起點, 終點],位置為 [水平角, 仰角(往上看地面為正), 距離, 沿棒身看向哪裡]
  const SHOTS = [[0, .36, [1.9, .95, 26, 1], [.35, .12, 17, 0]], [.36, .68, [-.75, -.5, 12, -3], [-.1, -.36, 15, -2]], [.68, 1, [.5, .7, 21, -1], [.1, .66, 18, -3]]], APART = [.5, 1, [.75, .1, 20, 1], [-.25, .22, 30, 3]];
  function shot(k) {
    const list = anim.tb ? [SHOTS[0], [.36, .5, ...SHOTS[1].slice(2)], APART] : SHOTS, [a, b, p, q] = list.find(o => k < o[1]) || list.at(-1), e = ease(clamp((k - a) / (b - a))); return { yaw: mix(p[0], q[0], e), pitch: mix(p[1], q[1], e), dist: mix(p[2], q[2], e), look: mix(p[3], q[3], e) };
  }
  // 撞擊前後的鏡頭;t 為撞擊後秒數
  function crane(t) {
    const c = site.cur, back = ease(clamp((t - .15) / 4.5)), up = ease(clamp((t - 1) / 5.5)), end = ease(clamp((t - 6) / 3.2)); c.az = anim.az + .1 * (t + 2) * (1 - end * .4); c.dist = mix(mix(112 - 6 * clamp(t + 1.9, 0, 2), 300, back), 270, end); c.el = mix(mix(anim.low, Math.max(.4, anim.low), up), .62, end);
    c.film = { look: t < 0 ? mix(46, 26, ease(clamp((t + 1.9) / 1.7))) : mix(mix(26, 30, clamp(t / 1.5)), 4, ease(clamp((t - 2.5) / 4))), fov: t < 0 ? mix(46, 38, ease(clamp((t + 1.9) / 1.8))) : mix(mix(38, 50, ease(clamp(t / 1.4))), 42, ease(clamp((t - 3) / 5))) };
  }
  // 撞擊瞬間放慢到三成,一秒多後回到正常速度
  const pace3 = t => t < -.12 || t > 1.1 ? 1 : t < .35 ? .3 : mix(.3, 1, (t - .35) / .75);
  // 斜向撞擊從側面看。地球、墜落、現場三個鏡頭都在航線的同一側:往東飛的在畫面上往右,往西飛的往左
  const right = () => hit.right, sideOn = () => { const [x, z] = hit.dir; return right() ? Math.atan2(-z, x) : Math.atan2(z, -x); };
  const hud = p => { $('hH').textContent = p.h >= 1e6 ? Math.round(p.h / 1000).toLocaleString() + ' km' : (p.h / 1000).toFixed(1) + ' km'; $('hV').textContent = spd(p.v); $('hT').textContent = time(p.t); const m = p.M * 100; $('hM').textContent = (m > 99.95 ? '100' : m >= 10 ? m.toFixed(1) : m.toFixed(2)) + '%'; $('hMt').textContent = tr('剩餘重量') + (p.n > 1 ? ' · ' + tr('{0} 塊', sig(p.n)) : ''); };

  // ---------- 瞄準鏡:落點的最大倍率地圖 ----------
  const HALF = 160; let lens = null, lensKey = '', lensAt = '', lensT = 0, lensBad = '';
  function scope() {
    const show = !anim && !s.done && !(s.view === 'site' && W < 640), el = $('scope'); el.hidden = !show; if (!show) return false;
    const here = s.lat + ',' + s.lon, p = lens && lens.toXZ(s.lat, s.lon), ok = p && Math.max(Math.abs(p[0]), Math.abs(p[1])) < lens.half - HALF;
    // 移出已載入的範圍後,停下來一會兒才下載新的圖磚
    if (!ok && lensAt !== here && lensBad !== here) {
      lensAt = here; clearTimeout(lensT); const { lat, lon } = s;
      lensT = setTimeout(async () => { let m = null; try { m = await RealMap.scope(lat, lon); } catch (e) { console.warn('瞄準鏡地圖載入失敗', e); } if (lensAt !== here) return; lensAt = ''; if (m) lens = m; else lensBad = here; }, 220);
    }
    if (ok) lensAt = '';
    const c = $('lens'), n = Math.round(el.clientWidth * Math.min(2, devicePixelRatio)), key = [ok, here, n, I18n.lang, hit.rim, lensBad === here].join();
    if (key !== lensKey) {
      lensKey = key; if (c.width !== n) c.width = c.height = n;
      if (ok) RealMap.drawScope(c, lens, p[0], p[1], HALF, rings.map(r => [r[0], r[1]]), I18n.lang);
      $('lensT').textContent = ok ? '' : tr(lensBad === here ? '這裡沒有地圖' : '載入地圖中'); c.style.opacity = ok ? 1 : .15;
    }
    return ok;
  }

  // ---------- 災後變化 ----------
  // 滑桿 0–100 對應撞擊後 0–6 小時,前段走得慢
  let later = 0, playing = false; const LAST = 360;
  function setLater(v) {
    later = v <= 0 ? 0 : LAST * (v / 100) ** 2.2; $('laterR').value = v; const m = Math.round(later), t = m < 1 ? tr('剛撞擊後') : tr('撞擊後 {0}', m < 60 ? tr('{0} 分鐘', m) : m % 60 ? tr('{0} 小時 {1} 分鐘', Math.floor(m / 60), m % 60) : tr('{0} 小時', m / 60));
    drawSwell(); $('laterT').textContent = t; $('laterR').setAttribute('aria-valuetext', t); site.after(later); daylight();
  }
  const play = on => { playing = on; $('laterP').setAttribute('aria-pressed', on); $('laterP').setAttribute('aria-label', tr(on ? '暫停' : '快轉災後變化')); };
  $('laterR').oninput = e => { play(false); setLater(+e.target.value); };
  $('laterP').onclick = () => { if (!playing && +$('laterR').value >= 100) setLater(0); play(!playing); };

  // ---------- 現場天氣 ----------
  let wx = Weather.PRESET.clear, wxMode = 'auto', wxKey = '', wxWait = 0; try { const m = localStorage.getItem('rodWx'); if (Object.hasOwn(Weather.PRESET, m)) wxMode = m; } catch {}
  const FROM = ['北', '東北', '東', '東南', '南', '西南', '西', '西北'];
  function setWx(w, live) { wx = w; Weather.blow(w); site.weather(w); daylight(); skyNote(live ? w : null, ''); }
  // live:讀到的即時天氣;其餘情況只顯示說明
  let wxLive = null, wxMsg = '';
  function skyNote(live, msg) {
    wxLive = live; wxMsg = msg; const link = `<a href="https://www.met.no/en" target="_blank" rel="noopener">MET Norway</a>`, lic = `<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>`; $('wxC').innerHTML = live ? tr('天氣') + ' ' + link + ' · ' : '';
    if (!live) { $('wxT').textContent = msg ? tr(msg) : ''; return; }
    const sky = live.wet ? live.snow ? '下雪' : live.thunder ? '雷雨' : live.mm > 4 ? '大雨' : live.mm < .5 ? '小雨' : '下雨' : live.fog > .5 ? '有霧' : live.cloud < .25 ? '晴朗' : live.cloud < .75 ? '多雲' : '陰天';
    $('wxT').innerHTML = tr('落點現在{0},{1}°C,吹{2}風,每秒 {3} 公尺。', tr(sky), Math.round(live.temp), tr(FROM[Math.round(live.from / 45) % 8]), Math.round(live.wind)) + (I18n.lang === 'en' ? ' ' : '') + tr('資料來自 {0}({1}),已換算成畫面效果。查詢時會送出落點的約略位置。', link, lic);
  }
  // 換了地點才查詢;停下來一會兒才送出
  function forecast() {
    if (wxMode !== 'auto') return; const { lat, lon } = s, k = Weather.key(lat, lon); if (k === wxKey) return; wxKey = k; clearTimeout(wxWait); skyNote(null, '正在讀取天氣');
    wxWait = setTimeout(async () => { let w = null; try { w = await Weather.load(lat, lon); } catch (e) { console.warn('天氣載入失敗', e); } if (k !== wxKey || wxMode !== 'auto') return; if (w) setWx(w, true); else { setWx(Weather.PRESET.clear); skyNote(null, '現在讀不到這裡的天氣,先用晴天和西北風代替。'); wxKey = ''; } }, 600);
  }
  $('wxM').value = wxMode; $('wxM').onchange = e => { wxMode = e.target.value; wxKey = ''; clearTimeout(wxWait); try { localStorage.setItem('rodWx', wxMode); } catch {} if (wxMode === 'auto') forecast(); else setWx(Weather.PRESET[wxMode]); };

  // ---------- 現場光線 ----------
  let sunMode = 'auto'; try { const m = localStorage.getItem('rodSun'); if (Sky.PRESET[m]) sunMode = m; } catch {}
  // 快轉災後時間時,現場的太陽也跟著走
  function daylight() {
    const p = sunMode === 'auto' ? Sky.sun(s.lat, s.lon, Date.now()) : Sky.PRESET[sunMode], L = Sky.at(p); site.light(Weather.tone(sunMode === 'auto' && later && s.done ? Sky.at(Sky.sun(s.lat, s.lon, Date.now() + later * 6e4)) : L, wx)); chase.light(L, Weather.tone(L, wx), wx); if (sunMode === 'auto') globe.light(p, L, s.lat, s.lon); else globe.light(p, L); $('sunT').hidden = sunMode !== 'auto';
    if (sunMode === 'auto') { const m = Math.floor(p.time * 60), n = p.el > 8 ? '白天' : p.el < -6 ? '夜晚' : p.time < 12 ? '日出' : '日落', w = tr(n); $('sunT').textContent = tr('落點現在是{0},太陽時約 {1}。', I18n.lang === 'en' ? w.toLowerCase() : w, `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`); }
  }
  $('sunM').value = sunMode; $('sunM').onchange = e => { sunMode = e.target.value; try { localStorage.setItem('rodSun', sunMode); } catch {} daylight(); tally(); };

  // ---------- 特效畫質 ----------
  // 自動:觸控裝置從「中」開始,連續太慢就再降一級
  let qual = 'auto', level = touch ? 'mid' : 'high', slow = 0;
  try { const q = localStorage.getItem('rodQ'); if (Effects.LEVEL[q]) qual = q; } catch {}
  const quality = l => { level = l; site.quality(l); chase.quality(l); post.level = l; ren.setPixelRatio(Math.min(Effects.LEVEL[l].dpr, devicePixelRatio)); W = 0; };
  function pace(dt, busy) {
    if (hold || qual !== 'auto' || level === 'low' || !busy) return; slow = dt > .038 ? slow + 1 : Math.max(0, slow - 2);
    if (slow > 25) { slow = 0; quality(level === 'high' ? 'mid' : 'low'); }
  }
  $('qual').value = qual; $('qual').onchange = e => { qual = e.target.value; slow = 0; try { localStorage.setItem('rodQ', qual); } catch {} quality(qual === 'auto' ? (touch ? 'mid' : 'high') : qual); };

  // ---------- 主迴圈 ----------
  const cv = $('cv'), v3 = new THREE.Vector3(); let W = 0, H = 0;
  function frame(dt, now) {
    const w = $('stage').clientWidth, h = $('stage').clientHeight;
    if (w !== W || h !== H) { W = w; H = h; ren.setSize(w, h, false); $('stage').style.setProperty('--sc', Math.round(clamp(Math.min(w * .38, h * .42), 110, 230)) + 'px'); for (const c of [globe, chase, site]) { c.cam.aspect = w / h; c.cam.updateProjectionMatrix(); } }
    let act = s.view === 'site' ? site : globe, lab = act === site, tS = s.done ? Infinity : -Infinity;
    if (anim) {
      anim.c += dt * (anim.film ? pace3(anim.c - anim.A - anim.B - anim.C) : 1); const { c, A, B, C, t1 } = anim; lab = false;
      if (c < A) { const k = c / A, p = at(t1 * k); hud(p); Sound.fall(p.h, p.v, P.density(p.h)); act = globe; globe.setDrop({ at: q => { const o = at(q * fall.t); return { alt: o.h / P.RE, a: fall.range / P.RE - o.a }; }, now: p.t / fall.t, dir: s.dir, right: right(), k, film: anim.film }); }
      else if (c < A + B) { const k = (c - A) / B, p = at(clock(k)); hud(p); if (p.n > anim.n) { if (anim.n < 2) Sound.crack(hit.air ? hit.air.E / P.TNT : 0, P.METALS[s.mat].rock); anim.n = p.n; } Sound.fall(p.h, p.v, P.density(p.h)); act = chase; chase.update(dt, now, p.h, p.v, p.q, p.g, fall.range - p.a * P.RE, !!hit.skew && right(), p, anim.film ? shot(k) : null); globe.setDrop(null); }
      else { tS = c - A - B - C; act = site; if (!anim.there) { anim.there = true; Sound.wait(fall.v, water, wx.snow ? 0 : wx.wet); } if (tS >= 0 && !anim.hit) boom(); hud({ h: 0, v: tS < 0 ? fall.v : 0, t: fall.t, M: fall.m / (s.m * 1000), n: fall.n }); if (tS > 0) $('hud').hidden = true; lab = tS > (anim.film ? 7 : 5.2); if (anim.film) crane(tS); else { site.cur.az += dt * (hit.skew ? .02 : .05); site.cur.el = mix(.36, .62, ease(clamp((tS - 3.4) / 4))); } if (tS > 9.4) {
        // 夠大的撞擊再從太空看一次。真實範圍在這個高度小得看不見,放大多少倍寫在畫面上
        const ts = tS - 9.4, big = hit.tnt > .05 && hit.v > 900; if (!big || ts > 6.5) { finish(); tS = Infinity; }
        else { const R = clamp(.012 + .0052 * (Math.log10(hit.tnt) + 1), .012, .036); act = globe; lab = false; Sound.far(true); globe.setBlast({ t: ts, R, water, dir: s.dir, lean: hit.skew }); $('hint').hidden = false; $('hint').textContent = tr('從太空看同一次撞擊,範圍放大約 {0} 倍才看得見', sig(R * P.RE / hit.r1, 1)); }
      } }
    }
    $('later').hidden = !(s.done && !anim && act === site);
    if (playing) { if ($('later').hidden) play(false); else { const v = Math.min(100, +$('laterR').value + dt * 6); setLater(v); if (v >= 100) play(false); } }
    if (anim || s.done) { site.think(); if (s.done && !anim && act === site) { if (site.burst) floodRows(); if (!water) fireRows(); } } if (act === globe) globe.update(dt, now, calm); if (act === site) site.update(tS, calm ? 3 : now); pace(dt, act === chase || act === site && tS > 0); const seen = scope(); $('credit').hidden = !seen && (act !== site || !real || real === 'wait');
    if (act === site && site.shadows(tS)) ren.shadowMap.needsUpdate = true;
    ren.render(act.scene, act.cam);
    // 低畫質不做後製;減少動態效果時不模糊也不扭曲
    if (level !== 'low' && act.lens) post.draw(calm ? { ...act.lens, motion: null, heat: null } : { ...act.lens, t: now });
    $('labels').hidden = !lab;
    if (lab) {
      const boxes = [];
      [...$('labels').children].forEach((e, i) => {
        v3.copy(site.labels[i].p).project(act.cam); const lw = e.offsetWidth, lh = e.offsetHeight;
        let x = clamp((v3.x + 1) / 2 * W - site.labels[i].al * lw, 6, W - lw - 6), y = clamp((1 - v3.y) / 2 * H - (site.labels[i].low ? -8 : lh / 2), 92, H - lh - 40);
        for (let q = 0; q < 8; q++) { const b = boxes.find(b => x < b[0] + b[2] + 4 && x + lw + 4 > b[0] && y < b[1] + b[3] + 3 && y + lh + 3 > b[1]); if (!b) break; y = b[1] + b[3] + 4; }
        boxes.push([x, y, lw, lh]); e.style.transform = `translate(${x}px,${y}px)`;
      });
    }
  }
  // ---------- 操作 ----------
  const pt = new Map(); let moved = 0, pinch = 0;
  const cam = () => s.view === 'site' ? site.cur : globe.cur;
  const orbit = (dx, dy) => { site.cur.az -= dx * .006; site.cur.el = clamp(site.cur.el + dy * .005, .08, 1.5); };
  const turn = (dx, dy) => { globe.stopFly(); const k = .11 * (globe.cur.dist - .95), c = globe.cur; slide(clamp(c.lat + dy * k, -89.9, 89.9), c.lon - dx * k / Math.max(.2, Math.cos(c.lat * Math.PI / 180))); c.lat = s.lat; c.lon = s.lon; };
  const ground = (x, y) => { const b = cv.getBoundingClientRect(); return site.pick((x - b.left) / b.width * 2 - 1, 1 - (y - b.top) / b.height * 2); };
  const zoom = f => { const c = cam(); if (c === globe.cur) globe.stopFly(); c.dist = c === site.cur ? clamp(c.dist * f, 50, 520) : clamp(1 + (c.dist - 1) * f, 1.12, 7); };
  let twist = null, keyT = 0;
  cv.addEventListener('pointerdown', e => { pt.set(e.pointerId, [e.clientX, e.clientY]); cv.setPointerCapture(e.pointerId); if (pt.size === 1) moved = 0; pinch = 0; twist = null; });
  cv.addEventListener('pointermove', e => {
    const o = pt.get(e.pointerId); if (!o) return; const dx = e.clientX - o[0], dy = e.clientY - o[1]; pt.set(e.pointerId, [e.clientX, e.clientY]);
    if (pt.size > 1) {
      const [a, b] = [...pt.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), w = Math.atan2(b[1] - a[1], b[0] - a[0]); if (pinch) zoom(pinch / d); pinch = d; moved = 99;
      if (s.view === 'site' && !anim) { if (twist !== null) site.cur.az += Math.atan2(Math.sin(w - twist), Math.cos(w - twist)); orbit(0, dy / 2); } twist = w; return;
    }
    moved += Math.abs(dx) + Math.abs(dy); if (moved <= 5 || anim) return;
    if (s.view === 'globe') turn(dx, dy);
    else if (s.done || e.buttons & 2 || e.shiftKey) orbit(dx, dy);
    else { const p = ground(o[0], o[1]), q = ground(e.clientX, e.clientY); if (p && q) pan(p[0] - q[0], p[1] - q[1]); }
  });
  const up = e => { pt.delete(e.pointerId); pinch = 0; twist = null; if (!pt.size && !anim) settle(); };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up); cv.addEventListener('contextmenu', e => e.preventDefault());
  // 嵌在部落格裡時,先點過畫面才用滾輪縮放,免得擋住捲動文章
  const framed = window.parent !== window;
  if (framed) cv.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') cv.blur(); });
  cv.addEventListener('wheel', e => { if (framed && document.activeElement !== cv) return; e.preventDefault(); zoom(Math.exp(clamp(e.deltaY, -100, 100) * .0016)); }, { passive: false });
  cv.addEventListener('keydown', e => { const m = { ArrowLeft: [30, 0], ArrowRight: [-30, 0], ArrowUp: [0, 30], ArrowDown: [0, -30] }[e.key]; if (m && !anim) { e.preventDefault(); if (s.view === 'globe') turn(...m); else if (s.done || e.shiftKey) orbit(...m); else { const b = cv.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2, p = ground(x, y), q = ground(x + m[0], y + m[1]); if (p && q) pan(p[0] - q[0], p[1] - q[1]); } clearTimeout(keyT); keyT = setTimeout(() => !anim && settle(), 250); } else if (e.key === '+' || e.key === '=') zoom(.85); else if (e.key === '-') zoom(1.18); });

  function lists() {
    $('shapes').innerHTML = Object.entries(P.SHAPES).map(([k, v]) => `<button data-k="${k}"><svg viewBox="0 0 26 26" width="26" fill="currentColor" aria-hidden="true"><path d="${{ cone: 'M10 2h6v13l-3 9-3-9z', round: 'M10 2h6v19a3 3 0 0 1-6 0z', flat: 'M10 2h6v22h-6z', sphere: 'M13 4a9 9 0 1 0 .01 0z' }[k]}"/></svg>${tr(v.name)}</button>`).join('');
    $('presets').innerHTML = PRE.map(p => `<button>${tr(p[0])}</button>`).join(''); [...$('presets').children].forEach((b, i) => b.onclick = () => change(PRE[i][1]));
    $('city').innerHTML = `<option value="-1">${tr('自選地點')}</option>` + CITIES.map((c, i) => `<option value="${i}">${tr(c[0])}</option>`).join('');
    $('v0S').innerHTML = `<option value="" hidden>${tr('自訂')}</option>` + SPEEDS.map(([v, n]) => `<option value="${v}">${tr(n)}${v ? tr('(約 {0} km/s)', v) : ''}</option>`).join('');
    $('dir').innerHTML = DIRS.map(d => `<option value="${d[0]}">${tr(d[1])}</option>`).join('');
    $('mat').innerHTML = Object.entries(P.METALS).map(([k, v]) => `<option value="${k}">${tr(v.name)}</option>`).join('');
    document.title = tr('軌道刺針'); $('lang').textContent = I18n.lang === 'en' ? '中文' : 'English'; $('lang').lang = I18n.lang === 'en' ? 'zh-Hant' : 'en';
  }
  const mute = () => { $('snd').setAttribute('aria-pressed', Sound.on); $('snd').title = tr(Sound.on ? '關閉音效' : '開啟音效'); $('snd').classList.toggle('off', !Sound.on); };
  $('snd').onclick = () => { Sound.toggle(); mute(); };
  lists(); mute();
  document.addEventListener('visibilitychange', () => Sound.hidden(document.hidden));
  $('lang').onclick = () => { I18n.set(I18n.lang === 'en' ? 'zh' : 'en'); lists(); mute(); $('go').textContent = tr(s.done ? '再投放一次' : '投放'); calc(); paint(); skyNote(wxLive, wxMsg); view(s.view); setLater(+$('laterR').value); };
  $('shapes').onclick = e => { const b = e.target.closest('button'); if (b) change({ shape: b.dataset.k }); };
  $('city').onchange = e => { const c = CITIES[e.target.value]; if (c) move(c[1], c[2], true); };
  for (const k of ['m', 'h']) $(k + 'R').oninput = e => change({ [k]: fromS(k, +e.target.value) });
  $('ldR').oninput = e => change({ ld: +e.target.value }); $('angR').oninput = e => change({ ang: +e.target.value }); $('v0R').oninput = e => change({ v0: +e.target.value }); $('v0S').onchange = e => { if (e.target.value) change({ v0: +e.target.value }); }; $('dir').onchange = e => change({ dir: +e.target.value });
  for (const k of ['m', 'h', 'ld', 'ang', 'v0']) { const e = $(k + 'N'); e.oninput = () => { const v = parseFloat(e.value); if (v >= +e.min && v <= +e.max) change({ [k]: v }); }; e.onchange = () => { const v = parseFloat(e.value); const n = Number.isFinite(v) ? clamp(v, +e.min, +e.max) : s[k]; e.value = n; change({ [k]: n }); }; }
  $('tum').onchange = e => change({ tum: e.target.checked }); $('soil').onchange = e => change({ soil: e.target.value }); $('mat').onchange = e => change({ mat: e.target.value });
  let fresh = false; // 剛點進來時全選,貼上就會整串取代
  $('pos').onfocus = e => { fresh = true; e.target.select(); }; $('pos').onclick = e => { if (fresh) e.target.select(); fresh = false; };
  $('pos').onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) e.target.blur(); };
  $('pos').onchange = e => { const p = Coord.parse(e.target.value, [s.lat, s.lon], CITIES.map(c => [c[0], tr(c[0]), c[1], c[2]])); if (p) { move(...p, true); e.target.value = Coord.format(s.lat, s.lon); } posBad(!p, p?.guess); };
  $('vGlobe').onclick = () => view('globe'); $('vSite').onclick = () => view('site'); $('vAim').onclick = () => { reaim(); calc(); view('site'); };
  const ro = new ResizeObserver(() => { drawRod(); drawChart(); drawCut(); drawFrag(); drawSwell(); });

  // --cr、--hh:來源標示與提示折成好幾行時,其他東西往上讓
  globe.cur.lat = clamp(s.lat, -89.9, 89.9); globe.cur.lon = s.lon; quality(qual === 'auto' ? level : qual); globe.target(s.lat, s.lon, false); if (wxMode !== 'auto') setWx(Weather.PRESET[wxMode]); calc(); view(s.view); ro.observe($('panel')); new ResizeObserver(() => $('stage').style.setProperty('--cr', Math.max(0, $('credit').offsetHeight - 20) + 'px')).observe($('credit')); new ResizeObserver(() => $('stage').style.setProperty('--hh', Math.max(0, $('hint').offsetHeight - 34) + 'px')).observe($('hint')); $('load').remove();
  let last = performance.now(), hold = false;
  const loop = n => { if (!hold) frame(Math.min(.05, (n - last) / 1000), n / 1000); last = n; requestAnimationFrame(loop); }; requestAnimationFrame(loop);
  // 除錯用:停住主迴圈並逐格推進
  window.sim = { hold: b => hold = b, step: (dt, n = 1) => { for (let i = 0; i < n; i++) frame(dt, performance.now() / 1000 + i * dt); }, state: () => ({ ...s, anim: anim?.c }) };
})();
