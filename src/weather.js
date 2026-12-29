// 現場天氣:讀落點附近的天氣預報,換成雲量、雨雪、霧與風;讀不到時用晴天代替
const Weather = (() => {
  const T = THREE, clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), URL_ = 'https://api.met.no/weatherapi/locationforecast/2.0/complete';
  // low、mid、high:三層雲量;wet:雨雪的強弱(0–1);white:積雪的程度;rh:相對溼度(%);wind:公尺/秒;from:風從哪裡吹來(度,從北順時針)
  const base = { cloud: .25, low: .3, mid: .3, high: .3, fog: 0, wet: 0, snow: false, white: 0, rh: 50, wind: 5.2, from: 300.3 };
  const PRESET = {
    clear: base,
    cloudy: { ...base, cloud: 1, low: .9, mid: .9, high: .6, rh: 70 },
    rain: { ...base, cloud: 1, low: 1, mid: 1, high: .8, wet: .7, rh: 95, wind: 8 },
    snow: { ...base, cloud: 1, low: 1, mid: .9, high: .6, wet: .7, snow: true, white: .85, rh: 90, wind: 4 },
    fog: { ...base, cloud: .9, low: .9, mid: .3, fog: 1, rh: 98, wind: 1.5 }
  };
  // 取離現在最近的一筆預報。小時雨量只有近期才有,之後改用六小時的平均
  function read(j, now) {
    const list = j.properties.timeseries; let e = list[0]; for (const q of list) if (Math.abs(Date.parse(q.time) - now) < Math.abs(Date.parse(e.time) - now)) e = q;
    const d = e.data.instant.details, n = e.data.next_1_hours || e.data.next_6_hours, mm = (n?.details?.precipitation_amount || 0) / (e.data.next_1_hours ? 1 : 6), sym = n?.summary?.symbol_code || '', p = k => clamp((d[k] || 0) / 100), temp = d.air_temperature;
    const snow = /snow/.test(sym) || !/rain|sleet/.test(sym) && temp < 0, wet = mm >= .05 ? clamp(.25 + .3 * Math.sqrt(mm)) : 0;
    if (![temp, d.wind_speed, d.wind_from_direction, d.cloud_area_fraction].every(Number.isFinite)) throw Error('天氣資料不完整');
    return { cloud: p('cloud_area_fraction'), low: p('cloud_area_fraction_low'), mid: p('cloud_area_fraction_medium'), high: p('cloud_area_fraction_high'), fog: p('fog_area_fraction'), wet, mm, snow, white: wet && snow && temp < 1 ? clamp(.4 + mm * .4) : 0, thunder: /thunder/.test(sym), temp, rh: Number.isFinite(d.relative_humidity) ? d.relative_humidity : 60, wind: d.wind_speed, from: d.wind_from_direction };
  }
  // 位置只取到小數第一位(約 10 公里),和全球預報的格距相近,也不必送出精確的落點
  const kept = new Map(), key = (lat, lon) => lat.toFixed(1) + ',' + lon.toFixed(1);
  async function load(lat, lon) {
    const k = key(lat, lon), old = kept.get(k); if (old && Date.now() - old.at < 18e5) return old.w;
    const [a, b] = k.split(','), r = await fetch(`${URL_}?lat=${+a}&lon=${+b}`, { signal: AbortSignal.timeout?.(12e3) }); if (!r.ok) throw Error('HTTP ' + r.status);
    const w = read(await r.json(), Date.now()); kept.set(k, { at: Date.now(), w }); return w;
  }
  // 天空的明暗:雲越厚,陽光越弱、天色越灰
  function tone(L, w) {
    const c = clamp((Math.max(w.low, w.mid) - .3) / .7) * .92 + .08 * clamp((w.high - .3) / .7), f = Math.max(w.fog, w.wet * .45), gray = (a, k) => { const m = a[0] * .3 + a[1] * .5 + a[2] * .2; return a.map((v, i) => v + (m * [.97, 1, 1.04][i] - v) * k); }, dim = (a, k) => a.map(v => v * k);
    const hor = dim(gray(L.hor, c * .9), 1 - (.12 + .16 * w.wet) * c), zen = gray(L.zen, c * .9).map((v, i) => v + (hor[i] * .84 - v) * Math.max(c * .85, f * .9));
    return { ...L, cover: w.cloud, veil: Math.max(c, f), haze: f, power: L.power * (1 - .85 * Math.max(c, w.fog * .8)), fill: L.fill * (1 + .55 * c), fillColor: gray(L.fillColor, c * .6), hor, zen, lit: dim(gray(L.lit, c * .7), 1 - .2 * c), shade: dim(gray(L.shade, c * .7), 1 - .1 * c) };
  }
  // 落下的雨絲與雪花:跟著鏡頭走的一個方塊,在著色器裡循環
  function Drops(scene) {
    const N = 2600, BOX = 'vec3(150.,95.,150.)', seed = new Float32Array(N * 6), end = new Float32Array(N * 2); for (let i = 0; i < N; i++) { const s = [Math.random(), Math.random(), Math.random()]; seed.set([...s, ...s], i * 6); end[i * 2 + 1] = 1; }
    const U = { t: { value: 0 }, vel: { value: new T.Vector3() }, mid: { value: new T.Vector3() }, tone: { value: new T.Vector3(1, 1, 1) }, a: { value: 0 }, px: { value: 1 } };
    const at = `attribute float end;uniform float t,px;uniform vec3 vel,mid;varying float vA;vec3 spot(){vec3 B=${BOX};return mid+(fract(position+(vel*t-mid)/B)-.5)*B;}`, fade = 'vA=smoothstep(8.,26.,-m.z)*smoothstep(130.,60.,-m.z);gl_Position=projectionMatrix*m;';
    const mk = (Kind, step, vs, fs) => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(step === 1 ? seed : seed.filter((_, i) => i % 6 < 3), 3)); g.setAttribute('end', new T.BufferAttribute(step === 1 ? end : new Float32Array(N), 1)); const o = new Kind(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: U, vertexShader: at + vs, fragmentShader: fs })); o.frustumCulled = false; o.renderOrder = 6; o.visible = false; scene.add(o); return o; };
    const rain = mk(T.LineSegments, 1, `void main(){vec4 m=viewMatrix*vec4(spot()-vel*.045*end,1.);${fade}vA*=1.-.75*end;}`, 'uniform vec3 tone;uniform float a;varying float vA;void main(){gl_FragColor=vec4(tone,vA*a);}');
    const snow = mk(T.Points, 2, `void main(){vec3 p=spot();p.xz+=vec2(sin(t*1.3+position.x*40.),cos(t*1.1+position.z*40.))*1.2;vec4 m=viewMatrix*vec4(p,1.);${fade}gl_PointSize=px*(.5+.7*fract(position.x*91.))/-m.z;}`, 'uniform vec3 tone;uniform float a;varying float vA;void main(){float r=length(gl_PointCoord-.5);gl_FragColor=vec4(tone,smoothstep(.5,.15,r)*vA*a);}');
    const f = new T.Vector3(), many = 2600;
    return { update(w, cam, now, L, share, wind) {
      rain.visible = w.wet > 0 && !w.snow; snow.visible = w.wet > 0 && w.snow; if (!w.wet) return;
      const n = Math.round(many * share * (.3 + .7 * w.wet)); rain.geometry.setDrawRange(0, n * 2); snow.geometry.setDrawRange(0, n);
      cam.getWorldDirection(f); U.mid.value.copy(cam.position).addScaledVector(f, 72); U.t.value = now % 600; U.a.value = w.snow ? .9 : .7; U.px.value = innerHeight * Math.min(2, devicePixelRatio) * .9;
      U.vel.value.set(wind.x * wind.k * (w.snow ? 9 : 22), w.snow ? -9 : -105, wind.z * wind.k * (w.snow ? 9 : 22)); U.tone.value.set(...L.lit).multiplyScalar(w.snow ? .97 : .85);
    } };
  }
  // 風的方向與強弱,煙塵、火勢和落塵共用。x 向東、z 向南
  const wind = { x: .863, z: .505, k: 1 };
  function blow(w) { const a = w.from * Math.PI / 180; wind.x = -Math.sin(a); wind.z = Math.cos(a); wind.k = clamp(.3 + w.wind / 7.4, .3, 1.8); }
  return { PRESET, load, key, tone, Drops, wind, blow };
})();
