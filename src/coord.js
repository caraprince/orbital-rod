// 讀懂各種座標寫法:24°47'15.4"N 120°59'51.3"E(Google 地圖)、24.78761, 120.99758、北緯24度47分 東經120度59分,
// 以及 Plus Code:7QP2QXQX+2X、QXQX+2X 新竹市
const Coord = (() => {
  const NUM = '([+-]?\\d+(?:\\.\\d+)?)(?:\\s*°(?:\\s*(\\d+(?:\\.\\d+)?)\\s*\'(?:\\s*(\\d+(?:\\.\\d+)?)\\s*")?)?)?';
  const PART = `(?:([NSEW])\\s*${NUM}|${NUM}\\s*([NSEW])?)`;
  const PAIR = new RegExp(`^(${PART})([\\s,;]*)${PART}$`);
  const clean = t => t.replace(/[°º˚]/g, '度').replace(/´/g, "'").replace(/[\u200b-\u200f\u202a-\u202e\ufeff]/g, '').normalize('NFKC').toUpperCase()
    .replace(/北緯|北纬/g, 'N').replace(/南緯|南纬/g, 'S').replace(/東經|东经/g, 'E').replace(/西經|西经/g, 'W')
    .replace(/度/g, '°').replace(/[‘’‛′´`分]/g, "'").replace(/[“”‟″秒]/g, '"').replace(/'\s*'/g, '"')
    .replace(/[−–—]/g, '-').replace(/、/g, ',').replace(/[()]/g, ' ').trim();

  // g 是一組比對結果:方位在前的四欄,接著方位在後的四欄
  function value(g) {
    const hemi = g[0] || g[7] || '', [d, m, s] = g[0] ? g.slice(1, 4) : g.slice(4, 7), neg = d[0] === '-';
    if (+m >= 60 || +s >= 60 || (neg && hemi) || (m && d.includes('.')) || (s && m.includes('.'))) return null;
    const v = Math.abs(d) + (+m || 0) / 60 + (+s || 0) / 3600;
    return { v: neg || hemi === 'S' || hemi === 'W' ? -v : v, axis: !hemi ? '' : 'NS'.includes(hemi) ? 'lat' : 'lon' };
  }

  // 回傳 [緯度, 經度],看不懂或超出範圍時回傳 null
  function parse(text) {
    const t = clean(text), r = PAIR.exec(t); if (!r) return null;
    let a = value(r.slice(2, 10)), b = value(r.slice(11, 19)); if (!a || !b) return null;
    if (!r[10] && /\d$/.test(r[1]) && /^[\d.]/.test(t.slice(r[1].length))) return null; // 兩個數字黏在一起,分不出來
    if (a.axis && a.axis === b.axis) return null;
    if (a.axis === 'lon' || b.axis === 'lat') [a, b] = [b, a];
    return Math.abs(a.v) <= 90 && Math.abs(b.v) <= 180 ? [a.v, b.v] : null;
  }
  // ---------- Plus Code(Open Location Code) ----------
  const AB = '23456789CFGHJMPQRVWX', CODE = new RegExp(`(?:^|[\\s,])([${AB}]{2,8}0{0,6})\\+([${AB}]{2,7})?(?=$|[\\s,])`);
  // 台灣各縣市的位置,用來補上短碼省略的前四碼
  const TOWNS = [['新北', 'New Taipei', 25.01, 121.46], ['台北', 'Taipei', 25.04, 121.55], ['基隆', 'Keelung', 25.13, 121.74], ['桃園', 'Taoyuan', 24.99, 121.3], ['新竹', 'Hsinchu', 24.8, 121], ['苗栗', 'Miaoli', 24.56, 120.82], ['台中', 'Taichung', 24.16, 120.67], ['彰化', 'Changhua', 24.05, 120.52], ['南投', 'Nantou', 23.91, 120.8], ['雲林', 'Yunlin', 23.71, 120.43], ['嘉義', 'Chiayi', 23.48, 120.45], ['台南', 'Tainan', 23.05, 120.22], ['高雄', 'Kaohsiung', 22.7, 120.35], ['屏東', 'Pingtung', 22.5, 120.55], ['宜蘭', 'Yilan', 24.7, 121.74], ['花蓮', 'Hualien', 23.95, 121.55], ['台東', 'Taitung', 22.8, 121.1], ['澎湖', 'Penghu', 23.57, 119.58], ['金門', 'Kinmen', 24.44, 118.35], ['馬祖', 'Matsu', 26.16, 119.95], ['連江', 'Lienchiang', 26.16, 119.95]];
  // 完整的碼傳回涵蓋範圍的中心
  function decode(code) {
    const c = code.replace(/[+0]/g, ''); let lat = -90, lon = -180, h = 400, w = 400; if (AB.indexOf(c[0]) > 8 || AB.indexOf(c[1]) > 17) return null;
    for (let i = 0; i < Math.min(10, c.length); i += 2) { h /= 20; w /= 20; lat += AB.indexOf(c[i]) * h; lon += AB.indexOf(c[i + 1]) * w; }
    for (let i = 10; i < c.length; i++) { const k = AB.indexOf(c[i]); h /= 5; w /= 4; lat += Math.floor(k / 4) * h; lon += k % 4 * w; }
    return [Math.min(90, lat + h / 2), lon + w / 2];
  }
  const head = (lat, lon, n) => { let y = Math.min(179.999999, Math.max(0, lat + 90)), x = ((lon + 180) % 360 + 360) % 360, k = 20, s = ''; for (let i = 0; i < n; i += 2) { s += AB[Math.floor(y / k)] + AB[Math.floor(x / k)]; y %= k; x %= k; k /= 20; } return s; };
  // ref:目前的落點;places:[名稱…, 緯度, 經度] 的清單。短碼先找附帶的地名,找不到就取最靠近目前落點的位置
  function plus(text, ref, places) {
    const t = text.replace(/[\u200b-\u200f\u202a-\u202e\ufeff]/g, '').normalize('NFKC').trim(), m = CODE.exec(t.toUpperCase()); if (!m) return null;
    const a = m[1], b = m[2] || ''; if (a.length % 2 || (a.includes('0') && (a.length < 8 || b))) return null; if (a.length === 8) return decode(a + b);
    const rest = (t.slice(0, m.index) + ' ' + t.slice(m.index + m[0].length)).replace(/臺/g, '台').toLowerCase(), hit = [...TOWNS, ...places].find(p => p.slice(0, -2).some(n => rest.includes(n.toLowerCase()))), [y, x] = hit ? hit.slice(-2) : ref;
    const n = 8 - a.length, p = decode(head(y, x, n) + a + b), size = 20 ** (2 - n / 2); if (!p) return null;
    if (p[0] - y > size / 2 && p[0] - size >= -90) p[0] -= size; else if (y - p[0] > size / 2 && p[0] + size <= 90) p[0] += size;
    if (p[1] - x > size / 2) p[1] -= size; else if (x - p[1] > size / 2) p[1] += size; if (p[1] < -180) p[1] += 360; else if (p[1] >= 180) p[1] -= 360;
    if (!hit) p.guess = true; return p;
  }
  const format = (lat, lon) => `${+lat.toFixed(5)}, ${+lon.toFixed(5)}`;
  return { parse: (t, ref = [0, 0], places = []) => plus(t, ref, places) || parse(t), format };
})();
