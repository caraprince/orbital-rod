// 線上地圖:讀取 OpenFreeMap 向量圖磚(OpenStreetMap 資料),整理成地面貼圖、建築外形與樹林位置
const RealMap = (() => {
  const JSON_URL = 'https://tiles.openfreemap.org/planet', EARTH = 40075016.686, MAXZ = 14;
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), rad = Math.PI / 180;
  const LAYERS = new Set(['landcover', 'landuse', 'park', 'water', 'waterway', 'aeroway', 'transportation', 'building', 'transportation_name', 'poi']);

  // ---------- 向量圖磚解碼(Mapbox Vector Tile 2.1) ----------
  function reader(buf) {
    let p = 0; const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength), td = new TextDecoder();
    const r = {
      get more() { return p < buf.length; },
      varint() { let x = 0, m = 1, b; do { b = buf[p++]; x += (b & 127) * m; m *= 128; } while (b > 127); return x; },
      sub() { const n = r.varint(), a = p; p += n; return buf.subarray(a, p); },
      str() { return td.decode(r.sub()); },
      float() { p += 4; return dv.getFloat32(p - 4, true); }, double() { p += 8; return dv.getFloat64(p - 8, true); },
      skip(w) { if (w === 0) r.varint(); else if (w === 1) p += 8; else if (w === 2) r.sub(); else p += 4; },
      each(f) { while (p < buf.length) { const k = r.varint(), w = k & 7; if (!f(k >> 3, w)) r.skip(w); } }
    };
    return r;
  }
  const zig = n => n % 2 ? -(n + 1) / 2 : n / 2;
  function value(buf) {
    const r = reader(buf); let v = null;
    r.each(f => { if (f === 1) v = r.str(); else if (f === 2) v = r.float(); else if (f === 3) v = r.double(); else if (f === 4 || f === 5) v = r.varint(); else if (f === 6) v = zig(r.varint()); else if (f === 7) v = !!r.varint(); else return false; return true; });
    return v;
  }
  function geometry(buf) {
    const r = reader(buf), out = []; let x = 0, y = 0, cur = null;
    while (r.more) {
      const c = r.varint(), op = c & 7;
      if (op === 7) continue;
      for (let n = c >> 3; n > 0; n--) { x += zig(r.varint()); y += zig(r.varint()); if (op === 1) out.push(cur = []); cur.push(x, y); }
    }
    return out;
  }
  function decode(buf) {
    const tile = {}, top = reader(buf);
    top.each(f => {
      if (f !== 3) return false;
      const L = { extent: 4096, f: [] }, keys = [], vals = [], raw = [], r = reader(top.sub()); let name = '';
      r.each(f => { if (f === 1) name = r.str(); else if (f === 2) raw.push(r.sub()); else if (f === 3) keys.push(r.str()); else if (f === 4) vals.push(value(r.sub())); else if (f === 5) L.extent = r.varint(); else return false; return true; });
      if (LAYERS.has(name)) {
        for (const b of raw) {
          const q = reader(b), o = { type: 0, p: {}, g: [] };
          q.each(f => { if (f === 2) { const t = reader(q.sub()), n = []; while (t.more) n.push(t.varint()); for (let i = 0; i + 1 < n.length; i += 2) o.p[keys[n[i]]] = vals[n[i + 1]]; } else if (f === 3) o.type = q.varint(); else if (f === 4) o.g = geometry(q.sub()); else return false; return true; });
          L.f.push(o);
        }
        tile[name] = L;
      }
      return true;
    });
    return tile;
  }

  // ---------- 下載 ----------
  let meta = null; const cache = new Map();
  const get = async url => { const r = await fetch(url, { signal: AbortSignal.timeout(20000) }); if (r.status === 404 || r.status === 204) return null; if (!r.ok) throw Error(url + ' ' + r.status); return r; };
  const template = () => meta ||= get(JSON_URL).then(r => r.json()).then(j => j.tiles[0]).catch(e => { meta = null; throw e; });
  function tile(z, x, y) {
    const n = 2 ** z; if (y < 0 || y >= n) return Promise.resolve({}); x = ((x % n) + n) % n;
    const k = `${z}/${x}/${y}`; let p = cache.get(k);
    if (p) cache.delete(k);
    else {
      p = template().then(t => get(t.replace('{z}', z).replace('{x}', x).replace('{y}', y))).then(async r => r ? decode(new Uint8Array(await r.arrayBuffer())) : {});
      p.catch(() => cache.delete(k));
    }
    cache.set(k, p); while (cache.size > 90) cache.delete(cache.keys().next().value);
    return p;
  }

  // 以落點為原點的公尺座標:x 向東、z 向南
  function frame(lat, lon) {
    const s = Math.sin(lat * rad), wx = lon / 360 + .5, wy = .5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI), M = EARTH * Math.cos(lat * rad);
    return {
      size: z => M / 2 ** z,
      // 涵蓋半徑 R 公尺的圖磚;每塊附上「圖磚單位 → 公尺」的換算
      cover(z, R) {
        const n = 2 ** z, out = [], a = R / M;
        for (let x = Math.floor((wx - a) * n); x <= Math.floor((wx + a) * n); x++) for (let y = Math.floor((wy - a) * n); y <= Math.floor((wy + a) * n); y++) out.push({ z, x, y, ox: (x / n - wx) * M, oz: (y / n - wy) * M, w: M / n });
        return out;
      },
      toXZ(la, lo) { const t = Math.sin(la * rad); let u = lo / 360 + .5 - wx; u -= Math.round(u); return [u * M, (.5 - Math.log((1 + t) / (1 - t)) / (4 * Math.PI) - wy) * M]; },
      toLatLon: (x, z) => [Math.atan(Math.sinh(Math.PI * (1 - 2 * (wy + z / M)))) / rad, (wx + x / M - .5) * 360]
    };
  }

  // ---------- 地面貼圖 ----------
  const COVER = { wood: '#86a070', grass: '#a8bc88', farmland: '#c9c698', wetland: '#93ad95', sand: '#e0d3ae', ice: '#f2f6f8', rock: '#aaa49a' };
  const USE = { residential: '#cdc7bb', commercial: '#d0c5bb', retail: '#d0c5bb', industrial: '#c3c0bd', cemetery: '#a9b894', school: '#d3ccb4', university: '#d3ccb4', college: '#d3ccb4', kindergarten: '#d3ccb4', hospital: '#d6c5c0', stadium: '#a9bf8d', pitch: '#93b37c', playground: '#b4c196', track: '#c48f72', railway: '#b8b1a8', quarry: '#b3a893', military: '#c2bda6' };
  const ROAD = { motorway: 22, trunk: 18, primary: 15, secondary: 12, tertiary: 9, minor: 6, service: 4, busway: 7, raceway: 10, rail: 4, transit: 4 };
  const BASE = '#cfc9bd', WATER = '#5f93aa', ASPHALT = '#8b8b89';
  function canvas(px) { const c = document.createElement('canvas'); c.width = c.height = px; return c; }
  // paint(g, polygons, lines):逐圖磚套用相同的座標轉換
  function draw(px, half, tiles, bg, steps) {
    const c = canvas(px), g = c.getContext('2d', { willReadFrequently: px < 1024 }), k = px / (2 * half); if (bg) { g.fillStyle = bg; g.fillRect(0, 0, px, px); } g.lineCap = g.lineJoin = 'round';
    for (const [layer, style] of steps) for (const { t, d } of tiles) {
      const L = d[layer]; if (!L) continue; const s = t.w / L.extent * k, ox = (t.ox + half) * k, oy = (t.oz + half) * k;
      for (const f of L.f) {
        const st = style(f); if (!st || f.type === 1) continue;
        g.beginPath();
        for (const r of f.g) { for (let i = 0; i < r.length; i += 2) g[i ? 'lineTo' : 'moveTo'](r[i] * s + ox, r[i + 1] * s + oy); if (f.type === 3) g.closePath(); }
        if (f.type === 3) { g.fillStyle = st.c; g.fill('evenodd'); if (st.e) { g.strokeStyle = st.e; g.lineWidth = 1; g.stroke(); } } else if (st.w) { g.strokeStyle = st.c; g.lineWidth = Math.max(st.min ?? .7, st.w * k); g.stroke(); }
      }
    }
    return c;
  }
  const poly = f => c => f.type === 3 && c ? { c } : null;
  const wet = f => f.p.brunnel !== 'tunnel';
  const STEPS = [
    ['landuse', f => poly(f)(USE[f.p.class])], ['landcover', f => poly(f)(COVER[f.p.class])],
    ['water', f => wet(f) && poly(f)(WATER)], ['waterway', f => wet(f) && { c: WATER, w: f.p.class === 'river' ? 14 : 4 }],
    ['aeroway', f => f.type === 3 ? { c: '#b5b4b0' } : { c: '#8f8f8d', w: f.p.class === 'runway' ? 45 : 18 }],
    ['transportation', f => { const w = ROAD[f.p.class]; return w && f.p.brunnel !== 'tunnel' && f.type === 2 ? { c: /rail|transit/.test(f.p.class) ? '#6f655d' : ASPHALT, w: f.p.ramp ? 6 : w, min: w > 9 ? 1 : .4 } : null; }]
  ];
  // 只取水面:海 255、湖 220、河 127
  const wetTone = f => wet(f) && poly(f)(/river|stream|canal|swimming/.test(f.p.class) ? '#7f0000' : f.p.class === 'ocean' ? '#ff0000' : '#dc0000');
  // 紅:水域(海或湖)、綠:樹林、藍:草地公園、綠藍各半:冰雪
  const MASK = [['landcover', f => poly(f)({ wood: '#00ff00', grass: '#0000ff', ice: '#00b4b4' }[f.p.class])], ['water', wetTone], ['transportation', f => ROAD[f.p.class] ? { c: '#000', w: ROAD[f.p.class] + 5 } : null], ['building', f => ({ c: '#000' })]];

  // ---------- 地形高低 ----------
  // AWS Terrain Tiles(Mapzen 彙整的公開高程資料),高度以 RGB 編碼
  const DEM = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium', GRID = 512;
  async function demTile(z, x, y) {
    const n = 2 ** z; if (y < 0 || y >= n) return null; const r = await get(`${DEM}/${z}/${((x % n) + n) % n}/${y}.png`); if (!r) return null;
    const bmp = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }), c = canvas(256), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(bmp, 0, 0); return g.getImageData(0, 0, 256, 256).data;
  }
  // 半徑 R 公尺內的高度格網(公尺);sea 為同範圍的水面遮罩
  async function elevation(F, R, sea) {
    const z = clamp(Math.floor(Math.log2(F.size(0) * 2.2 / (2 * R))), 0, 14), tiles = F.cover(z, R), xs = tiles.map(t => t.x), ys = tiles.map(t => t.y), x0 = Math.min(...xs), y0 = Math.min(...ys), w = (Math.max(...xs) - x0 + 1) * 256, h = (Math.max(...ys) - y0 + 1) * 256;
    const big = new Float32Array(w * h); let got = 0;
    await Promise.all(tiles.map(async t => { const d = await demTile(z, t.x, t.y); if (!d) return; got++; const ox = (t.x - x0) * 256, oy = (t.y - y0) * 256; for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) { const o = (j * 256 + i) * 4; big[(oy + j) * w + ox + i] = d[o] * 256 + d[o + 1] + d[o + 2] / 256 - 32768; } }));
    if (!got) return null;
    // 高程資料偶爾有深達數百公尺的假坑:周圍都高於海平面卻低於 -20 公尺的,用附近的中位數補上
    { const Q = 64, bw = Math.ceil(w / Q), bh = Math.ceil(h / Q), med = new Float32Array(bw * bh); for (let j = 0; j < bh; j++) for (let i = 0; i < bw; i++) { const v = []; for (let y = j * Q; y < Math.min(h, (j + 1) * Q); y += 4) for (let x = i * Q; x < Math.min(w, (i + 1) * Q); x += 4) v.push(big[y * w + x]); v.sort((a, b) => a - b); med[j * bw + i] = v[v.length >> 1]; }
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const m = med[(y / Q | 0) * bw + (x / Q | 0)]; if (big[y * w + x] < -20 && m > -20) big[y * w + x] = m; } }
    const first = tiles.find(t => t.x === x0 && t.y === y0), px = first.w / 256, cell = 2 * R / GRID; let a = new Float32Array(GRID * GRID), b = new Float32Array(GRID * GRID);
    const at = (x, y) => { const i = clamp(Math.floor(x), 0, w - 2), j = clamp(Math.floor(y), 0, h - 2), f = clamp(x - i, 0, 1), g = clamp(y - j, 0, 1), o = j * w + i; return (big[o] * (1 - f) + big[o + 1] * f) * (1 - g) + (big[o + w] * (1 - f) + big[o + w + 1] * f) * g; };
    for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) a[j * GRID + i] = at(((i + .5) * cell - R - first.ox) / px - .5, ((j + .5) * cell - R - first.oz) / px - .5);
    // 高程資料含有房屋與樹冠的雜訊,先抹平約 20 公尺
    const q = Math.min(24, Math.round(18 / cell));
    if (q) for (let n = 0; n < 4; n++) { const s = n % 2 ? GRID : 1, l = n % 2 ? 1 : GRID; for (let j = 0; j < GRID; j++) { let sum = 0; const v = i => a[j * l + clamp(i, 0, GRID - 1) * s]; for (let i = -q; i <= q; i++) sum += v(i); for (let i = 0; i < GRID; i++) { b[j * l + i * s] = sum / (2 * q + 1); sum += v(i + q + 1) - v(i - q); } } [a, b] = [b, a]; }
    // 海面一律為 0,岸邊的陸地至少高出水面一點
    let ocean = false; for (let i = 0; i < a.length && !ocean; i++) ocean = sea[i * 4] > 240;
    if (ocean) for (let i = 0; i < a.length; i++) { if (sea[i * 4] > 240) a[i] = 0; else if (a[i] < .6 && a[i] > -12) a[i] = .6; }
    const H = (x, z) => { const u = clamp((x + R) / cell - .5, 0, GRID - 1.001), v = clamp((z + R) / cell - .5, 0, GRID - 1.001), i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, o = j * GRID + i; return (a[o] * (1 - f) + a[o + 1] * f) * (1 - g) + (a[o + GRID] * (1 - f) + a[o + GRID + 1] * f) * g; };
    // 改成相對於地圖原點的高度
    const base = H(0, 0); for (let i = 0; i < a.length; i++) a[i] -= base;
    return { data: a, n: GRID, R, H, base, snow: 1e6 };
  }
  // 每格到最近一個符合條件的格子有多遠
  function reach(n, hit) {
    const d = new Float32Array(n * n).fill(1e3); for (let i = 0; i < n * n; i++) if (hit(i)) d[i] = 0;
    const relax = (i, j, dx, dy, c) => { const x = i + dx, y = j + dy; if (x >= 0 && y >= 0 && x < n && y < n) d[j * n + i] = Math.min(d[j * n + i], d[y * n + x] + c); };
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { relax(i, j, -1, 0, 1); relax(i, j, 0, -1, 1); relax(i, j, -1, -1, 1.41); relax(i, j, 1, -1, 1.41); }
    for (let j = n - 1; j >= 0; j--) for (let i = n - 1; i >= 0; i--) { relax(i, j, 1, 0, 1); relax(i, j, 0, 1, 1); relax(i, j, 1, 1, 1.41); relax(i, j, -1, 1, 1.41); }
    return d;
  }
  // 紅:水面;綠:離水面的距離;藍:水面離岸的距離,0–255 對應 0–64 格;透明度留給 Nature.basin 標記落點所在的湖
  function shore(mk, n) {
    const a = reach(n, i => mk[i * 4] > 70), b = reach(n, i => mk[i * 4] <= 70), out = new Uint8Array(n * n * 4);
    for (let i = 0; i < n * n; i++) { out[i * 4] = mk[i * 4]; out[i * 4 + 1] = Math.min(255, a[i] * 4); out[i * 4 + 2] = Math.min(255, b[i] * 4); } return out;
  }

  // ---------- 衛星與空拍影像 ----------
  // 有高解析空拍的地區用當地測繪機關的圖磚,其餘用全球的 Sentinel-2(約 10 公尺一格)。瀏覽器直接向來源讀取,不另外存放。
  // blank:小於這個位元組數的圖磚是單色的空白;at:國名;box:海岸外也算在內的範圍 [南, 西, 北, 東];max:最大的圖磚層級
  const WORLD = { max: 14, url: (z, x, y) => `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/${z}/${y}/${x}.jpg`, credit: [['Sentinel-2 cloudless', 'https://s2maps.eu'], ['EOX IT Services GmbH', 'https://eox.at']], note: '(Contains modified Copernicus Sentinel data 2016 & 2017)' };
  const PHOTO = [
    { at: '台灣', box: [[21.7, 119.2, 25.5, 122.2], [24.3, 118.1, 24.6, 118.5], [25.8, 119.8, 26.5, 120.6]], max: 18, blank: 1800, url: (z, x, y) => `https://wmts.nlsc.gov.tw/wmts/PHOTO2/default/GoogleMapsCompatible/${z}/${y}/${x}`, credit: [['內政部國土測繪中心', 'https://maps.nlsc.gov.tw/']] },
    { at: '日本', box: [[24, 122.9, 46, 146]], max: 18, url: (z, x, y) => `https://cyberjapandata.gsi.go.jp/xyz/seamlessphoto/${z}/${x}/${y}.jpg`, credit: [['地理院タイル', 'https://maps.gsi.go.jp/development/ichiran.html']] },
    { at: '美國', box: [[24.3, -125, 49.4, -66.8], [18.8, -160.4, 22.4, -154.7]], max: 16, url: (z, x, y) => `https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/${z}/${y}/${x}`, credit: [['USDA, USGS The National Map: Orthoimagery', 'https://www.usgs.gov/programs/national-geospatial-program/national-map']] },
    { at: '法國', box: [[42.3, -5.2, 51.1, 8.3], [41.3, 8.5, 43.1, 9.6]], max: 19, url: (z, x, y) => `https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&FORMAT=image/jpeg&TILEMATRIXSET=PM&TILEMATRIX=${z}&TILEROW=${y}&TILECOL=${x}`, credit: [['IGN BD ORTHO', 'https://geoservices.ign.fr/bdortho']] }
  ];
  const picture = async (url, blank = 0) => { const r = await fetch(url, { signal: AbortSignal.timeout(15000) }); if (!r.ok || !/^image/.test(r.headers.get('content-type') || '')) throw Error(r.status); const b = await r.blob(); if (b.size < blank) throw Error('blank'); return createImageBitmap(b); };
  // 連線偶爾會斷,重試兩次;伺服器說沒有的就不再問
  const sure = async (url, blank, left = 2) => { try { return await picture(url, blank); } catch (e) { if (!left || /^(4\d\d|blank)$/.test(e.message)) throw e; await new Promise(r => setTimeout(r, 500)); return sure(url, blank, left - 1); } };
  // 把圖磚拼進畫布;傳回缺了幾塊與共幾塊
  async function mosaic(g, px, half, F, src) {
    const k = px / (2 * half), z = clamp(Math.ceil(Math.log2(F.size(0) * k / 256) - .4), 0, src.max), n = 2 ** z, tiles = F.cover(z, half).filter(t => t.y >= 0 && t.y < n); let lost = 0;
    const got = await Promise.all(tiles.map(t => sure(src.url(z, ((t.x % n) + n) % n, t.y), src.blank).catch(() => { lost++; return null; })));
    return { lost, all: tiles.length, paint() { g.imageSmoothingQuality = 'high'; got.forEach((b, i) => { if (!b) return; const t = tiles[i], x = Math.floor((t.ox + half) * k), y = Math.floor((t.oz + half) * k); g.drawImage(b, x, y, Math.ceil((t.ox + t.w + half) * k) - x, Math.ceil((t.oz + t.w + half) * k) - y); b.close(); }); } };
  }
  // 傳回 { near, far, credit };讀不到就傳回 null,畫面維持地圖樣式。land:落點所在的國家,海上為空
  async function photo(m, land) {
    const F = frame(m.lat, m.lon), local = PHOTO.find(p => land ? p.at === land : p.box.some(b => m.lat > b[0] && m.lon > b[1] && m.lat < b[2] && m.lon < b[3])), used = new Set();
    const one = async (px, half) => {
      const c = canvas(px), g = c.getContext('2d'), a = local && await mosaic(g, px, half, F, local); let b = null;
      if (!a || a.lost) { b = await mosaic(g, px, half, F, WORLD); if (b.lost === b.all && (!a || a.lost === a.all)) return null; if (b.lost && (!a || a.lost)) g.drawImage(half === m.inner ? m.near : m.far, 0, 0, px, px); b.paint(); if (b.lost < b.all) used.add(WORLD); }
      if (a) { a.paint(); if (a.lost < a.all) used.add(local); } const rough = !a || a.lost > a.all / 2;
      // 10 公尺一格的影像拉近後很模糊:範圍越小,混入越多地圖,再疊上淡淡的道路幫助辨認
      if (rough) { g.globalAlpha = clamp(.72 - half / 4000, 0, .62); g.drawImage(half === m.inner ? m.near : m.far, 0, 0, px, px); g.globalAlpha = 1; }
      if (rough && half < 6000) { g.globalAlpha = .5; g.drawImage(draw(px, half, m.tiles[half === m.inner ? 0 : 1], null, [STEPS.at(-1)]), 0, 0); g.globalAlpha = 1; } return c;
    };
    const [near, far] = await Promise.all([one(2048, m.inner), one(1024, m.outer)]); return near && far ? { near, far, credit: [...used].reverse() } : null;
  }

  // ---------- 建築 ----------
  const areaOf = r => { let a = 0; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) a += r[j] * r[i + 1] - r[i] * r[j + 1]; return a / 2; };
  const MAXV = matchMedia('(pointer:coarse)').matches ? 260000 : 700000;
  // 落點到外牆的最短距離;落點在建築內為 0
  function edge(r) {
    let best = Infinity, inside = false;
    r.forEach((a, i) => {
      const b = r[(i + 1) % r.length], dx = b.x - a.x, dy = b.y - a.y, t = clamp(-(a.x * dx + a.y * dy) / (dx * dx + dy * dy || 1), 0, 1);
      best = Math.min(best, Math.hypot(a.x + dx * t, a.y + dy * t)); if ((a.y > 0) !== (b.y > 0) && 0 < dx * -a.y / dy + a.x) inside = !inside;
    });
    return inside ? 0 : best;
  }
  function buildings(tiles, R) {
    let list = [];
    for (const { t, d } of tiles) {
      const L = d.building; if (!L) continue; const k = t.w / L.extent;
      for (const f of L.f) {
        if (f.type !== 3 || f.p.hide_3d) continue; let cur = null;
        for (const r of f.g) {
          const a = areaOf(r); if (!a) continue;
          if (a < 0) { cur?.h.push(r); continue; }
          let cx = 0, cy = 0, n = r.length / 2; for (let i = 0; i < r.length; i += 2) { cx += r[i] / n; cy += r[i + 1] / n; }
          // 跨圖磚的重複建築只留中心所在的那一塊
          if (cx < 0 || cy < 0 || cx >= L.extent || cy >= L.extent) { cur = null; continue; }
          cx = cx * k + t.ox; cy = cy * k + t.oz; if (Math.hypot(cx, cy) > R) { cur = null; continue; }
          list.push(cur = { r, h: [], k, t, cx, cy, a: a * k * k, top: Math.max(2.5, +f.p.render_height || 5), bot: +f.p.render_min_height || 0 });
        }
      }
    }
    const total = list.length; let nv = 0; const size = b => b.r.length + b.h.reduce((a, h) => a + h.length, 0);
    for (const b of list) nv += size(b);
    if (nv > MAXV) { list.sort((a, b) => b.a - a.a); nv = 0; let i = 0; while (i < list.length && nv + size(list[i]) <= MAXV) nv += size(list[i++]); list.length = i; }
    const V = (b, r) => { const o = []; for (let i = 0; i < r.length; i += 2) o.push(new THREE.Vector2(r[i] * b.k + b.t.ox, r[i + 1] * b.k + b.t.oz)); return o; };
    return { ...extrude(list.map(b => ({ rings: [V(b, b.r), ...b.h.map(h => V(b, h))], cx: b.cx, cy: b.cy, top: b.top, bot: b.bot, a: b.a }))), total };
  }
  // 把建築輪廓拉成立體;top 是屋頂高度,homes 是每棟的 [x, z, 離落點距離, 高, 半寬]
  function extrude(list) {
    const nv = list.reduce((a, b) => a + b.rings.reduce((c, r) => c + r.length * 2, 0), 0);
    const pos = new Float32Array(nv * 3), cen = new Float32Array(nv * 4), top = new Float32Array(nv), idx = [], stat = new Float32Array(list.length), homes = [], start = new Uint32Array(list.length + 1); let v = 0;
    list.forEach((b, bi) => {
      const { rings } = b, n = rings.reduce((a, r) => a + r.length, 0), tone = ((bi * 7919) % 101) / 100, dist = (edge(rings[0]) + Math.hypot(b.cx, b.cy)) / 2; stat[bi] = dist; homes.push([b.cx, b.cy, dist, b.top, Math.sqrt(b.a) / 2]);
      let q = v;
      for (const r of rings) {
        const m = r.length;
        r.forEach((p, i) => {
          for (const [o, y] of [[0, b.bot], [n, b.top]]) { const e = (q + i + o) * 3; pos[e] = p.x; pos[e + 1] = y; pos[e + 2] = p.y; const c = (q + i + o) * 4; cen[c] = b.cx; cen[c + 1] = b.cy; cen[c + 2] = tone; cen[c + 3] = dist; top[q + i + o] = b.top; }
          const a = q + i, c = q + (i + 1) % m; idx.push(a, a + n, c, c, a + n, c + n);
        });
        q += m;
      }
      for (const [a, c, e] of THREE.ShapeUtils.triangulateShape(rings[0], rings.slice(1))) idx.push(v + n + a, v + n + c, v + n + e);
      v += 2 * n; start[bi + 1] = v;
    });
    return { pos, cen, top, idx: new Uint32Array(idx), dist: stat, homes, start };
  }

  // ---------- 瞄準鏡 ----------
  // 以最高倍率的圖磚畫一張正上方俯視圖,範圍比鏡面大,小幅移動時不用重畫
  const LENS = 600, LPX = 1800;
  async function scope(lat, lon) {
    if (Math.abs(lat) > 84) return null;
    const F = frame(lat, lon), tiles = await Promise.all(F.cover(MAXZ, LENS).map(async t => ({ t, d: await tile(MAXZ, t.x, t.y) })));
    if (!tiles.some(o => Object.keys(o.d).length)) return null;
    const c = draw(LPX, LENS, tiles, BASE, [...STEPS, ['building', f => f.type === 3 ? { c: '#f1ebdf', e: '#a39c90' } : null]]), roads = [], pois = [];
    for (const { t, d } of tiles) for (const [layer, list] of [['transportation_name', roads], ['poi', pois]]) for (const f of d[layer]?.f || []) {
      if (!f.p.name || (layer === 'poi' ? f.type !== 1 || f.p.rank > 40 : f.type !== 2 || /path|track|rail/.test(f.p.class))) continue;
      const k = t.w / d[layer].extent, g = f.g.map(r => r.map((v, i) => v * k + (i % 2 ? t.oz : t.ox))).filter(r => Math.hypot(r[0], r[1]) < 2600);
      if (g.length) list.push({ zh: f.p['name:zh-Hant'] || f.p.name, en: f.p['name:en'] || f.p['name:latin'] || f.p.name, g, rank: f.p.rank || 0 });
    }
    pois.sort((a, b) => a.rank - b.rank);
    return { c, roads, pois, half: LENS, toXZ: F.toXZ };
  }
  // 把地圖畫進圓形鏡面。half:鏡面半徑對應的公尺數;[ox, oz]:落點離地圖中心的公尺數
  function drawScope(cv, m, ox, oz, half, circles, lang) {
    const g = cv.getContext('2d'), n = cv.width, k = n / (2 * half), q = LPX / (2 * m.half), u = n / 230;
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = BASE; g.fillRect(0, 0, n, n); g.imageSmoothingQuality = 'high';
    g.drawImage(m.c, (ox - half + m.half) * q, (oz - half + m.half) * q, 2 * half * q, 2 * half * q, 0, 0, n, n);
    g.lineWidth = 1.6 * u; for (const [r, c] of circles) if (r < half * 1.1) { g.strokeStyle = c; g.beginPath(); g.arc(n / 2, n / 2, Math.max(2 * u, r * k), 0, 7); g.stroke(); }
    const boxes = [[n / 2 - 14 * u, n / 2 - 14 * u, n / 2 + 14 * u, n / 2 + 14 * u], [76 * u, 186 * u, 156 * u, 212 * u]], seen = new Set(); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    const put = (text, x, y, a, size, color) => {
      g.font = `600 ${size * u}px "Barlow Semi Condensed","Noto Sans TC","Microsoft JhengHei",sans-serif`; const w = g.measureText(text).width / 2 + 2 * u, h = size * u * .6, bw = Math.abs(w * Math.cos(a)) + Math.abs(h * Math.sin(a)), bh = Math.abs(w * Math.sin(a)) + Math.abs(h * Math.cos(a));
      const b = [x - bw, y - bh, x + bw, y + bh]; if (Math.hypot(Math.abs(x - n / 2) + bw, Math.abs(y - n / 2) + bh) > n * .5 || boxes.some(o => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1])) return false;
      boxes.push(b); seen.add(text); g.save(); g.translate(x, y); g.rotate(a); g.lineWidth = 3 * u; g.strokeStyle = 'rgba(255,255,255,.9)'; g.strokeText(text, 0, 0); g.fillStyle = color; g.fillText(text, 0, 0); g.restore(); return true;
    };
    for (const r of m.roads) {
      const text = r[lang]; if (seen.has(text)) continue; const spots = [];
      for (const l of r.g) for (let i = 0; i + 3 < l.length; i += 2) {
        const len = Math.hypot(l[i + 2] - l[i], l[i + 3] - l[i + 1]); let a = Math.atan2(l[i + 3] - l[i + 1], l[i + 2] - l[i]); if (Math.abs(a) > Math.PI / 2) a -= Math.sign(a) * Math.PI;
        for (let s = 0; s <= len; s += 25) { const x = l[i] + (l[i + 2] - l[i]) * s / (len || 1) - ox, z = l[i + 1] + (l[i + 3] - l[i + 1]) * s / (len || 1) - oz, D = Math.hypot(x, z); if (D < half * .85) spots.push([D, x, z, a]); }
      }
      spots.sort((a, b) => a[0] - b[0]); for (const p of spots) if (put(text, n / 2 + p[1] * k, n / 2 + p[2] * k, p[3], 11, '#4a4a48')) break;
    }
    let left = 5; for (const p of m.pois) { if (!left) break; const text = p[lang]; if (text.length > 22 || seen.has(text)) continue; if (put(text, n / 2 + (p.g[0][0] - ox) * k, n / 2 + (p.g[0][1] - oz) * k, 0, 11, '#7a2f1d')) left--; }
  }

  // ---------- 街上的車輛、路燈與電線桿 ----------
  // 沿著道路排列,位置為示意;燈臂伸向路中央。roads:[[x, z, x, z, …], 路寬, 是否為大路]
  function street(roads, R) {
    let q = 7; const rnd = () => (q = q * 16807 % 2147483647) / 2147483647, cars = [], lamps = [], posts = [];
    for (const [l, w, major] of roads) {
      let car = 4 + 12 * rnd(), pole = 10 + 14 * rnd(), side = rnd() < .5 ? 1 : -1;
      for (let i = 0; i + 3 < l.length; i += 2) {
        const dx = l[i + 2] - l[i], dz = l[i + 3] - l[i + 1], len = Math.hypot(dx, dz); if (!len) continue; const ux = dx / len, uz = dz / len, at = (s, o) => [l[i] + ux * s - uz * o, l[i + 1] + uz * s + ux * o];
        for (; car < len; car += (major ? 13 : 20) * (.6 + 1.6 * rnd())) { const o = rnd() < .5 ? 1 : -1, [x, z] = at(car, o * w * (major ? .14 + .2 * rnd() : .3)), h = Math.atan2(-uz, ux) + (o < 0 ? Math.PI : 0); if (Math.hypot(x, z) < R && w > 3) cars.push([x, z, h, rnd()]); }
        for (; pole < len; pole += major ? 30 : 38) { const [x, z] = at(pole, side * (w / 2 + 1.3)); if (Math.hypot(x, z) < R) (major ? lamps : posts).push([x, z, Math.atan2(ux * side, uz * side), rnd()]); if (major) side = -side; }
        car -= len; pole -= len;
      }
    }
    const near = (a, n) => { a.sort((p, q) => Math.hypot(p[0], p[1]) - Math.hypot(q[0], q[1])); a.length = Math.min(a.length, n); return a; };
    return { cars: near(cars, 900), lamps: near(lamps, 420), posts: near(posts, 420) };
  }
  function roadLines(tiles) {
    const out = []; for (const { t, d } of tiles) {
      const L = d.transportation; if (!L) continue; const k = t.w / L.extent;
      for (const f of L.f) { const c = f.p.class, w = ROAD[c]; if (f.type !== 2 || !w || f.p.brunnel || /rail|transit|raceway/.test(c)) continue; const major = w >= 9;
        // 圖磚邊緣外的線段在隔壁圖磚也有,只留自己範圍內的
        for (const r of f.g) { let cur = []; for (let i = 0; i < r.length; i += 2) { const inside = r[i] >= 0 && r[i + 1] >= 0 && r[i] < L.extent && r[i + 1] < L.extent; if (inside) cur.push(r[i] * k + t.ox, r[i + 1] * k + t.oz); else { if (cur.length > 2) out.push([cur, w, major]); cur = []; } } if (cur.length > 2) out.push([cur, w, major]); } }
    } return out;
  }

  // 橋與高架道路的線段,以及地圖上標示的壩體(沿著輪廓取點)
  function bridgeLines(tiles) {
    const out = []; for (const { t, d } of tiles) {
      const L = d.transportation; if (!L) continue; const k = t.w / L.extent, E = L.extent;
      for (const f of L.f) {
        const c = f.p.class, w = ROAD[c], rail = /rail|transit/.test(c); if (f.type !== 2 || !w || f.p.brunnel !== 'bridge') continue;
        // 切齊圖磚邊緣,相鄰兩塊才接得起來
        for (const r of f.g) {
          let cur = []; const flush = () => { if (cur.length > 2) out.push({ l: cur, w: f.p.ramp ? 6 : w, rail }); cur = []; }, put = (x, y) => cur.push(x * k + t.ox, y * k + t.oz);
          for (let i = 0; i + 3 < r.length; i += 2) {
            const [x, y, X, Y] = [r[i], r[i + 1], r[i + 2], r[i + 3]], dx = X - x, dy = Y - y; let a = 0, b = 1; for (const [p, q] of [[-dx, x], [dx, E - x], [-dy, y], [dy, E - y]]) { if (!p) { if (q < 0) b = -1; } else if (p < 0) a = Math.max(a, q / p); else b = Math.min(b, q / p); }
            if (a >= b) { flush(); continue; } if (a > 0) flush(); if (!cur.length) put(x + dx * a, y + dy * a); put(x + dx * b, y + dy * b); if (b < 1) flush();
          }
          flush();
        }
      }
    } return out;
  }
  function damLines(tiles, R) {
    const out = []; for (const { t, d } of tiles) { const L = d.landuse; if (!L) continue; const k = t.w / L.extent; for (const f of L.f) if (f.p.class === 'dam' && f.type === 3) for (const r of f.g) { const p = [], n = Math.max(2, 2 * Math.ceil(r.length / 32)); for (let i = 0; i < r.length; i += n) { const x = r[i] * k + t.ox, z = r[i + 1] * k + t.oz; if (Math.hypot(x, z) < R) p.push(x, z); } if (p.length) out.push(p); } } return out;
  }

  // X:場景 100 單位所代表的公尺數
  async function load(lat, lon, X) {
    if (Math.abs(lat) > 84) return null;
    const F = frame(lat, lon), inner = 2 * X, outer = 7 * X, zf = (R, n) => clamp(Math.floor(Math.log2(F.size(0) * n / (2 * R))), 0, MAXZ);
    const zi = zf(inner, 3), zo = zf(outer, 3);
    let zb = 14, B = Math.max(3.4 * X, 350); if (2 * B > 3 * F.size(14)) { B = 2 * X; if (2 * B > 4 * F.size(14)) { zb = 13; B = Math.min(B, 2.2 * F.size(13)); } }
    const fetchAll = (z, R) => Promise.all(F.cover(z, R).map(async t => ({ t, d: await tile(z, t.x, t.y) })));
    const [ti, to, tb] = await Promise.all([fetchAll(zi, inner), fetchAll(zo, outer), fetchAll(zb, B)]);
    const pause = () => new Promise(r => setTimeout(r));
    const near = draw(2048, inner, ti, BASE, STEPS); await pause();
    const far = draw(1024, outer, to, BASE, STEPS); await pause();
    const mk = draw(512, inner, ti, '#000', MASK).getContext('2d').getImageData(0, 0, 512, 512).data; await pause();
    const mask = (x, z, c) => { const i = Math.floor((x / inner + 1) * 256), j = Math.floor((z / inner + 1) * 256); return i < 0 || j < 0 || i > 511 || j > 511 ? 0 : mk[(j * 512 + i) * 4 + c]; };
    const pixels = (half, ts, steps) => draw(GRID, half, ts, '#000', steps).getContext('2d').getImageData(0, 0, GRID, GRID).data;
    const seaFar = pixels(outer, to, [['water', wetTone]]), seaNear = shore(pixels(inner, ti, [['water', wetTone]]), GRID); await pause();
    let hill = null; try { hill = await elevation(F, outer, seaFar); } catch (e) { console.warn('地形資料載入失敗,改用平地', e); } await pause();
    if (hill) hill.snow = Nature.snowline(lat) - hill.base; // 雪線,相對於落點
    const b = buildings(tb, B); b.merged = zb < 14; // 第 13 級圖磚會合併或省略小建築
    const trees = []; if (X < 1500) {
      const step = Math.max(6, inner / 75); let q = 1; const rnd = () => (q = q * 16807 % 2147483647) / 2147483647;
      for (let x = -inner; x < inner; x += step) for (let z = -inner; z < inner; z += step) {
        const px = x + rnd() * step, pz = z + rnd() * step, u = rnd(), s = rnd(); if (mask(px, pz, 1) > 200 ? u < .8 : mask(px, pz, 2) > 200 && u < .12) trees.push([px, pz, .7 + .6 * s]);
      }
      if (trees.length > 4000) { trees.sort((a, b) => Math.hypot(a[0], a[1]) - Math.hypot(b[0], b[1])); trees.length = 4000; }
    }
    const w = mask(0, 0, 0);
    const sea = [seaNear, seaFar], lake = Nature.basin({ sea, inner, outer });
    const m = { inner, outer, sea, hill, dams: damLines(ti, inner * .9) }; await pause(); const dam = Works.dam(m);
    // 水庫洩空時露出湖底,標記在落點所在的湖以外
    if (dam && !lake) for (let i = 0; i < GRID * GRID; i++) if (dam.seen[i]) seaNear[i * 4 + 3] = 255;
    return { dam, bridges: X < 1500 ? Works.bridges(bridgeLines(tb), hill ? hill.H : () => 0, (x, z) => mask(x, z, 0) > 90) : null, lat, lon, X, tiles: [ti, to], near, far, inner, outer, b, B, trees, props: X < 1100 ? street(roadLines(tb), Math.min(B, 2.2 * X)) : null, mask, hill, sea, lake, water: w > 200, river: w > 90 && w <= 200, toXZ: F.toXZ };
  }
  // 半徑 half 公尺內的高度,含海底;沒有抹平。給湧浪用,傳回 (x, z) → 公尺,沒有資料的地方為 NaN
  async function seabed(lat, lon, half) {
    const F = frame(lat, lon), z = clamp(Math.round(Math.log2(F.size(0) * 1.6 / (2 * half))), 0, 12), list = F.cover(z, half), data = await Promise.all(list.map(t => demTile(z, t.x, t.y))); if (!data.some(Boolean)) return null;
    const at = new Map(list.map((t, i) => [t.x + ',' + t.y, data[i]])), o = list[0], px = o.w / 256;
    return (x, z2) => { const u = (x - o.ox) / px, v = (z2 - o.oz) / px, i = Math.floor(u / 256), j = Math.floor(v / 256), d = at.get((o.x + i) + ',' + (o.y + j)); if (!d) return NaN; const c = (clamp(Math.floor(v) - j * 256, 0, 255) * 256 + clamp(Math.floor(u) - i * 256, 0, 255)) * 4; return d[c] * 256 + d[c + 1] + d[c + 2] / 256 - 32768; };
  }
  return { seabed, load, photo, decode, frame, scope, drawScope, extrude, street };
})();
