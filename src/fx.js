// 撞擊特效:火球與塵雲、崩塌揚塵、火焰濃煙、飛散碎片。位置都由時間直接算出,可以停格也可以跳到結尾
const Effects = (() => {
  const T = THREE, clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), mix = (a, b, k) => a + (b - a) * k, TAU = Math.PI * 2;
  const smooth = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
  // 畫質:粒子與碎片的比例、畫面解析度上限
  const LEVEL = { high: { p: 1, d: 1, fires: 16, dpr: 2, shadow: 2048 }, mid: { p: .6, d: .5, fires: 10, dpr: 1.5, shadow: 1024 }, low: { p: .3, d: .2, fires: 5, dpr: 1, shadow: 0 } };
  const NOISE = `float hs(vec2 p){p=fract(p*vec2(.1031,.1137));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hs(i),hs(i+vec2(1.,0.)),f.x),mix(hs(i+vec2(0.,1.)),hs(i+vec2(1.,1.)),f.x),f.y);}
float fbm(vec2 p){return vn(p)*.55+vn(p*2.3+7.)*.3+vn(p*5.1+19.)*.15;}`;

  // 2×2 種煙團:rg 為法線、b 為細節、a 為濃度
  function puffs() {
    const n = 128, W = n * 2, data = new Uint8Array(W * W * 4), h = new Float32Array(n * n), soft = new Float32Array(n * n), perm = [...Array(4096)].map(Math.random);
    const val = (x, y) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g), P = (a, b) => perm[(a & 63) + (b & 63) * 64]; return mix(mix(P(i, j), P(i + 1, j), u), mix(P(i, j + 1), P(i + 1, j + 1), u), v); };
    const fb = (x, y) => val(x, y) * .5 + val(x * 2.1 + 5, y * 2.1) * .27 + val(x * 4.3, y * 4.3 + 9) * .15 + val(x * 8.7 + 3, y * 8.7) * .08;
    for (let q = 0; q < 4; q++) {
      const ox = q * 13.7, X = (q & 1) * n, Y = (q >> 1) * n;
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const u = (x + .5) / n * 2 - 1, v = (y + .5) / n * 2 - 1, r = Math.hypot(u, v); const dome = Math.sqrt(Math.max(0, 1 - r * r)) * .75; h[y * n + x] = dome + (fb(u * 2.6 + ox, v * 2.6 + ox) - .5) * 1.1; soft[y * n + x] = dome * .8 + (val(u * 2.2 + ox, v * 2.2 + ox) * .62 + val(u * 4.7 + ox, v * 4.7) * .26 + val(u * 9.6, v * 9.6 + ox) * .07) * 1.05; }
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const u = (x + .5) / n * 2 - 1, v = (y + .5) / n * 2 - 1, r = Math.hypot(u, v), at = (a, b) => soft[clamp(b, 0, n - 1) * n + clamp(a, 0, n - 1)], o = ((Y + y) * W + X + x) * 4;
        const gx = (at(x - 2, y) - at(x + 2, y)) * 6.5, gy = (at(x, y - 2) - at(x, y + 2)) * 6.5, l = Math.hypot(gx, gy, 1), d = h[y * n + x];
        data[o] = (gx / l * .5 + .5) * 255; data[o + 1] = (gy / l * .5 + .5) * 255; data[o + 2] = clamp(fb(u * 4 + ox + 31, v * 4)) * 255; data[o + 3] = smooth(.05, .95, d) * smooth(1, .72, r) * 255;
      }
    }
    const t = new T.DataTexture(data, W, W, T.RGBAFormat); t.magFilter = T.LinearFilter; t.minFilter = T.LinearFilter; t.needsUpdate = true; return t;
  }

  // 會發光的煙團。每格依序 begin、add、end;ground 為貼地淡出的高度
  let tex = null;
  function Sprites(scene, MAX, SUN, ground = 0) {
    const quad = new T.PlaneGeometry(2, 2), geo = new T.InstancedBufferGeometry(); geo.index = quad.index; geo.setAttribute('position', quad.attributes.position);
    const A = new Float32Array(MAX * 4), B = new Float32Array(MAX * 4), Cc = new Float32Array(MAX * 4), attr = (n, a) => { const t = new T.InstancedBufferAttribute(a, 4); t.setUsage(T.DynamicDrawUsage); geo.setAttribute(n, t); return t; };
    const at = [attr('iA', A), attr('iB', B), attr('iC', Cc)], Gd = new Float32Array(MAX), gA = new T.InstancedBufferAttribute(Gd, 1); gA.setUsage(T.DynamicDrawUsage); geo.setAttribute('iG', gA);
    const mat = new T.ShaderMaterial({
      transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor,
      uniforms: { tex: { value: tex ||= puffs() }, sun: { value: new T.Vector3() }, floor_: { value: ground }, lit: { value: new T.Vector3(1, 1, 1) }, shade: { value: new T.Vector3(1, 1, 1) } },
      // iA:位置與大小;iB:旋轉、不透明度、熱度、消散程度;iC:顏色與花樣編號;iG:腳下地面的高度
      vertexShader: `attribute vec4 iA,iB,iC;attribute float iG;varying vec2 vU,vR,vQ;varying vec4 vB,vC;varying float vY,vS;
void main(){vQ=position.xy;float c=cos(iB.x),s=sin(iB.x);vec2 q=position.xy;vR=vec2(c,s);vec4 m=viewMatrix*vec4(iA.xyz,1.);m.xy+=q*iA.w;
vec3 up=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]);vY=iA.y-iG+q.y*iA.w*up.y;vS=iA.w;
vec2 r=vec2(c*q.x+s*q.y,-s*q.x+c*q.y);float k=floor(iC.w);vU=(r*.485+.5+vec2(mod(k,2.),floor(k/2.)))*.5;vB=iB;vC=iC;gl_Position=projectionMatrix*m;}`,
      fragmentShader: `uniform sampler2D tex;uniform vec3 sun,lit,shade;uniform float floor_;varying vec2 vU,vR,vQ;varying vec4 vB,vC;varying float vY,vS;
void main(){if(dot(vQ,vQ)>1.)discard;vec4 t=texture2D(tex,vU);float d=smoothstep(vB.w,vB.w+.5,t.a)*vB.y*smoothstep(floor_,floor_+vS*.35,vY);if(d<.004)discard;
vec2 g=t.rg*2.-1.;vec3 n=vec3(vR.x*g.x-vR.y*g.y,vR.y*g.x+vR.x*g.y,0.);n.z=sqrt(max(0.,1.-dot(n.xy,n.xy)));
float l=clamp(dot(n,sun)*.55+.5,0.,1.);vec3 c=vC.rgb*mix(mix(vec3(.55,.57,.63),vec3(.8,.86,.92),step(.85,vC.r))*shade,vec3(1.12,1.07,1.)*lit,l)*(.88+.24*t.b);
float h=clamp(vB.z*(.35+1.1*t.b)*(.55+.6*t.a),0.,1.4),e=smoothstep(.05,.5,h);
vec3 f=mix(vec3(.75,.09,.01),vec3(1.,.42,.06),smoothstep(.15,.55,h));f=mix(f,vec3(1.,.86,.5),smoothstep(.5,.95,h));f=mix(f,vec3(1.,.98,.92),smoothstep(.95,1.3,h));
gl_FragColor=vec4(mix(c,f*(.9+h*.5),e)*d,d*(1.-.22*e));
#include <encodings_fragment>
}` });
    // 直接以螢幕顏色計算,不再轉換色彩空間
    mat.toneMapped = false; mat.fragmentShader = mat.fragmentShader.replace('#include <encodings_fragment>\n', '');
    const cloud = new T.Mesh(geo, mat); cloud.frustumCulled = false; cloud.renderOrder = 4; cloud.visible = false; scene.add(cloud);
    const vis = Array(MAX).fill(null).map(() => new Float32Array(13)), depth = new Float32Array(MAX), order = [], dir = new T.Vector3(); let n = 0;
    return {
      show(on) { cloud.visible = on; },
      // 日夜的亮度;dir 為光的方向
      light(L, dir) { mat.uniforms.lit.value.fromArray(L.lit); mat.uniforms.shade.value.fromArray(L.shade); if (dir) SUN.copy(dir); },
      begin(cam) { n = 0; cam.updateMatrixWorld(); cam.getWorldDirection(dir); mat.uniforms.sun.value.copy(SUN).transformDirection(cam.matrixWorldInverse); },
      add(x, y, z, size, rot, alpha, heat, er, col, k, base = 0) {
        if (n >= MAX || alpha < .004) return; const v = vis[n]; v[0] = x; v[1] = y; v[2] = z; v[3] = size; v[4] = rot; v[5] = alpha; v[6] = heat; v[7] = er; v[8] = col[0]; v[9] = col[1]; v[10] = col[2]; v[11] = k; v[12] = base; depth[n++] = x * dir.x + y * dir.y + z * dir.z;
      },
      // 由遠到近畫,煙霧才會正確重疊
      end() {
        order.length = n; for (let i = 0; i < n; i++) order[i] = i; order.sort((a, b) => depth[b] - depth[a]);
        for (let i = 0; i < n; i++) { const v = vis[order[i]], o = i * 4; for (let j = 0; j < 4; j++) { A[o + j] = v[j]; B[o + j] = v[4 + j]; Cc[o + j] = v[8 + j]; } Gd[i] = v[12]; }
        geo.instanceCount = n; at.forEach(a => { a.updateRange.count = n * 4; a.needsUpdate = true; }); gA.updateRange.count = n; gA.needsUpdate = true;
      }
    };
  }

  function make(scene) {
    const MAX = 1300, SUN = new T.Vector3(-120, 150, 60).normalize(), sprites = Sprites(scene, MAX, SUN);
    // 碎片:在著色器裡算拋物線,落地後留在原處
    const chunk = new T.BoxGeometry(1, .7, .8); { const p = chunk.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), q = Math.sin(x * 91 + y * 57 + z * 33); p.setXYZ(i, x * (1 + .35 * q), y * (1 - .3 * Math.sin(q * 9)), z * (1 + .3 * Math.cos(q * 7))); } }
    const DM = 1500, dg = new T.InstancedBufferGeometry(); dg.index = chunk.index; dg.setAttribute('position', chunk.attributes.position); dg.setAttribute('normal', chunk.attributes.normal);
    const dP = new Float32Array(DM * 4), dV = new Float32Array(DM * 4), dC = new Float32Array(DM * 4), dA = [['iP', dP], ['iV', dV], ['iK', dC]].map(([n, a]) => { const t = new T.InstancedBufferAttribute(a, 4); dg.setAttribute(n, t); return t; });
    const dL = new Float32Array(DM * 2), dG = new T.InstancedBufferAttribute(dL, 2); dg.setAttribute('iL', dG);
    const dU = { tt: { value: 0 } }, dMat = new T.MeshStandardMaterial({ roughness: .95, flatShading: true });
    dMat.onBeforeCompile = s => {
      s.uniforms.tt = dU.tt;
      // iP:起點與出發時間;iV:速度與大小;iK:顏色與熱度;iL:起點與落點的地面高度
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 iP,iV,iK;attribute vec2 iL;uniform float tt;varying vec4 vK;').replace('#include <begin_vertex>', `
float age=tt-iP.w,G=26.,tl=(iV.y+sqrt(iV.y*iV.y+2.*G*iP.y))/G,a=clamp(age,0.,tl);vec3 ax=normalize(vec3(iV.z+.3,.4,-iV.x+.2));float w=iK.x*40.+a*(4.+9.*fract(iV.x*7.3)),cw=cos(w),sw=sin(w);
vec3 q=position*iV.w;q=q*cw+cross(ax,q)*sw+ax*dot(ax,q)*(1.-cw);
vec3 transformed=q*step(0.,age)+vec3(iP.xyz+iV.xyz*a-vec3(0.,.5*G*a*a,0.));transformed.y=max(transformed.y,-.2*iV.w)+mix(iL.x,iL.y,a/tl);vK=vec4(iK.rgb,iK.w*exp(-max(age,0.)*.9));if(age<0.)transformed=vec3(0.,-50.,0.);`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vK;').replace('#include <color_fragment>', 'diffuseColor.rgb=vK.rgb;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=vec3(1.6,.42,.07)*vK.w;');
    };
    const debris = new T.Mesh(dg, dMat); debris.frustumCulled = false; debris.visible = false; scene.add(debris);

    let P = [], fires = [], lv = LEVEL.high, W = null;
    // 固定的亂數,重建後火場位置不會跳動
    let seed = 1; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;

    // o:{ R 坑緣尺度, fire 0–1, water, soil, homes:[x, z, r, 高, 半寬], r20, r5, ej, unit 一公尺的長度, ground(x, z) 地面高度 }(場景單位)
    function build(o) {
      W = o; seed = 20261224; P = []; fires = []; const n = k => Math.round(k * lv.p), add = (type, count, f) => { for (let i = 0; i < count && P.length < 2600; i++) P.push({ type, a: rnd() * TAU, u: rnd(), v: rnd(), w: rnd(), k: Math.floor(rnd() * 4), s: rnd() * TAU, ...f?.(i) }); };
      // 斜向撞擊時,飛濺多半朝飛行方向
      const turn = a => { for (let i = 0; o.skew && i < 3 && rnd() > (1 + o.skew * (Math.cos(a) * o.dir[0] + Math.sin(a) * o.dir[1])) / (1 + o.skew); i++) a = rnd() * TAU; return a; }, aimed = type => { for (const p of P) if (p.type === type) p.a = turn(p.a); };
      const hurt = o.homes.filter(b => Math.hypot(b[0], b[1]) > o.R * .8 && b[2] < o.r5), fuel = hurt.length > 30 ? hurt : [...hurt, ...o.trees.filter(b => Math.hypot(b[0], b[1]) > o.R * .8 && b[2] < o.r5)];
      if (o.water) { add('jet', n(330)); add('surge', n(170)); if (o.skew) aimed('jet'); }
      else {
        add('cap', n(250)); add('stem', n(110)); add('surge', n(150)); add('crater', n(26));
        if (hurt.length) add('fall', n(Math.min(220, 40 + hurt.length * 4)), () => { const b = hurt[Math.floor(rnd() * hurt.length)]; return { b, dx: (rnd() - .5) * 2 * b[4], dz: (rnd() - .5) * 2 * b[4] }; });
        // 起火點:受損越重越容易起火,彼此隔開
        if (o.fire > .15) for (let i = 0; i < 400 && fires.length < Math.round(lv.fires * Math.min(1, .35 + o.fire)) && fuel.length; i++) {
          const b = fuel[Math.floor(rnd() * fuel.length)]; if (rnd() > (b[2] < o.r20 ? 1 : .55) || fires.some(f => Math.hypot(f.x - b[0], f.z - b[1]) < 5)) continue;
          fires.push({ x: b[0], z: b[1], w: clamp(b[4], .8, 3.2), y: Math.min(b[3] * (b[2] < o.r20 ? .12 : .3), 6), t0: b[5] / 46 + .5 + rnd() * 1.6, big: .7 + rnd() * .6, on: -10, off: 60 + rnd() * 90 });
        }
        const each = n(13); for (const f of fires) { add('smoke', each, i => ({ f, u: (i + rnd() * .5) / each })); add('flame', Math.max(3, n(8)), () => ({ f })); }
      }
      if (!o.water) add('veil', n(150)); add('ring', n(90));
      // 水面沸騰的蒸汽;陸地撞擊時只有附近的河湖會冒
      if (o.fire > .1) { if (o.water) add('steam', n(170), i => ({ src: null, low: i % 3 === 0 })); else if (o.wet?.length) add('steam', n(70), () => ({ src: o.wet[Math.floor(rnd() * o.wet.length)] })); }
      for (const f of o.slides || []) add('slide', n(f.snow ? 34 : 30), i => ({ f, lead: i % (f.snow ? 2 : 3) === 0 }));
      if (o.bits?.length) { const k = Math.min(16, Math.max(2, n(420) / o.bits.length)); add('poof', Math.round(o.bits.length * k), i => ({ b: o.bits[i % o.bits.length] })); }
      if (o.boils?.length) add('boil', n(150), () => ({ b: o.boils[Math.floor(rnd() * o.boils.length)] }));
      let c = 0; const put = (x, y, z, t, vx, vy, vz, size, col, hot) => { if (c >= DM) return; dP.set([x, y, z, t], c * 4); dV.set([vx, vy, vz, size], c * 4); dC.set([...col, hot], c * 4); const tl = (vy + Math.sqrt(vy * vy + 52 * y)) / 26; dL[c * 2] = o.ground(x, z); dL[c * 2 + 1] = o.ground(x + vx * tl, z + vz * tl); c++; };
      if (!o.water) {
        const G = 26, unit = clamp(o.unit * 1.5, .3, 1.5), reach = clamp(o.ej * 1.4, o.R * 1.8, 95);
        for (let i = 0; i < 520 * lv.d; i++) {
          const a = turn(rnd() * TAU), fwd = o.skew * (Math.cos(a) * o.dir[0] + Math.sin(a) * o.dir[1]), el = .7 + rnd() * .6 - .25 * Math.max(0, fwd), D = (o.R * .8 + (reach - o.R * .8) * rnd() ** 1.8) * (1 + .8 * fwd), v = Math.sqrt(D * G / Math.sin(2 * el)), q = .55 + .6 * rnd(), r0 = o.R * .4 * rnd();
          put(Math.cos(a) * r0, .2, Math.sin(a) * r0, rnd() * .25, Math.cos(a) * v * Math.cos(el), v * Math.sin(el), Math.sin(a) * v * Math.cos(el), unit * (.35 + 1.1 * rnd() ** 3), [.2 * q, .155 * q, .115 * q], rnd() < .5 ? o.fire * (.4 + rnd()) : 0);
        }
        rocks(put, unit); const near = hurt.slice().sort((a, b) => a[2] - b[2]).slice(0, 260), per = near.length ? Math.min(14, 980 * lv.d / near.length) : 0;
        for (const b of near) for (let i = rnd(); i < per; i++) {
          const x = b[0] + (rnd() - .5) * 2 * b[4], z = b[1] + (rnd() - .5) * 2 * b[4], l = Math.hypot(b[0], b[1]) || 1, wreck = b[2] < o.r20, s = (wreck ? 9 : 3.5) * rnd(), q = .3 + .35 * rnd();
          put(x, b[3] * rnd(), z, b[5] / 46 + rnd() * .7, b[0] / l * s + (rnd() - .5) * 3, rnd() * (wreck ? 7 : 3), b[1] / l * s + (rnd() - .5) * 3, unit * (.4 + .9 * rnd() ** 2), rnd() < .15 ? [.3 * q, .13 * q, .09 * q] : [q, q * .94, q * .85], 0);
        }
      }
      else rocks(put, clamp(o.unit * 1.5, .3, 1.5));
      dg.instanceCount = c; dA.forEach(a => a.needsUpdate = true); dG.needsUpdate = true;
    }

    // 隨走山滾落的石塊
    function rocks(put, unit) {
      for (const f of W.slides || []) for (let i = 0; i < 26 * lv.d; i++) {
        const u = rnd() * .7, k = Math.floor(u * (f.pts.length - 2)), [x, z] = f.pts[k], [x2, z2] = f.pts[Math.min(f.pts.length - 1, k + 4)], l = Math.hypot(x2 - x, z2 - z) || 1, v = 5 + 9 * rnd(), o = (rnd() - .5) * 1.4 * f.w, q = .5 + .5 * rnd();
        put(x - (z2 - z) / l * o, .3, z + (x2 - x) / l * o, f.t0 + u * f.dur + rnd() * .5, (x2 - x) / l * v, 3 + 6 * rnd(), (z2 - z) / l * v, Math.min(unit, .9) * (.4 + 1.3 * rnd() ** 3), f.snow ? [.8, .84, .88] : [.33 * q, .27 * q, .2 * q], 0);
      }
    }
    // 災後蔓延的火場:list 為 { x, z, w, y, on, off }(分鐘)
    function spread(list) {
      P = P.filter(p => !p.f?.late); const each = Math.round(9 * lv.p) + 1;
      for (const f of list) { f.late = true; f.t0 = 0; f.big = .7 + rnd() * .6; for (let i = 0; i < each * 2; i++) P.push({ type: i < each ? 'smoke' : 'flame', a: rnd() * TAU, u: i < each ? (i + rnd() * .5) / each : rnd(), v: rnd(), w: rnd(), k: Math.floor(rnd() * 4), s: rnd() * TAU, f }); }
    }
    // 某一分鐘的火勢;smoke 為真時算餘煙,火滅了還會悶燒一陣子
    let mins = 0, wash = 0; const blaze = (f, smoke) => smooth(f.on, f.on + 6, mins) * (1 - smooth(f.off - 25, f.off + (smoke ? 70 : 0), mins));
    const DUST = [.6, .52, .42], SOOT = [.17, .155, .15], FOAM = [.9, .95, .98], EARTH = [.56, .48, .4];
    const o4 = [0, 0, 0, 0, 0, 0, 0, 0]; // x, y, z, 大小, 不透明度, 熱度, 消散, 旋轉
    let col = DUST;
    // t:撞擊後秒數;now:持續燃燒用的時鐘;傳回 false 代表看不見
    function place(p, t, now, end) {
      const R = W.R, F = W.fire, ca = Math.cos(p.a), sa = Math.sin(p.a), fade = 1 - smooth(5, 9.3, t), { x: ux, z: uz, k: gust } = Weather.wind, wx = ux * gust, wz = uz * gust; const K = W.skew, dx = W.dir[0] * K, dz = W.dir[1] * K, front = 1 + ca * dx + sa * dz; let x, y, z, s, al, h = 0, er = .02, rot = p.s;
      const H = Math.min(82, R * 5.4) * mix(.5, 1, F), g = 1 - Math.exp(-t / 2);
      switch (p.type) {
        case 'cap': { // 向外翻捲的環狀雲頂
          if (end || fade <= 0) return false;
          const th = p.v * TAU - 9 * (1 - Math.exp(-t / 4)), q = Math.sqrt(p.u), a = R * .3 + H * .21 * g, b = R * .55 * smooth(0, .25, t) + H * .15 * g, r = a + b * q * Math.cos(th), dr = .7 * Math.max(0, t - 2.5) ** 1.3;
          const f = R * 2.6 * g + .5 * dr; x = r * ca + wx * dr + dx * f; z = r * sa + wz * dr + dz * f; y = R * .35 + H * g + b * q * Math.sin(th) * .85; s = (b * .62 + R * .1) * (.7 + .6 * p.w); rot += (p.w - .5) * t * .5;
          h = F * (1.7 * Math.exp(-t / .55) + (1 - .55 * q) * 1.25 * Math.exp(-(((t - .3) / 2.5) ** 2)) * (.6 + .7 * p.w)); al = .85 * fade * smooth(0, .06, t); er = .05 + .5 * (1 - fade); col = F > .3 ? (p.w < .5 ? EARTH : [.45, .4, .37]) : DUST; break;
        }
        case 'stem': {
          if (end || fade <= 0) return false; const up = (p.u + t * .16) % 1, top = R * .3 + H * g; y = up * top; const r = R * (.55 * (1 - up) ** 2 + .22 + .1 * p.v) * (.5 + p.w), dr = .7 * Math.max(0, t - 2.5) ** 1.3 * up; rot += t * .4 * (p.v - .5);
          const f = (R * 2.6 * g + .5 * dr) * up; x = r * ca + wx * dr + dx * f; z = r * sa + wz * dr + dz * f; s = R * (.42 + .3 * p.v); al = .75 * fade * smooth(.15, .7, t) * smooth(0, .08, up) * smooth(1, .9, up); h = F * 1.1 * Math.exp(-t / 1.1) * (1 - up * .3); er = .05 + .5 * (1 - fade); col = EARTH; break;
        }
        case 'surge': { // 貼地向外湧的塵浪
          const q = 1 - Math.exp(-t * (.5 + .5 * p.u)), f2 = 1 - (W.water ? smooth(1.6, 5, t) : smooth(3.2, 8, t)); if (end || f2 <= 0) return false; const r = R * (.8 + (1.2 + 3 * p.v) * q * (.25 + .75 * front)); x = r * ca + wx * t * .4; z = r * sa + wz * t * .4; s = R * (.22 + (.5 + .4 * p.w) * q); y = s * .45 + R * .5 * p.w * q * (1 - p.v);
          al = .62 * f2 * smooth(0, .2, t); er = .45 * (1 - f2); h = W.water ? 0 : F * .7 * Math.exp(-t / .35); col = W.water ? FOAM : DUST; rot += t * .25 * (p.w - .5); break;
        }
        case 'jet': { // 水柱
          const v = R * (1 + 3.1 * p.u), f2 = 1 - smooth(3, 6, t); y = v * t * 1.5 - R * .62 * t * t * (.8 + .4 * p.v); if (end || y < 0 || f2 <= 0) return false; const r = R * (.25 + .5 * p.v + (.12 + .3 * (1 - p.u)) * t * (1 + p.w)); const f = R * 1.1 * t; x = r * ca + wx * t * .5 + dx * f; z = r * sa + wz * t * .5 + dz * f;
          s = R * (.25 + .16 * t) * (.6 + .7 * p.w); al = .7 * f2 * smooth(0, .15, t); er = clamp(.06 * t + .4 * (1 - f2)); h = F * .8 * Math.exp(-t / .16); col = FOAM; break;
        }
        case 'ring': { // 震波掃過地面揚起的塵
          const r = t * 46 * (.93 + .07 * p.v); if (end || r > 165) return false; x = r * ca; z = r * sa; s = 2.5 + 5 * p.w + r * .02; y = s * (.3 + .4 * p.u); al = .42 * (1 - r / 165) * smooth(0, 12, r); col = W.water ? FOAM : DUST; er = .1; break;
        }
        case 'fall': { // 建築崩塌的揚塵
          const [bx, bz, , bh, , br] = p.b, q = t - br / 46 - p.u * .5; if (end || q < 0 || q > 6.5) return false; const g2 = 1 - Math.exp(-q * 1.1), l = Math.hypot(bx, bz) || 1; x = bx + p.dx + (bx / l * 5 + wx * q * .8) * g2; z = bz + p.dz + (bz / l * 5 + wz * q * .8) * g2;
          s = clamp(bh * .28, 1.2, 5) * (.5 + 1.5 * g2) * (.7 + .6 * p.w); y = s * .4 + bh * .5 * p.v * (1 - g2 * .5) + q * .5; al = .6 * smooth(0, .2, q) * (1 - smooth(2.2, 6.5, q)); er = .5 * smooth(2, 6.5, q); col = [.66, .61, .54]; rot += q * .3 * (p.w - .5); break;
        }
        case 'veil': { // 災後順風飄散的塵雲
          if (!end || mins <= 0) return false; const d = 2.6 * mins ** .86, k = Math.sqrt(p.u), rr = R * 1.3 + d * .34; x = wx * d * (.55 + .75 * p.v) + ca * rr * k; z = wz * d * (.55 + .75 * p.v) + sa * rr * k; y = H * (.25 + .85 * p.w) * Math.exp(-mins / 160) + 4 + d * .03;
          s = R * (.45 + .4 * p.v) + d * .085; al = .5 * smooth(0, 3, mins) * Math.exp(-mins / (62 - 42 * wash)) * (1 - .5 * k); er = .08 + .45 * smooth(5, 150, mins); col = [.56, .5, .43]; rot += now * .02 * (p.w - .5); break;
        }
        case 'steam': { // 沸騰的水面冒出的蒸汽,low 為貼著水面散開的霧
          const a = Math.min(1, F * 1.4) * (end ? Math.exp(-mins / (p.low ? 40 : 18)) : smooth(.7, 3.2, t)); if (a <= .01) return false; const u = (p.u + now / (p.low ? 15 : 8)) % 1, k = Math.sqrt(p.v), rr = p.src ? 1.5 : R * (p.low ? 4.2 : 1.9);
          x = (p.src ? p.src[0] : 0) + rr * k * ca + wx * (p.low ? 16 : 26) * u ** 1.4; z = (p.src ? p.src[1] : 0) + rr * k * sa + wz * (p.low ? 16 : 26) * u ** 1.4; s = p.src ? 1.4 + 5 * u : R * (p.low ? .5 + .5 * u : .4 + 1.3 * u); y = p.src ? 15 * u : p.low ? s * .35 : R * 7.5 * u ** .85;
          al = a * (p.low ? .26 : .5) * smooth(0, .14, u) * (1 - smooth(.4, 1, u)); er = .06 + .42 * u; col = FOAM; rot += u * 1.6 * (p.w - .5); break;
        }
        case 'boil': { // 液化的地面噴出的泥水
          const [bx, bz, bw] = p.b, q = t - Math.hypot(bx, bz) / 46 - 1 - 2.5 * p.w, a = end ? Math.exp(-mins / 9) : smooth(0, 1, q); if (a < .02) return false; const u = (p.u + now * (.8 + .3 * p.v)) % 1, v = (1.6 + 2.2 * bw) * a; x = bx + ca * bw * .55 * u; z = bz + sa * bw * .55 * u; y = v * 4 * u * (1 - u) * (.4 + .6 * p.v); s = bw * (.16 + .3 * u); al = .7 * a * smooth(0, .08, u) * (1 - smooth(.75, 1, u)); er = .08 + .2 * u; col = [.42, .38, .32]; break;
        }
        case 'slide': { // 走山揚起的塵土;lead 跟著土石前緣跑
          const f = p.f, q = p.lead ? t - f.t0 : t - f.t0 - p.u * f.dur; if (end || q < 0) return false; const f2 = (1 - smooth(6.4, 9.2, t)) * (p.lead ? 1 - smooth(f.dur, f.dur + 2, q) : 1 - smooth(2, 4.6, q)); if (f2 <= 0) return false;
          const v = (p.lead ? Math.min(1, q / f.dur) : p.u) * (f.pts.length - 1), i = Math.min(f.pts.length - 2, Math.floor(v)), g2 = 1 - Math.exp(-q * .9); x = mix(f.pts[i][0], f.pts[i + 1][0], v - i) + (p.v - .5) * f.w * 1.6 + wx * q; z = mix(f.pts[i][1], f.pts[i + 1][1], v - i) + (p.w - .5) * f.w * 1.6 + wz * q;
          s = clamp(f.w * .45, 1.3, 7) * (.5 + 1.1 * g2) * (.7 + .6 * p.w); y = s * .4 + q * .9 * p.v; al = .5 * f2 * smooth(0, .25, q); er = .06 + .4 * (1 - f2); col = f.snow ? [.98, .97, .95] : [.6, .51, .4]; if (f.snow) { s *= 1.5; y = s * .5 + q * (1 + 2.5 * p.v); al *= 1.25; } rot += q * .4 * (p.w - .5); break;
        }
        case 'poof': { // 碎片各自落地揚起的塵土或水花
          const [bx, bz, bw, t0, hot] = p.b, q = t - t0; h = W.water ? 0 : hot * (1.5 * Math.exp(-q / .5) + .5 * Math.exp(-(q * q) / 2.5) * p.w); if (end || q < 0 || q > 3.5) return false; const g2 = 1 - Math.exp(-q * 2.2); x = bx + ca * bw * 1.6 * g2 * p.v + wx * q * .7; z = bz + sa * bw * 1.6 * g2 * p.v + wz * q * .7; s = bw * (.5 + 1.3 * g2) * (.7 + .6 * p.w); y = s * .3 + bw * (W.water ? 4 : 2.6 + 1.6 * hot) * p.u * g2 * (W.water ? 1.6 - q * .5 : 1); if (y < 0) return false; al = .6 * smooth(0, .1, q) * (1 - smooth(1, 3.5, q)); er = .06 + .4 * smooth(.8, 3.5, q); col = W.water ? FOAM : DUST; rot += q * (p.w - .5); break;
        }
        case 'crater': {
          const a = end ? Math.exp(-mins / 70) : smooth(2.5, 6, t); if (a <= 0) return false; const u = (p.u + now / 9) % 1; x = R * .6 * p.v * ca + wx * u * u * 16; z = R * .6 * p.v * sa + wz * u * u * 16; y = u * R * 2.4; s = R * (.2 + .6 * u); al = a * (end ? .2 : .32) * smooth(0, .15, u) * (1 - smooth(.35, 1, u)); er = .1 + .4 * u; col = F > .15 ? [.4, .37, .35] : DUST; rot += u * 1.5; break;
        }
        case 'smoke': {
          const f = p.f, a = end ? blaze(f, true) : f.late ? 0 : smooth(f.t0, f.t0 + 2.5, t); if (a <= 0) return false; const u = (p.u + now / 8) % 1, tall = Math.min(1, .3 + .25 * f.w), H2 = 34 * f.big * tall; x = f.x + wx * 20 * tall * u ** 1.5 + (p.v - .5) * f.w * (1 + 2 * u); z = f.z + wz * 20 * tall * u ** 1.5 + (p.w - .5) * f.w * (1 + 2 * u); y = f.y + H2 * u ** .85 * a;
          s = f.w * f.big * (.6 + 3 * u); al = a * .62 * smooth(0, .1, u) * (1 - smooth(.4, 1, u)); er = .05 + .45 * u; h = .75 * Math.exp(-u * 26); col = SOOT; rot += u * 2 * (p.v - .5) * 3; break;
        }
        case 'flame': {
          const f = p.f, a = end ? blaze(f) : f.late ? 0 : smooth(f.t0, f.t0 + .8, t); if (a <= 0) return false; const u = (p.u + now * (.9 + .5 * p.v)) % 1; x = f.x + (p.v - .5) * f.w * 1.7 * (1 - .5 * u) + wx * u * 1.2; z = f.z + (p.w - .5) * f.w * 1.7 * (1 - .5 * u); y = f.y * .6 + f.w * f.big * (.3 + 2.1 * u);
          s = f.w * f.big * (.95 - .6 * u) * a; al = .9 * smooth(0, .12, u) * (1 - smooth(.7, 1, u)); h = .95 - .5 * u; er = .1 + .45 * u; rot += now * (p.v - .5) * 2; col = SOOT;
        }
      }
      o4[0] = x; o4[1] = y; o4[2] = z; o4[3] = s; o4[4] = al; o4[5] = h; o4[6] = er; o4[7] = rot; return al > .004;
    }
    return {
      LEVEL, build, spread, get fires() { return fires; }, burning() { return P.filter(p => p.type === 'flame' && p.k === 0).map(p => p.f).filter((f, i, a) => a.indexOf(f) === i && blaze(f) > .3); }, get max() { return Math.round(lv.fires * 2.6); }, set mins(m) { mins = m; }, set wash(w) { wash = w; }, light(L) { sprites.light(L, L.dir); }, level(name) { lv = LEVEL[name]; },
      update(t, now, cam) {
        const on = t > 0 && !!W; sprites.show(on); debris.visible = on; if (!on) return;
        const end = t === Infinity; dU.tt.value = end ? 1e3 : t; sprites.begin(cam);
        // 火球與水柱從落點升起,其餘的煙塵貼著各處的地面
        for (const p of P) if (place(p, end ? 1e3 : t, now, end)) { if (p.type === 'veil') o4[4] *= smooth(o4[3] * .7, o4[3] * 2.4, Math.hypot(o4[0] - cam.position.x, o4[1] - cam.position.y, o4[2] - cam.position.z)); const g = p.type === 'cap' || p.type === 'stem' || p.type === 'jet' ? 0 : W.ground(o4[0], o4[2]); sprites.add(o4[0], o4[1] + g, o4[2], o4[3], o4[7], o4[4], o4[5], o4[6], col, p.k, g); }
        sprites.end();
      }
    };
  }
  return Object.assign(make, { NOISE, LEVEL, smooth, Sprites });
})();
