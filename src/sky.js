// 天光:依落點與時間算出太陽位置,再換成日夜的光線與天空顏色
const Sky = (() => {
  const T = THREE, rad = Math.PI / 180, clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), smooth = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
  const mix3 = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
  // 太陽高度角與方位角(度,從北順時針),time 為當地太陽時(小時)。誤差約 0.01 度
  function sun(lat, lon, ms) {
    const d = ms / 864e5 - 10957.5, g = (357.529 + .98560028 * d) * rad, L = (280.459 + .98564736 * d + 1.915 * Math.sin(g) + .02 * Math.sin(2 * g)) * rad, e = (23.439 - 3.6e-7 * d) * rad;
    const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)), dec = Math.asin(Math.sin(e) * Math.sin(L)), H = ((18.697374558 + 24.06570982441908 * d) * 15 + lon) * rad - ra, p = lat * rad;
    const time = ((H / rad / 15 + 12) % 24 + 24) % 24;
    return { el: Math.asin(Math.sin(p) * Math.sin(dec) + Math.cos(p) * Math.cos(dec) * Math.cos(H)) / rad, az: (Math.atan2(-Math.sin(H), Math.tan(dec) * Math.cos(p) - Math.sin(p) * Math.cos(H)) / rad + 360) % 360, time };
  }
  const PRESET = { day: { el: 48, az: 235 }, dusk: { el: 4, az: 268 }, night: { el: -35, az: 0 } };
  // 場景座標:x 向東、z 向南、y 向上
  const dir = (el, az) => new T.Vector3(Math.sin(az * rad) * Math.cos(el * rad), Math.sin(el * rad), -Math.cos(az * rad) * Math.cos(el * rad));
  // 由太陽高度角換成顏色;hor、zen 是螢幕顏色,lit、shade 是煙霧亮面與暗面的倍率
  function at({ el, az }) {
    const day = smooth(-7, 9, el), dusk = Math.exp(-(((el - 1) / 7) ** 2)), low = 1 - smooth(3, 28, el), up = el > -3;
    return {
      day, dusk, night: 1 - day, sun: dir(el, az), up,
      // 太陽下山後改由月光照明;太低時稍微抬高,影子才不會長到畫面外
      dir: up ? dir(Math.max(el, 15), az) : dir(42, 215),
      color: up ? mix3([1, .93, .82], [1, .52, .24], low) : [.5, .64, 1], power: up ? (.45 + .67 * smooth(-3, 9, el)) * (1 + .8 * low) : .3,
      fill: .2 + .28 * day, fillColor: mix3(mix3([.42, .55, 1], [.9, .94, 1], day), [.72, .7, .95], dusk * .7),
      hor: mix3(mix3([.05, .07, .13], [.76, .83, .88], day), [.93, .6, .4], dusk * .8), zen: mix3(mix3([.008, .014, .04], [.33, .53, .78], day), [.25, .29, .47], dusk * .7),
      lit: mix3(mix3([.36, .42, .58], [1, 1, 1], day), [1.02, .68, .48], dusk * .8), shade: mix3(mix3([.2, .25, .38], [1, 1, 1], day), [.62, .55, .62], dusk * .8),
      lamps: 1 - smooth(-4, 5, el)
    };
  }
  // 現場的天空:地平線到天頂的漸層、太陽與星星;murk 為撞擊後的塵霾
  function dome() {
    const U = { inv: { value: new T.Matrix4() }, wm: { value: new T.Matrix4() }, hor: { value: new T.Vector3() }, zen: { value: new T.Vector3() }, sunD: { value: new T.Vector3(0, 1, 0) }, sunC: { value: new T.Vector3() }, night: { value: 0 }, murk: { value: 0 }, cover: { value: .25 }, veil: { value: 0 } };
    const m = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({
      depthTest: false, depthWrite: false, uniforms: U,
      vertexShader: 'uniform mat4 inv,wm;varying vec3 d;void main(){vec4 v=inv*vec4(position.xy,1.,1.);d=mat3(wm)*(v.xyz/v.w);gl_Position=vec4(position.xy,.999,1.);}',
      fragmentShader: `${Effects.NOISE}uniform vec3 hor,zen,sunD,sunC;uniform float night,murk,cover,veil;varying vec3 d;
void main(){vec3 n=normalize(d);float e=max(n.y,0.),s=max(dot(n,sunD),0.);vec3 c=mix(zen,hor,exp(-e*4.2));
float lo_=.66-.64*cover,cl=smoothstep(lo_,lo_+.28,fbm(n.xz/(e+.12)*1.6+4.))*smoothstep(.02,.16,e);c=mix(c,mix(hor,vec3(1.),.35*(1.-night)*(1.-veil)),cl*.45*(1.-.35*veil));
c+=sunC*(1.-veil)*(pow(s,6.)*.22+pow(s,60.)*.35+smoothstep(.9994,.9998,s)*(1.-murk))*(1.-.7*murk);
vec2 q=n.xz/(1.+n.y)*150.;c+=step(.992,hs(floor(q)+7.))*smoothstep(.45,.1,length(fract(q)-.5))*night*smoothstep(.03,.2,e)*(1.-cl)*(1.-murk)*(1.-veil);
gl_FragColor=vec4(c,1.);}`
    }));
    m.frustumCulled = false; m.renderOrder = -10; return { mesh: m, U };
  }
  return { sun, at, dome, PRESET };
})();
