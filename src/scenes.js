// 三個 3D 場景:地球儀、墜落追蹤鏡頭、撞擊現場
const Scenes = (() => {
  const T = THREE, tr = I18n.t;
  if (T.ColorManagement) { T.ColorManagement.legacyMode = false; T.ColorManagement.enabled = true; }
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), mix = (a, b, k) => a + (b - a) * k;
  const ease = k => k * k * (3 - 2 * k);
  const vec = (lat, lon, r = 1) => {
    const p = (90 - lat) * Math.PI / 180, t = (lon + 180) * Math.PI / 180;
    return new T.Vector3(-r * Math.sin(p) * Math.cos(t), r * Math.cos(p), r * Math.sin(p) * Math.sin(t));
  };
  const toLatLon = v => {
    const n = v.clone().normalize();
    let lon = Math.atan2(n.z, -n.x) * 180 / Math.PI - 180; if (lon < -180) lon += 360;
    return [90 - Math.acos(clamp(n.y, -1, 1)) * 180 / Math.PI, lon];
  };
  function dot(stops) {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    stops.forEach(([o, col]) => r.addColorStop(o, col)); g.fillStyle = r; g.fillRect(0, 0, 128, 128);
    return new T.CanvasTexture(c);
  }
  const glow = dot([[0, 'rgba(255,255,255,1)'], [.25, 'rgba(255,225,190,.8)'], [.6, 'rgba(255,90,40,.18)'], [1, 'rgba(255,60,20,0)']]);

  // ---------- 地球儀 ----------
  function Globe(tex, relief, world) {
    const scene = new T.Scene(), cam = new T.PerspectiveCamera(40, 1, .005, 200);
    const cur = { lat: 18, lon: 118, dist: 3.4 };
    const earth = new T.Mesh(new T.SphereGeometry(1, 128, 96),
      new T.MeshStandardMaterial({ map: tex, bumpMap: relief, bumpScale: .012, roughness: .85, metalness: 0 }));
    scene.add(earth, new T.AmbientLight(0xffffff, .35));
    const sun = new T.DirectionalLight(0xfff4e4, 1.9); scene.add(sun);
    // 大氣邊緣光
    scene.add(new T.Mesh(new T.SphereGeometry(1.045, 96, 64), new T.ShaderMaterial({
      side: T.BackSide, transparent: true, blending: T.AdditiveBlending, depthWrite: false,
      vertexShader: 'varying vec3 n,p;void main(){n=normalize(normalMatrix*normal);vec4 m=modelViewMatrix*vec4(position,1.);p=normalize(m.xyz);gl_Position=projectionMatrix*m;}',
      fragmentShader: 'varying vec3 n,p;void main(){float d=clamp(dot(n,p),0.,1.);gl_FragColor=vec4(.3,.6,1.,pow(d*3.2,2.2)*.75);}'
    })));
    const pts = [];
    for (const c of world) for (const poly of c.p) for (const r of poly)
      for (let i = 0; i + 3 < r.length; i += 2) {
        if (Math.abs(r[i] - r[i + 2]) > 90 || r[i + 1] < -89) continue;
        const a = vec(r[i + 1], r[i], 1.0012), b = vec(r[i + 3], r[i + 2], 1.0012);
        pts.push(a.x, a.y, a.z, b.x, b.y, b.z);
      }
    const bg = new T.BufferGeometry(); bg.setAttribute('position', new T.Float32BufferAttribute(pts, 3));
    scene.add(new T.LineSegments(bg, new T.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: .3 })));
    const st = [], sc = [];
    for (let i = 0; i < 2600; i++) {
      const v = new T.Vector3().randomDirection().multiplyScalar(90); st.push(v.x, v.y, v.z);
      const b = .25 + .75 * Math.random() ** 4; sc.push(b, b, b);
    }
    const sg = new T.BufferGeometry(); sg.setAttribute('position', new T.Float32BufferAttribute(st, 3)); sg.setAttribute('color', new T.Float32BufferAttribute(sc, 3));
    scene.add(new T.Points(sg, new T.PointsMaterial({ size: 1.6, sizeAttenuation: false, vertexColors: true })));
    // 落點標記
    const pin = new T.Group(), hot = new T.MeshBasicMaterial({ color: 0xff3b1f, side: T.DoubleSide });
    pin.add(new T.Mesh(new T.RingGeometry(.02, .025, 48), hot), new T.Mesh(new T.CircleGeometry(.005, 24), hot)); scene.add(pin);
    const pulse = new T.Mesh(new T.RingGeometry(.9, 1, 64), new T.MeshBasicMaterial({ color: 0xff3b1f, side: T.DoubleSide, transparent: true })); scene.add(pulse);
    const rings = new T.Group(); scene.add(rings);
    // 墜落路徑
    const lineG = new T.BufferGeometry(); lineG.setAttribute('position', new T.Float32BufferAttribute(new Float32Array(6), 3));
    const line = new T.Line(lineG, new T.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: .45 }));
    const trailG = lineG.clone(), trail = new T.Line(trailG, new T.LineBasicMaterial({ color: 0xff6a3c }));
    const head = new T.Sprite(new T.SpriteMaterial({ map: glow, sizeAttenuation: false, blending: T.AdditiveBlending, depthWrite: false })); head.scale.setScalar(.05);
    [line, trail, head].forEach(o => { o.visible = false; o.frustumCulled = false; scene.add(o); });
    let n = vec(23.7, 121), drop = null, fly = null;
    const seg = (g, a, b) => { const p = g.attributes.position; p.setXYZ(0, a.x, a.y, a.z); p.setXYZ(1, b.x, b.y, b.z); p.needsUpdate = true; };
    return {
      scene, cam, cur, earth,
      target(lat, lon, go) {
        n = vec(lat, lon);
        if (go) { let d = lon - cur.lon; d -= 360 * Math.round(d / 360); fly = { a: { ...cur }, b: { lat: clamp(lat, -89.9, 89.9), lon: cur.lon + d, dist: Math.min(cur.dist, 3) }, k: 0 }; }
      },
      setRings(list) {
        rings.children.forEach(m => { m.geometry.dispose(); m.material.dispose(); }); rings.clear();
        list.forEach(([r, c]) => { const R = r / Physics.RE; rings.add(new T.Mesh(new T.RingGeometry(R * .93, R, 64), new T.MeshBasicMaterial({ color: c, side: T.DoubleSide, depthTest: false }))); });
      },
      stopFly() { fly = null; },
      // alt、h0 以地球半徑為單位;k 為鏡頭進度
      setDrop(d) { drop = d; [line, trail, head].forEach(o => o.visible = !!d); },
      update(dt, time) {
        if (fly) { fly.k = Math.min(1, fly.k + dt / .9); const e = ease(fly.k); for (const q in fly.b) cur[q] = mix(fly.a[q], fly.b[q], e); if (fly.k >= 1) fly = null; }
        const s = cam.aspect < 1 ? 1 / Math.sqrt(cam.aspect) : 1;
        if (drop) {
          const { alt, h0, k } = drop, p = n.clone().multiplyScalar(1 + alt);
          seg(lineG, n, n.clone().multiplyScalar(1 + h0)); seg(trailG, p, n.clone().multiplyScalar(1 + h0)); head.position.copy(p);
          const east = new T.Vector3(0, 1, 0).cross(n); if (east.lengthSq() < 1e-4) east.set(1, 0, 0); east.normalize();
          const side = east.clone().multiplyScalar(.85).add(n.clone().multiplyScalar(.6)).normalize();
          const want = n.clone().multiplyScalar(1 + alt * .5).add(side.multiplyScalar((.5 + alt * 1.55) * s));
          if (want.length() < 1.12) want.setLength(1.12);
          const from = vec(cur.lat, cur.lon, cur.dist * s), e = ease(clamp(k * 3));
          cam.position.lerpVectors(from, want, e); cam.up.set(0, 1, 0);
          cam.lookAt(n.clone().multiplyScalar((1 + alt * .45) * e));
        } else { cam.position.copy(vec(cur.lat, cur.lon, cur.dist * s)); cam.up.set(0, 1, 0); cam.lookAt(0, 0, 0); }
        // 標記永遠在畫面中央;投放時才固定在落點上
        const c = drop ? n : vec(cur.lat, cur.lon);
        for (const o of [pin, pulse, rings]) { o.position.copy(c).multiplyScalar(1.002); o.lookAt(c.clone().multiplyScalar(3)); }
        const d = cam.position.distanceTo(c); pin.scale.setScalar(clamp(d / 1.5, .03, 5));
        const f = (time * .6) % 1; pulse.scale.setScalar(pin.scale.x * (.025 + .05 * f)); pulse.material.opacity = 1 - f;
        const right = new T.Vector3().setFromMatrixColumn(cam.matrix, 0), up = new T.Vector3().setFromMatrixColumn(cam.matrix, 1);
        sun.position.copy(cam.position).normalize().multiplyScalar(2.2).addScaledVector(right, -1.6).addScaledVector(up, 1.1);
      }
    };
  }

  // ---------- 金屬棒外形 ----------
  function rodMesh(shape, ld, color) {
    const mat = new T.MeshStandardMaterial({ color, metalness: .75, roughness: .38, emissive: 0xff3208, emissiveIntensity: 0 });
    if (shape === 'sphere') return new T.Mesh(new T.SphereGeometry(1.9, 48, 32), mat);
    const L = 9, r = Math.max(.1, L / ld / 2), p = [];
    if (shape === 'cone') p.push([.02 * r, 0], [r, Math.min(L * .4, r * 5)]);
    else if (shape === 'round') for (let i = 0; i <= 12; i++) { const a = i / 12 * Math.PI / 2; p.push([r * Math.sin(a), r * (1 - Math.cos(a))]); }
    else p.push([0, 0], [r, 0]);
    p.push([r, L], [0, L]);
    const g = new T.LatheGeometry(p.map(q => new T.Vector2(q[0], q[1] - L / 2)), 48); return new T.Mesh(g, mat);
  }

  // ---------- 追蹤鏡頭 ----------
  function Chase() {
    const scene = new T.Scene(), cam = new T.PerspectiveCamera(42, 1, .1, 400); scene.background = new T.Color(0);
    scene.add(new T.AmbientLight(0xbfd4ff, .5)); const sun = new T.DirectionalLight(0xffffff, 2.4); sun.position.set(-5, 6, 7); scene.add(sun);
    const heat = new T.PointLight(0xff5a20, 0, 40); scene.add(heat);
    const tilt = new T.Group(); tilt.rotation.z = -.32; scene.add(tilt);
    let rod = null, spin = 0, tumble = false, bot = -4.5, rad = .3;
    const mk = c => new T.ShaderMaterial({
      transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, uniforms: { a: { value: 0 }, t: { value: 0 }, c: { value: new T.Color(c) } },
      vertexShader: 'varying vec2 u;varying vec3 n,p;void main(){u=uv;n=normalize(normalMatrix*normal);vec4 m=modelViewMatrix*vec4(position,1.);p=normalize(-m.xyz);gl_Position=projectionMatrix*m;}',
      fragmentShader: 'uniform float a,t;uniform vec3 c;varying vec2 u;varying vec3 n,p;void main(){float f=abs(dot(n,p));float w=.75+.25*sin(u.y*60.-t*40.+sin(u.x*25.)*2.);float k=pow(1.-u.y,1.6)*pow(f,1.4)*w*a;gl_FragColor=vec4(mix(c,vec3(1.,.95,.85),pow(1.-u.y,6.)),k);}'
    });
    const shellP = []; for (let i = 0; i <= 40; i++) { const y = i / 40; shellP.push(new T.Vector2(y ** .38, y)); }
    const outer = new T.Mesh(new T.LatheGeometry(shellP, 48), mk(0xff4a1a)), inner = new T.Mesh(new T.LatheGeometry(shellP, 48), mk(0xffa060));
    const nose = new T.Sprite(new T.SpriteMaterial({ map: glow, blending: T.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 }));
    tilt.add(outer, inner, nose);
    const N = 260, sp = new Float32Array(N * 6), seeds = [...Array(N)].map(() => [Math.random() * 36 - 18, Math.random() * 40, -14 * Math.random() - 1 + (Math.random() < .2 ? 6 : 0)]);
    const sg = new T.BufferGeometry(); sg.setAttribute('position', new T.BufferAttribute(sp, 3));
    const lines = new T.LineSegments(sg, new T.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0 })); lines.frustumCulled = false; tilt.add(lines);
    const space = new T.Color(0x05070b), high = new T.Color(0x12305f), low = new T.Color(0x86aecb);
    return {
      scene, cam,
      setRod(shape, ld, tb, color) {
        if (rod) { tilt.remove(rod); rod.geometry.dispose(); rod.material.dispose(); }
        rod = rodMesh(shape, ld, color); tilt.add(rod); tumble = tb; spin = 0;
        const ball = shape === 'sphere'; bot = ball ? -1.9 : tumble ? -2.5 : -4.5; rad = ball ? 1.9 : tumble ? 3 : Math.max(.1, 4.5 / ld);
      },
      update(dt, time, h, v, q) {
        const s = cam.aspect < 1 ? 1.35 : 1; cam.position.set(3 * s, -3.5, 17 * s); cam.lookAt(-.6, -1.6, 0);
        const k = h / 1000;
        scene.background.copy(k > 35 ? high.clone().lerp(space, clamp((k - 35) / 60)) : low.clone().lerp(high, clamp(k / 35)));
        const a = clamp(Math.log10(Math.max(q, 1) / 2e5) / 2.2);
        if (tumble) spin += dt * 5; rod.rotation.z = tumble ? spin : 0; rod.rotation.y += dt;
        rod.material.emissiveIntensity = a * .45;
        for (const [m, w, l, g] of [[outer, 2.6, 17, .75], [inner, 1.6, 11, .9]]) {
          m.position.y = bot - .2 - rad * .12; m.scale.set(rad * w + .5, l, rad * w + .5); m.material.uniforms.a.value = a * g; m.material.uniforms.t.value = time;
        }
        nose.position.y = bot; nose.scale.setScalar((rad * 4 + 2) * (.9 + .1 * Math.sin(time * 50))); nose.material.opacity = a;
        heat.intensity = a * 5; heat.position.set(0, bot - 1, 3);
        const rate = v / 90, len = clamp(v / 1800, .1, 4);
        seeds.forEach((q, i) => { q[1] = (q[1] + rate * dt) % 40; sp.set([q[0], q[1] - 20, q[2], q[0], q[1] - 20 + len, q[2]], i * 6); });
        sg.attributes.position.needsUpdate = true; lines.material.opacity = clamp((110 - k) / 90) * .45;
      }
    };
  }

  // ---------- 撞擊現場 ----------
  function Site() {
    const scene = new T.Scene(), cam = new T.PerspectiveCamera(42, 1, .2, 3000), sky = new T.Color(0xbfc9cf);
    scene.background = sky; scene.fog = new T.Fog(sky, 260, 900);
    scene.add(new T.HemisphereLight(0xffffff, 0x8a8074, .62)); const sun = new T.DirectionalLight(0xfff0dc, .85); sun.position.set(-120, 150, 60); scene.add(sun);
    const cur = { az: .6, el: .5, dist: 270 };
    const NR = 110, NA = 120, gg = new T.BufferGeometry(), pos = new Float32Array((NR + 1) * (NA + 1) * 3), col = new Float32Array(pos.length), idx = [], rr = [];
    for (let i = 0; i < NR; i++) for (let j = 0; j < NA; j++) { const a = i * (NA + 1) + j, b = a + NA + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
    gg.setIndex(idx); gg.setAttribute('position', new T.BufferAttribute(pos, 3)); gg.setAttribute('color', new T.BufferAttribute(col, 3));
    const N = Effects.NOISE, U = { hot: { value: 0 }, wave: { value: 0 }, mapOn: { value: 0 }, near: { value: null }, far: { value: null }, half: { value: new T.Vector2(1, 1) }, zone: { value: new T.Vector4() }, ej: { value: 1 }, kk: { value: 0 }, front: { value: 0 }, uS: { value: 1 }, ex: { value: 1 }, fireK: { value: 0 }, eye: { value: new T.Vector3() }, wet: { value: 0 }, off: { value: new T.Vector2() } };
    const gMat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: T.DoubleSide });
    // 有線上地圖時,地面改用地圖貼圖,再疊上撞擊坑、噴出物與落塵。zone:坑緣、20、5、1 psi 半徑(公尺)
    gMat.onBeforeCompile = s => {
      Object.assign(s.uniforms, U);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vG;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvG=position.xz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
${N}varying vec2 vG;uniform float mapOn,ej,kk,front,uS,wet,hot,wave;uniform sampler2D near,far;uniform vec2 half_,off;uniform vec4 zone;`.replace('half_', 'halfs')).replace('#include <color_fragment>', `vec2 g=vG/uS;float r=length(g),a=atan(g.y,g.x);
if(mapOn>.5){
vec2 n=(g+off)/halfs.x,f=(g+off)/halfs.y;float en=max(abs(n.x),abs(n.y)),ef=max(abs(f.x),abs(f.y));
vec3 c=texture2D(far,vec2(.5+.5*f.x,.5-.5*f.y)).rgb;vec3 cn=texture2D(near,vec2(.5+.5*n.x,.5-.5*n.y)).rgb;
c=mix(cn,c,smoothstep(.94,1.,en));c=mix(c,vec3(.52,.57,.6),smoothstep(.8,1.,ef));
if(wet>.5&&r<zone.x)c=mix(c,vec3(.01,.06,.1),kk*.7);
diffuseColor.rgb=c;}else{
#include <color_fragment>
}
float fine=fbm(vG*.55),rough=fbm(vG*.13+3.);
if(wet<.5){vec3 c=diffuseColor.rgb;float hit=clamp((front-r)*uS/12.,0.,1.),q=r*(.6+.8*rough);
c=mix(c,vec3(.25,.205,.16)*(.7+.6*fine),hit*.55*(1.-smoothstep(zone.z*.55,zone.z*1.35,q)));
float ray=.45+.75*vn(vec2(a*7.,1.5))*(.6+.8*vn(vec2(a*23.,4.)));
c=mix(c,vec3(.2,.15,.105)*(.55+.9*fine),kk*pow(clamp(1.-(r-zone.x)/max(ej*1.4*ray-zone.x,.01),0.,1.),.6)*.92);
c=mix(c,vec3(.035,.029,.026)*(.6+.9*fine),hit*.9*(1.-smoothstep(zone.y*.35,zone.y*1.3,q))*smoothstep(zone.x*.5,zone.x*1.1,r));
if(r<zone.x)c=mix(c,vec3(.085,.056,.038)*(.45+1.1*fine),kk*.95);
c+=vec3(.5,.46,.4)*wave*exp(-pow((front-r)*uS/4.,2.));diffuseColor.rgb=c;}
else{float foam=smoothstep(.35,.85,fine*.6+rough*.5)*hot*(1.-smoothstep(zone.x*1.2,zone.x*5.,r));diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.8,.88,.92),clamp(foam*.75+wave*.8*exp(-pow((front-r)*uS/3.,2.)),0.,1.));}`).replace('#include <emissivemap_fragment>',`
if(wet<.5&&r<zone.x*1.6){float em=smoothstep(.42,.72,fbm(vG*.8+11.))*(1.-smoothstep(zone.x*.3,zone.x*1.5,r))*hot;totalEmissiveRadiance+=vec3(2.2,.42,.05)*em;}`);
      s.uniforms.halfs = U.half;
    };
    const ground = new T.Mesh(gg, gMat); ground.frustumCulled = false; scene.add(ground);
    // 建築:頂點座標為公尺,崩塌、殘牆與破窗都在著色器裡計算
    const hMat = new T.MeshStandardMaterial({ roughness: .9, flatShading: true, side: T.DoubleSide });
    hMat.onBeforeCompile = s => {
      Object.assign(s.uniforms, U);
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
attribute vec4 cen;attribute float top;varying vec4 vC;varying vec4 vP;varying vec3 vW;uniform float front,uS,ex;uniform vec4 zone;`).replace('#include <begin_vertex>', `
float r=cen.w,age=(front-r)*uS/46.,k=smoothstep(0.,1.5,age);vec3 transformed=position;transformed.y*=ex;vP=vec4(transformed,top*ex);vC=vec4(cen.zw,age,0.);
vec2 o=length(cen.xy)>.01?normalize(cen.xy):vec2(1.,0.);float h=transformed.y;
if(r<zone.x*1.05){if(front>0.)transformed=vec3(cen.x,-1.,cen.y);}
else if(r<zone.y){transformed.y*=mix(1.,.8,k);transformed.xz+=o*k*h*.16;}
else if(r<zone.z){transformed.y*=mix(1.,.93,k);transformed.xz+=o*k*min(h*(.04+.12*cen.z),5.);}
else if(r<zone.w&&age>0.)transformed.xz+=o*h*.035*sin(age*13.)*exp(-age*2.6);
vW=transformed;`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
${N}varying vec4 vC;varying vec4 vP;varying vec3 vW;uniform float front,uS,ex,fireK;uniform vec3 eye;uniform vec4 zone;`).replace('#include <color_fragment>', `
// 撞擊後,擋在鏡頭與落點之間的高樓切開一個洞
if(front>0.&&vC.y>zone.z&&vP.w*uS>12.){vec3 w=vW*uS-vec3(0.,2.,0.),ray=normalize(eye);float al=dot(w,ray),off=length(w-ray*al);
vec2 px=mod(floor(gl_FragCoord.xy),2.);float see=(1.-smoothstep(20.+al*.05,22.+al*.05,off))*smoothstep(3.,5.,al);if(see>(px.x*2.+px.y*3.-4.*px.x*px.y+.5)/4.)discard;}
float r=vC.y,age=vC.z,q=max(1.,.09/uS),hitK=smoothstep(0.,.35,age),lr=length(vP.xz);
float lv=r<zone.y?3.:r<zone.z?2.:r<zone.w?1.:0.;
// 牆面方向與窗格
vec3 fn=normalize(cross(dFdx(vW),dFdy(vW)));float wall=1.-smoothstep(.4,.7,abs(fn.y));vec2 cell=vec2(dot(vP.xz,normalize(vec2(-fn.z,fn.x)+1e-5))/3.1,vP.y/ex/3.4);
vec2 fw=fwidth(cell),cf=fract(cell);float sharp=1.-smoothstep(.22,.55,max(fw.x,fw.y)),id=hs(floor(cell)+floor(vC.x*97.));
vec2 wm=smoothstep(vec2(.2,.26),vec2(.2,.26)+fw+.02,cf)*(1.-smoothstep(vec2(.8,.82)-fw-.02,vec2(.8,.82),cf));float win=wm.x*wm.y*wall*step(vP.y,vP.w-1.2*ex);
vec3 tint=mix(vec3(.86,.83,.77),mix(vec3(.72,.62,.54),vec3(.74,.77,.79),step(.5,fract(vC.x*7.3))),.55*fract(vC.x*3.7))*(.84+.16*vC.x);
vec3 col=tint*mix(1.,.9,wall*(1.-sharp));vec3 glass=mix(vec3(.2,.27,.33),vec3(.42,.52,.58),id);
float broken=lv>.5?hitK*step(id,lv>1.5?.95:.72):0.;glass=mix(glass,vec3(.02,.02,.022),broken);col=mix(col,glass,win*sharp);
if(lv>1.5){float big=vn(vP.xz/(7.*q)+vC.x*31.),small=vn(vP.xz/(1.7*q)+5.),n=big*.72+small*.28;
float f=lv>2.5?.04+.62*n*n:.3+1.05*n;f=mix(f,.03,1.-smoothstep(zone.x,zone.x*1.35,lr));float cut=mix(1.03,min(f,1.03),smoothstep(0.,1.4,age-.25*small))*vP.w;
if(vP.y>cut)discard;
float soot=fbm(vP.xz/(4.*q)+vP.y/(5.*q)),edge=1.-smoothstep(0.,1.6*q,cut-vP.y);
vec3 dirty=lv>2.5?vec3(.085,.07,.062)*(.6+1.1*soot):mix(vec3(.36,.29,.24),vec3(.09,.075,.07),smoothstep(.42,.66,soot)*(.4+.6*fireK));
col=mix(col,mix(dirty,col*dirty*2.2,.35),hitK*.93);col=mix(col,vec3(.42,.38,.33)*(.5+small),edge*hitK*.55);
if(lv<2.5)col=mix(col,vec3(.5,.1,.05),hitK*.14);}
else if(lv>.5)col=mix(col,vec3(.74,.45,.27),hitK*.22);
diffuseColor.rgb=col;`);
      s.uniforms.fireK = U.fireK; s.uniforms.eye = U.eye;
    };
    const tGeo = new T.ConeGeometry(2.6, 8, 6); tGeo.translate(0, 4.6, 0);
    const TC = { ok: new T.Color(0x54743f), burn: new T.Color(0x2b221b), down: new T.Color(0x7a6a45) }, eu = new T.Euler(), qt = new T.Quaternion(), tv = new T.Vector3(), ts = new T.Vector3();
    // 選落點時的紅色標記
    const mark = new T.Group(), mRed = new T.MeshBasicMaterial({ color: 0xff2a12, depthTest: false, transparent: true, fog: false }), mWhite = new T.MeshBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true, fog: false });
    { const cone = new T.ConeGeometry(3.1, 11, 32); cone.rotateX(Math.PI); cone.translate(0, 5.5, 0); const ball = new T.SphereGeometry(4, 32, 24); ball.translate(0, 13, 0); const eye = new T.SphereGeometry(1.7, 24, 16);
      const w = new T.Mesh(eye, mWhite); w.position.y = 13; mark.add(new T.Mesh(cone, mRed), new T.Mesh(ball, mRed), w); mark.children.forEach((m, i) => m.renderOrder = 5 + i); scene.add(mark); }
    let map = null, houses = null, trees = null;
    function paintTrees(front) {
      if (!trees) return;
      map.trees.forEach(([x, z, s], i) => {
        const r = Math.hypot(x, z), k = clamp((front - r * S) / 12), down = r < d.r5, gone = r < Math.max(d.rim * 1.05, d.r20 * .7) && front > 0;
        // 被震波推倒的樹朝外倒下
        const lay = down ? k * 1.45 : 0; eu.set(z / (r || 1) * lay, 0, -x / (r || 1) * lay); qt.setFromEuler(eu); ts.setScalar(gone ? 0 : s * S); trees.setMatrixAt(i, m4.compose(tv.set(x * S, .02, z * S), qt, ts));
        trees.setColorAt(i, cc.copy(TC.ok).lerp(r < d.r20 ? TC.burn : TC.down, down ? k : 0));
      });
      trees.instanceMatrix.needsUpdate = true; if (trees.instanceColor) trees.instanceColor.needsUpdate = true;
    }
    const cc = new T.Color();
    let fake = null, fresh = false, rings = new T.Group(), S = 1, d = null, water = false, labels = [];
    scene.add(rings);
    const shock = new T.Mesh(new T.SphereGeometry(1, 64, 24, 0, Math.PI * 2, 0, Math.PI / 2), new T.ShaderMaterial({
      transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: { a: { value: 0 } },
      vertexShader: 'varying vec3 n,p;void main(){n=normalize(normalMatrix*normal);vec4 m=modelViewMatrix*vec4(position,1.);p=normalize(-m.xyz);gl_Position=projectionMatrix*m;}',
      fragmentShader: 'uniform float a;varying vec3 n,p;void main(){float e=pow(1.-abs(dot(n,p)),3.);gl_FragColor=vec4(1.,1.,1.,(e*.8+.05)*a);}' }));
    const flash = new T.Sprite(new T.SpriteMaterial({ map: glow, blending: T.AdditiveBlending, depthWrite: false, depthTest: false, transparent: true, fog: false }));
    const streak = new T.Mesh(new T.CylinderGeometry(.7, .12, 1, 12), new T.MeshBasicMaterial({ color: 0xfff2dc, fog: false })); streak.geometry.translate(0, .5, 0);
    const fx = Effects(scene);
    // 滿版白光,以及火球照亮四周的光
    const white = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: { a: { value: 0 } }, vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: 'uniform float a;void main(){gl_FragColor=vec4(1.,.97,.9,a);}' }));
    white.frustumCulled = false; white.renderOrder = 9; const lamp = new T.PointLight(0xff8a3c, 0, 260, 1.4); scene.add(white, lamp);
    const haze = new T.Color(0xa99c8d), clear = sky.clone(); let fireK = 0, power = 1;
    scene.add(shock, flash, streak);
    const m4 = new T.Matrix4(), hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
    const height = (r, k, t) => {
      const R = d.rim * S, D = d.depth * S;
      if (water) {
        const c = r < R ? -D * (1 - (r / R) ** 2) : 0, open = Math.sin(Math.min(1, k * 1.6) * Math.PI);
        const fr = k * 260, w = r < fr ? Math.sin((fr - r) / Math.max(3, R * .5)) * D * .22 * Math.exp(-(fr - r) / (R * 1.6 + 6)) * Math.sqrt(R / Math.max(r, R)) * (1 - k * .5) : 0;
        return c * open + w * (k >= 1 ? 0 : 1);
      }
      const lip = D * .22;
      return k * (r < R ? -D + (D + lip) * (r / R) ** 2 : lip * (R / r) ** 3);
    };
    function shapeGround(k) {
      const base = new T.Color(water ? 0x2f6d86 : 0xb3ab9d), pit = new T.Color(water ? 0x174458 : 0x5c4a3c), ej = new T.Color(0x9a8871), c = new T.Color(), R = d.rim * S, E = d.ejecta * S;
      for (let i = 0; i <= NR; i++) for (let j = 0; j <= NA; j++) {
        const o = (i * (NA + 1) + j) * 3, a = j / NA * Math.PI * 2, r = rr[i];
        pos[o] = r * Math.cos(a); pos[o + 2] = r * Math.sin(a); pos[o + 1] = water && map && r > R && map.mask(pos[o] / S, pos[o + 2] / S, 0) < 90 ? 0 : height(r, k);
        c.copy(base);
        if (r < R) c.lerp(pit, k * (.55 + .45 * (1 - r / R)));
        else if (!water && r < E * 1.3) { const ray = .6 + .4 * Math.sin(a * 11 + Math.sin(a * 5) * 3); c.lerp(ej, k * clamp(1 - (r - R) / (E * 1.3 * ray - R)) ** .7 || 0); }
        col[o] = c.r; col[o + 1] = c.g; col[o + 2] = c.b;
      }
      gg.attributes.position.needsUpdate = gg.attributes.color.needsUpdate = true; gg.computeVertexNormals();
    }
    const drop3 = o => { scene.remove(o); o.dispose?.(); };
    function raise(b) {
      if (houses) { scene.remove(houses); houses.geometry.dispose(); houses = null; } if (!b.idx.length) return;
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(b.pos, 3)); g.setAttribute('cen', new T.BufferAttribute(b.cen, 4)); g.setAttribute('top', new T.BufferAttribute(b.top, 1)); g.setIndex(new T.BufferAttribute(b.idx, 1));
      houses = new T.Mesh(g, hMat); houses.frustumCulled = false; scene.add(houses);
    }
    // 換上新的地圖資料;null 代表沒有地圖,改用示意街區
    function setMap(m) {
      if (houses) { scene.remove(houses); houses.geometry.dispose(); houses = null; } fake = null; if (trees) { drop3(trees); trees.material.dispose(); trees = null; }
      U.near.value?.dispose(); U.far.value?.dispose(); U.near.value = U.far.value = null; map = m; U.mapOn.value = m ? 1 : 0; if (!m) return;
      const tx = c => { const t = new T.CanvasTexture(c); t.encoding = T.sRGBEncoding; t.anisotropy = 8; return t; };
      U.near.value = tx(m.near); U.far.value = tx(m.far); U.half.value.set(m.inner, m.outer);
      raise(m.b);
      if (m.trees.length) { trees = new T.InstancedMesh(tGeo, new T.MeshStandardMaterial({ roughness: 1, flatShading: true }), m.trees.length); trees.frustumCulled = false; scene.add(trees); }
    }
    const span = q => Math.max(q.r1, q.rim * 2.2);
    return {
      scene, cam, cur, span, quality(q) { fx.level(q); fresh = true; }, get labels() { return labels; }, info: '',
      // 選落點時平移地圖,x、z 為落點離地圖原點的公尺數
      slide(x, z) { U.off.value.set(x, z); for (const o of [houses, trees]) o?.position.set(-x * S, 0, -z * S); },
      // 找一個不會被高樓擋住落點的觀看方位
      clearView(from) {
        const homes = (map ? map.b : fake)?.homes || [], far = 300; let best = from, low = Infinity;
        for (let i = 0; i < 24; i++) {
          const az = from + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * Math.PI / 12, ux = Math.sin(az), uz = Math.cos(az); let c = i * .15;
          for (const [x, z, r, h, w] of homes) {
            if (r < d.r20 || r * S > far) continue; const f = (x * ux + z * uz) * S, side = Math.abs(x * uz - z * ux) * S - w * S; if (f < 0 || side > 26) continue;
            const over = h * S * U.ex.value - f * .42; if (over > 0) c += Math.min(over, 60) * (side > 0 ? .6 * (1 - side / 26) : 1);
          }
          if (c < low) { low = c; best = az; }
        }
        return best;
      },
      pick(x, y) { const r = new T.Raycaster(); r.setFromCamera({ x, y }, cam); const p = r.ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), 0), new T.Vector3()); return p && Math.hypot(p.x, p.z) < 650 ? [p.x / S, p.z / S] : null; },
      // m:地圖資料、'wait'(載入中)或 null(無法取得)
      build(data, isWater, ringList, m) {
        const real = m && m !== 'wait' ? m : null; if (real !== map) setMap(real);
        d = data; water = isWater; S = 100 / span(d); this.lb = null; this.ld = null;
        U.zone.value.set(d.rim, d.r20, d.r5, d.r1); U.ej.value = d.ejecta; U.uS.value = S; U.wet.value = water ? 1 : 0;
        const ex = U.ex.value = clamp(.1 / S, 1, 3); fresh = true;
        rr.length = 0; const R = d.rim * S;
        for (let i = 0; i <= NR; i++) rr.push(i <= 60 ? i / 60 * R * 1.5 : R * 1.5 * Math.pow(1400 / (R * 1.5), (i - 60) / (NR - 60)));
        const ext = 190 / S, pitch = Math.max(24, ext * 2 / 84);
        const wide = pitch >= 1000 ? (pitch / 1000).toFixed(1) + tr(' 公里') : Math.round(pitch / 10) * 10 + tr(' 公尺');
        this.info = m === 'wait' ? tr('正在載入當地地圖') : real ? (real.b.total ? tr('真實街道與建築') + (ex > 1.05 ? tr(',高度放大 {0} 倍', ex.toFixed(1)) : '') : tr('真實地圖,這一帶沒有建築資料')) : isWater ? tr('海面示意') : pitch < 60 ? tr('示意街區,每棟建築寬約 15 公尺') : tr('示意街區,每個方塊代表約 {0}見方的街廓', wide);
        if (!water && !m) {
          const n = Math.ceil(ext / pitch), list = [], w = pitch * .32;
          for (let x = -n; x <= n; x++) for (let y = -n; y <= n; y++) {
            const px = (x + .5) * pitch, pz = (y + .5) * pitch, r = Math.hypot(px, pz); if (r > ext || hash(x, y + 9) < .07) continue;
            const top = 5 + 17 * hash(x + 3, y) ** 2 + (hash(y, x) > .98 ? 22 : 0);
            list.push({ rings: [[[-w, -w], [w, -w], [w, w], [-w, w]].map(([a, b]) => new T.Vector2(px + a, pz + b))], cx: px, cy: pz, top, bot: 0, a: 4 * w * w });
          }
          fake = RealMap.extrude(list); raise(fake);
        } else if (!real && houses) { scene.remove(houses); houses.geometry.dispose(); houses = fake = null; }
        if (houses) houses.scale.setScalar(S);
        rings.children.forEach(m => { m.geometry.dispose(); m.material.dispose(); }); rings.clear();
        labels = ringList.map(([r, c, t], i) => {
          const q = r * S, m = new T.Mesh(new T.RingGeometry(Math.max(0, q - .8), q, 160), new T.MeshBasicMaterial({ color: c, side: T.DoubleSide, depthTest: false, transparent: true }));
          m.rotation.x = -Math.PI / 2; m.position.y = .3; m.renderOrder = 2; rings.add(m);
          const a = [2.5, -.95, -.15, 2.3][i]; return { t, c, p: new T.Vector3(q * Math.cos(a), 1, q * Math.sin(a)) };
        });
      },
      // t:撞擊後秒數(動畫時間);負值為撞擊前;Infinity 為最終狀態
      update(t, now = 0) {
        const end = t === Infinity, pre = t === -Infinity, sc = cam.aspect < 1 ? 1.35 : 1, e = cur.el, D = cur.dist * sc;
        if (t > 0 && fresh) {
          const homes = (map ? map.b : fake)?.homes || []; fresh = false;
          // 落地太慢就沒有火球,只有塵土
          fireK = clamp((d.v - 500) / 1500) * clamp((Math.log10(Math.max(d.tnt, 1e-6)) + 3) / 2); power = clamp((Math.log10(Math.max(d.tnt, 1e-6)) + 4) / 5, .25, 1.3);
          fx.build({ R: Math.max(5, Math.min(24, d.rim * S * 1.3)), fire: fireK, water, unit: S, r20: d.r20 * S, r5: d.r5 * S, ej: d.ejecta * S, homes: water ? [] : homes.filter(b => b[2] < d.r5).map(b => [b[0] * S, b[1] * S, b[2] * S, b[3] * S * U.ex.value, b[4] * S]) });
        }
        // 先猛烈再漸弱的地面震動
        const sh = !end && t > 0 && t < 3 ? power * (3.6 * Math.exp(-t * 2.6) + .8 * (1 - t / 3)) : 0, wob = f => Math.sin(t * f) * .6 + Math.sin(t * f * 1.73 + 1) * .4, sx = sh && sh * wob(61), sy = sh && sh * wob(83);
        cam.position.set(D * Math.cos(e) * Math.sin(cur.az) + sx, D * Math.sin(e) + sy, D * Math.cos(e) * Math.cos(cur.az)); cam.lookAt(sx * .4, (pre ? 0 : 4) + sy * .4, 0); U.eye.value.copy(cam.position); mark.visible = pre; mark.scale.setScalar(cur.dist / 270);
        const k = end ? 1 : clamp(t / (water ? 4.5 : .7)), front = end ? 1e4 : t < 0 ? 0 : t * 46;
        if (this.lk !== k || this.ld !== d) { shapeGround(end && water ? 0 : k); this.lk = k; this.ld = d; }
        if (!end || this.lf !== front || this.lb !== d) { paintTrees(front); this.lf = front; this.lb = d; }
        U.front.value = front / S; U.kk.value = k;
        rings.children.forEach((m, i) => { m.material.opacity = pre ? .75 : end ? 1 : clamp((front - labels[i].p.length()) / 10); });
        shock.visible = !end && t > 0 && front < 220; shock.scale.setScalar(Math.max(.01, front)); shock.material.uniforms.a.value = clamp(1.2 - front / 150) * power;
        const live = !end && t > 0; flash.visible = live && t < 1.6 && fireK > 0; flash.position.set(0, 5, 0); flash.scale.setScalar(60 + 300 * clamp(t * 9)); flash.material.opacity = fireK * clamp(1 - t / 1.6) ** 2;
        white.visible = live && t < .8 && fireK > 0; white.material.uniforms.a.value = fireK * (t < .05 ? 1 : Math.exp(-(t - .05) * 6) * clamp((.8 - t) * 4)) * .95;
        const flick = .85 + .15 * Math.sin(now * 13) * Math.sin(now * 7.3); lamp.position.set(0, 14 + Math.min(40, Math.max(0, t) * 12), 0); lamp.intensity = live ? fireK * (water ? .9 : 2.2) * Math.exp(-t / 1.5) : end && !water ? fireK * .25 * flick : 0;
        const murk = water || t <= 0 ? 0 : (.25 + .55 * fireK) * (end ? .75 : clamp(t / 3)); sky.copy(clear).lerp(haze, murk); scene.fog.color.copy(sky);
        U.fireK.value = fireK; U.wave.value = live ? clamp(1 - front / 130) * .8 : 0; U.hot.value = t <= 0 ? 0 : water ? (end ? 0 : clamp(t / .8) * clamp((9 - t) / 5)) : fireK * (end ? .3 : .3 + .9 * Math.exp(-t / 3));
        fx.update(t, now, cam);
        streak.visible = !pre && t < .06; const y = Math.max(0, -t / .45) * 420; streak.position.set(0, y, 0); streak.scale.set(1, 160, 1);
      }
    };
  }
  return { Globe, Chase, Site, clamp, mix };
})();
