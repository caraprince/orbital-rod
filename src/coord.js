// 讀懂各種座標寫法:24°47'15.4"N 120°59'51.3"E(Google 地圖)、24.78761, 120.99758、北緯24度47分 東經120度59分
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
  const format = (lat, lon) => `${+lat.toFixed(5)}, ${+lon.toFixed(5)}`;
  return { parse, format };
})();
