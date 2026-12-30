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
  function Globe(tex, relief, lights, clouds, world) {
    const scene = new T.Scene(), cam = new T.PerspectiveCamera(40, 1, .005, 200);
    const cur = { lat: 18, lon: 118, dist: 3.4 };
    const earth = Earth.build(tex, relief, lights, clouds); scene.add(earth.group);
    let sunAt = Sky.PRESET.day, fixed = false; // fixed:太陽停在天上的真實位置;否則跟著落點走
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
    const pin = new T.Group(), hot = new T.MeshBasicMaterial({ color: 0xff3b1f, side: T.DoubleSide, transparent: true });
    pin.add(new T.Mesh(new T.RingGeometry(.02, .025, 48), hot), new T.Mesh(new T.CircleGeometry(.005, 24), hot)); scene.add(pin);
    const pulse = new T.Mesh(new T.RingGeometry(.9, 1, 64), new T.MeshBasicMaterial({ color: 0xff3b1f, side: T.DoubleSide, transparent: true })); scene.add(pulse);
    const rings = new T.Group(); scene.add(rings); pin.children.forEach(o => { o.renderOrder = 4; }); pulse.renderOrder = 4;
    // 墜落路徑
    const SEG = 96, lineG = new T.BufferGeometry(); lineG.setAttribute('position', new T.Float32BufferAttribute(new Float32Array(SEG * 3 + 3), 3));
    const line = new T.Line(lineG, new T.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: .75 }));
    const trailG = lineG.clone(), trail = new T.Line(trailG, new T.LineBasicMaterial({ color: 0xff6a3c }));
    const head = new T.Sprite(new T.SpriteMaterial({ map: glow, sizeAttenuation: false, blending: T.AdditiveBlending, depthWrite: false })); head.scale.setScalar(.05);
    [line, trail, head].forEach(o => { o.visible = false; o.frustumCulled = false; o.renderOrder = 5; scene.add(o); });
    // 從太空看撞擊時的閃光與升起的塵雲
    const burst = head.clone(); burst.material = head.material.clone(); burst.material.depthTest = false; burst.visible = false; scene.add(burst);
    const dust = Effects.Sprites(scene, 300, new T.Vector3(0, 1, 0), -1e6), puff = Array.from({ length: 300 }, (_, i) => ({ a: Math.random() * Math.PI * 2, u: Math.random(), v: Math.random(), w: Math.random(), s: Math.random() * 6, k: i & 3, cap: i % 5 < 3 })); let blast = null, tone = null;
    const smooth = Effects.smooth;
    function showBlast(t) {
      const { R, water, lean = 0 } = blast, T1 = heading(blast.dir || 0), q = 1 - Math.exp(-t * .75), front = R * 1.6 * q, H = R * .6 * (1 - Math.exp(-t * .55)), flash = t < .06 ? t / .06 : Math.exp(-(t - .06) * 1.7);
      earth.hitD.copy(n); earth.hitV.set(front, R, flash, 1);
      burst.visible = true; burst.position.copy(n).multiplyScalar(1 + R * .1 + H * .4); burst.scale.setScalar(.05 + .75 * flash); burst.material.opacity = Math.min(1, flash * 1.4);
      const e = new T.Vector3(0, 1, 0).cross(n); if (e.lengthSq() < 1e-4) e.set(1, 0, 0); e.normalize(); const f = new T.Vector3().crossVectors(n, e);
      dust.light(tone, earth.sun); dust.show(true); dust.begin(cam); const col = water ? [.9, .95, .98] : [.62, .54, .45], p = new T.Vector3();
      for (const o of puff) {
        // 雲頂向外翻捲、攤平,雲柱往上收細
        let r, y, s; if (o.cap) { const b = o.v * Math.PI * 2 - t * 1.1, m = R * (.05 + .16 * q), k = Math.sqrt(o.u) * R * (.03 + .1 * q); r = m + k * Math.cos(b); y = H + k * Math.sin(b) * .55; s = R * (.05 + .1 * q) * (.7 + .6 * o.w); }
        else { const h = (o.u + t * .12) % 1; y = h * H; r = R * (.035 + .13 * (1 - h) ** 3 * q) * (.4 + o.w); s = R * (.03 + .035 * o.v + .03 * q); }
        p.copy(n).multiplyScalar(1 + y + s * .3).addScaledVector(T1, R * .3 * lean * q * (o.cap ? 1 : .6)).addScaledVector(e, r * Math.cos(o.a) + H * .12 * q).addScaledVector(f, r * Math.sin(o.a));
        dust.add(p.x, p.y, p.z, s, o.s + t * (o.w - .5) * .5, .6 * smooth(.05, .5, t), (water ? .35 : 1.5) * Math.exp(-t / (o.cap ? 1.3 : .8)) * (.6 + .6 * o.w), .04 + .3 * smooth(1.5, 6.5, t), col, o.k);
      }
      dust.end();
    }
    let n = vec(23.7, 121), drop = null, fly = null;
    // 飛行方向 bearing(從北順時針的角度)在落點處的單位向量
    const heading = b => { const east = new T.Vector3(0, 1, 0).cross(n); if (east.lengthSq() < 1e-4) east.set(1, 0, 0); east.normalize(); const north = new T.Vector3().crossVectors(n, east), r = b * Math.PI / 180; return east.multiplyScalar(Math.sin(r)).addScaledVector(north, Math.cos(r)); };
    // 離落點還有地心角 a、高度 alt(地球半徑)的位置
    const along = (T0, a, alt, v = new T.Vector3()) => v.copy(n).multiplyScalar(Math.cos(a)).addScaledVector(T0, -Math.sin(a)).multiplyScalar(1 + alt);
    // 軌道面的側面方向;right 時棒子在畫面上往右飛
    const flank = (T0, right) => { const v = new T.Vector3().crossVectors(T0, n).normalize(); return right ? v : v.negate(); };
    // 從側面看軌跡 f 的 k0 到終點,距離剛好容得下整段。turn 為繞著天頂轉的角度,tilt 為往下看的角度
    function sideView(f, k0, up, side, turn, tilt) {
      const back = side.clone().addScaledVector(up, -side.dot(up)).normalize().applyAxisAngle(up, turn).multiplyScalar(Math.cos(tilt)).addScaledVector(up, Math.sin(tilt)), X = new T.Vector3().crossVectors(up, back).normalize(), Y = new T.Vector3().crossVectors(back, X), pts = Array.from({ length: 25 }, (_, i) => { const v = new T.Vector3(); f(mix(k0, 1, i / 24), v); return v; });
      const mid = V => { const q = pts.map(p => p.dot(V)); return (Math.min(...q) + Math.max(...q)) / 2; }, cx = mid(X), cy = mid(Y), ty = Math.tan(cam.fov * Math.PI / 360) * .62, tx = Math.tan(cam.fov * Math.PI / 360) * cam.aspect * .74, z0 = n.dot(back);
      let d = .12; for (const p of pts) d = Math.max(d, p.dot(back) - z0 + Math.max(Math.abs(p.dot(X) - cx) / tx, Math.abs(p.dot(Y) - cy) / ty));
      const aim = X.multiplyScalar(cx).addScaledVector(Y, cy).addScaledVector(back, z0); return { aim, eye: aim.clone().addScaledVector(back, d), up };
    }
    const seg = (g, f, k0, k1) => { const p = g.attributes.position, v = new T.Vector3(); for (let i = 0; i <= SEG; i++) { f(mix(k0, k1, i / SEG), v); p.setXYZ(i, v.x, v.y, v.z); } p.needsUpdate = true; };
    return {
      scene, cam, cur,
      // 真實時間的太陽只算一次方向;固定光線則一直保持在畫面中央落點的同一個角度
      light(p, L, lat, lon) { sunAt = p; tone = L; fixed = lat !== undefined; if (fixed) earth.sun.copy(Earth.toward(lat, lon, p)); },
      target(lat, lon, go) {
        n = vec(lat, lon);
        if (go) { let d = lon - cur.lon; d -= 360 * Math.round(d / 360); fly = { a: { ...cur }, b: { lat: clamp(lat, -89.9, 89.9), lon: cur.lon + d, dist: Math.min(cur.dist, 3) }, k: 0 }; }
      },
      setRings(list) {
        rings.children.forEach(m => { m.geometry.dispose(); m.material.dispose(); }); rings.clear();
        list.forEach(([r, c]) => { const R = r / Physics.RE; rings.add(new T.Mesh(new T.RingGeometry(R * .93, R, 64), new T.MeshBasicMaterial({ color: c, side: T.DoubleSide, depthTest: false, transparent: true }))); rings.children.at(-1).renderOrder = 3; });
      },
      stopFly() { fly = null; },
      // at(時間比例) 傳回 { alt 高度, a 離落點的地心角 },以地球半徑與弧度為單位;now 為目前的時間比例;dir 為飛行方向;right 為在畫面上往右飛;k 為鏡頭進度
      // 從太空看的撞擊:{ t 秒數, R 顯示的影響半徑, water };null 為結束
      setBlast(b) { blast = b; if (!b) { earth.hitV.set(0, 0, 0, 0); burst.visible = false; dust.show(false); } pin.visible = pulse.visible = rings.visible = !b; },
      get lens() { return { glow: blast ? .75 : .42, lim: .8 }; },
      setDrop(d) { drop = d; [line, trail, head].forEach(o => o.visible = !!d); },
      update(dt, time, still) {
        earth.drift(still ? 0 : time);
        if (fly) { fly.k = Math.min(1, fly.k + dt / .9); const e = ease(fly.k); for (const q in fly.b) cur[q] = mix(fly.a[q], fly.b[q], e); if (fly.k >= 1) fly = null; }
        const s = cam.aspect < 1 ? 1 / Math.sqrt(cam.aspect) : 1;
        if (drop) {
          const { at, now, k } = drop, T0 = heading(drop.dir), here = at(now), { alt } = here, p = along(T0, here.a, alt), f = (q, v) => { const o = at(q); along(T0, o.a, o.alt, v); };
          seg(lineG, f, 0, 1); seg(trailG, f, 0, now); head.position.copy(p);
          // 從軌道面的正側面看,上方是當地的天頂,入射的弧線才不會被壓成直線。電影式運鏡先讓整條軌跡入鏡、慢慢繞一點,最後靠近剩下的一段
          const film = drop.film, side = flank(T0, drop.right), near = film ? ease(clamp((k - .7) / .3)) * .75 : 0, turn = film ? mix(.3, .05, clamp(k)) * (drop.right ? 1 : -1) : 0; // 往落點那一側繞,落點才不會躲到地球背面
          const to = sideView(f, now * near, along(T0, at(0).a * .5 * (1 - near), 0).normalize(), side, turn, film ? mix(.2, .3, near) : .24);
          const from = vec(cur.lat, cur.lon, cur.dist * s), e = ease(clamp(k * (film ? 4 : 3)));
          // 繞著地球外側移動,不穿過地面
          cam.position.lerpVectors(from, to.eye, e).setLength(Math.max(1.06, mix(from.length(), to.eye.length(), e))); cam.up.set(0, 1, 0).lerp(to.up, e).normalize(); cam.lookAt(to.aim.multiplyScalar(e));
        } else if (blast) {
          // 低軌道的高度斜看,上方留一點地平線
          const east = new T.Vector3(0, 1, 0).cross(n); if (east.lengthSq() < 1e-4) east.set(1, 0, 0); east.normalize(); const south = new T.Vector3().crossVectors(east, n);
          const a = blast.t * .035 - .5, away = east.clone().multiplyScalar(Math.sin(a)).addScaledVector(south, Math.cos(a)), k = 1 + .12 * Math.exp(-blast.t);
          cam.position.copy(n).multiplyScalar(Math.cos(.17 * k * s)).addScaledVector(away, Math.sin(.17 * k * s)).multiplyScalar(1 + .115 * k * s); cam.up.copy(n); cam.lookAt(n.clone().multiplyScalar(1 + blast.R * .55).addScaledVector(away, -.012));
        } else { cam.position.copy(vec(cur.lat, cur.lon, cur.dist * s)); cam.up.set(0, 1, 0); cam.lookAt(0, 0, 0); }
        // 標記永遠在畫面中央;投放時才固定在落點上
        const c = drop ? n : vec(cur.lat, cur.lon);
        for (const o of [pin, pulse, rings]) { o.position.copy(c).multiplyScalar(1.002); o.lookAt(c.clone().multiplyScalar(3)); }
        const d = cam.position.distanceTo(c); pin.scale.setScalar(clamp(d / 1.5, .03, 5));
        const f = (time * .6) % 1; pulse.scale.setScalar(pin.scale.x * (.025 + .05 * f)); pulse.material.opacity = 1 - f;
        if (blast) showBlast(blast.t);
        if (!fixed) earth.sun.copy(drop || blast ? Earth.toward(...toLatLon(n), sunAt) : Earth.toward(cur.lat, cur.lon, sunAt));
      }
    };
  }

  // ---------- 金屬棒外形 ----------
  function rodMesh(shape, ld, { color, rock, lumpy }) {
    const mat = new T.MeshStandardMaterial({ color, metalness: rock ? .05 : lumpy ? .5 : .75, roughness: rock ? .95 : lumpy ? .6 : .38 }), U = mat.userData = { heat: { value: 0 }, even: { value: 0 }, down: { value: new T.Vector3(0, -1, 0) }, span: { value: new T.Vector2(shape === 'sphere' ? -1.9 : -4.5, shape === 'sphere' ? 3.8 : 9) }, cone: { value: new T.Vector2(0, 1) }, blunt: { value: 0 } };
    // 迎風面與棒尖最熱,往後漸暗:暗紅、橘、黃白。even 為 1 時(翻滾)只看迎風面
    mat.onBeforeCompile = s => {
      Object.assign(s.uniforms, U);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform vec3 down;uniform vec2 span,cone;uniform float blunt;varying float vT,vF;varying vec2 vL;').replace('#include <begin_vertex>', `#include <begin_vertex>
// 尖頭熔成圓頭:blunt 為熔到的半徑佔棒子半徑的比例
if(blunt>0.&&cone.x>0.){float y_=position.y-span.x,c_=cone.x*blunt;if(y_<c_+.001)transformed.y=span.x+c_-.8*blunt*cone.y*sqrt(max(0.,1.-dot(position.xz,position.xz)/(blunt*blunt*cone.y*cone.y)));}
vT=(position.y-span.x)/span.y;vF=dot(normalize(mat3(modelMatrix)*normal),down);vL=vec2(atan(position.z,position.x),position.y);`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + Effects.NOISE + 'uniform float heat,even;varying float vT,vF;varying vec2 vL;').replace('#include <color_fragment>', `#include <color_fragment>
float burn=heat*mix(1.28-vT*(1.25-.45*heat)+.12*vF,.55+.6*vF,even)+(vn(vec2(vL.x*2.,vL.y*3.))-.5)*.16*heat;diffuseColor.rgb*=1.-.75*smoothstep(.0,.5,burn+.25*heat);`).replace('#include <emissivemap_fragment>', `
totalEmissiveRadiance+=mix(mix(vec3(.55,.02,0.),vec3(1.5,.24,.015),smoothstep(.2,.55,burn)),vec3(2.6,1.7,.75),smoothstep(.6,1.1,burn))*smoothstep(.08,.35,burn);`);
    };
    if (shape === 'sphere') {
      const g = new T.SphereGeometry(1.9, 48, 32), p = g.attributes.position;
      // 隕石的表面凹凸不平
      if (lumpy) { for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + .09 * Math.sin(1.3 * x + 2.1 * y + 1) * Math.cos(1.7 * z - .8 * y) + .05 * Math.sin(3.1 * x - 2.3 * z) * Math.cos(2.9 * y + 1.4 * x) + .022 * Math.sin(6.3 * y + 5.1 * x) * Math.sin(5.7 * z); p.setXYZ(i, x * k, y * k, z * k); } g.computeVertexNormals(); }
      return new T.Mesh(g, mat);
    }
    const L = 9, r = Math.max(.1, L / ld / 2), p = [];
    if (shape === 'cone') { const Lc = Math.min(L * .4, r * 5); for (let i = 0; i <= 18; i++) p.push([r * Math.max(.02, i / 18), Lc * i / 18]); U.cone.value.set(Lc, r); }
    else if (shape === 'round') for (let i = 0; i <= 12; i++) { const a = i / 12 * Math.PI / 2; p.push([r * Math.sin(a), r * (1 - Math.cos(a))]); }
    else p.push([0, 0], [r, 0]);
    p.push([r, L], [0, L]);
    const g = new T.LatheGeometry(p.map(q => new T.Vector2(q[0], q[1] - L / 2)), 48); return new T.Mesh(g, mat);
  }

  // ---------- 追蹤鏡頭 ----------
  function Chase() {
    const scene = new T.Scene(), cam = new T.PerspectiveCamera(42, 1, .1, 400), ROLL = -.32; let side = 1, cr = Math.cos(ROLL), sr = Math.sin(ROLL), cw = cr, sw = sr; // cr、sr:棒子在畫面上的傾斜;cw、sw:地平線的傾斜
    const amb = new T.AmbientLight(0xbfd4ff, .5); scene.add(amb); const SUN = new T.Vector3(-5, 6, 7).normalize(), sun = new T.DirectionalLight(0xffffff, 2.4); sun.position.set(-5, 6, 7); scene.add(sun);
    const heat = new T.PointLight(0xff5a20, 0, 40); scene.add(heat);
    const tilt = new T.Group(); tilt.rotation.z = ROLL; scene.add(tilt);
    const smooth = Effects.smooth, down = new T.Vector3(sr, -cr, 0);
    let rod = null, bits = [], chip = null, since = 0, split0 = 2, wx = Weather.PRESET.clear, La = null, Lb = null, spin = 0, tumble = false, slim = true, tail = 0, bot = -4.5, top = 4.5, rad = .3, lv = Effects.LEVEL.high, day = 1;

    // 天空、地平線與下方的地表,依高度計算
    const B = { h: { value: 1e5 }, inv: { value: new T.Matrix4() }, wm: { value: new T.Matrix4() }, land: { value: new T.Color() }, roll: { value: new T.Vector2(cr, sr) }, horD: { value: new T.Vector3() }, zenD: { value: new T.Vector3() }, lum: { value: new T.Vector3(1, 1, 1) }, city: { value: 0 }, mv: { value: 0 }, cov: { value: .3 } };
    const back = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({
      depthTest: false, depthWrite: false, uniforms: B,
      vertexShader: 'uniform mat4 inv,wm;uniform vec2 roll;varying vec3 d;void main(){vec4 v=inv*vec4(position.xy,1.,1.);vec3 w=mat3(wm)*(v.xyz/v.w);d=vec3(roll.x*w.x+roll.y*w.y,-roll.y*w.x+roll.x*w.y,w.z);gl_Position=vec4(position.xy,.999,1.);}',
      fragmentShader: `${Effects.NOISE}uniform float h,city,mv,cov;uniform vec3 land,horD,zenD,lum;varying vec3 d;
void main(){vec3 n=normalize(d);float km=h/1000.,dip=sqrt(2.*h/6.371e6),e=asin(clamp(n.y,-1.,1.))+dip,air=exp(-km/16.);
vec3 zen=mix(vec3(.012,.016,.03),mix(vec3(.05,.13,.33)*lum,zenD,smoothstep(.25,1.,air)),smoothstep(0.,.35,air)),hor=mix(vec3(.3,.55,.85)*lum,horD,air);
vec3 c=mix(zen,hor,exp(-max(e,0.)*mix(26.,3.2,air)));
vec2 s=floor(n.xy*170.);float star=step(.9965,hs(s+floor(n.z*9.)*31.))*smoothstep(.45,.1,length(fract(n.xy*170.)-.5));c+=star*(1.-smoothstep(0.,.25,air))*smoothstep(.05,.2,e);
if(e<0.){float dist=h/max(-n.y,.02);vec2 p=n.xz/max(-n.y,.02)*h+vec2(mv,0.);float cl=fbm(p/26000.+3.)*.65+fbm(p/7000.)*.35,fade=smoothstep(0.,-.12,e),lo_=.47+(.3-cov)*.6;
vec3 g=land*(.75+.5*fbm(p/3500.+9.));g=mix(g,vec3(.93,.95,.97),smoothstep(lo_,lo_+.21,cl)*.85*smoothstep(2000.,16000.,h));g*=lum;g+=vec3(1.,.68,.32)*city*smoothstep(.55,.75,fbm(p/9000.+2.))*(.25+.75*vn(p/700.))*(1.-smoothstep(lo_,lo_+.21,cl))*.55;c=mix(hor,mix(g,vec3(.5,.66,.82)*lum,clamp(dist/4.5e5,.12,.8)),fade);}
gl_FragColor=vec4(c,1.);}`
    }));
    back.frustumCulled = false; back.renderOrder = -10; scene.add(back);

    // 棒頭前方的弓形震波與往後拉長的電漿
    const mk = c => new T.ShaderMaterial({
      transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, uniforms: { a: { value: 0 }, t: { value: 0 }, c: { value: new T.Color(c) } },
      vertexShader: 'varying vec2 u;varying vec3 n,p;void main(){u=uv;n=normalize(normalMatrix*normal);vec4 m=modelViewMatrix*vec4(position,1.);p=normalize(-m.xyz);gl_Position=projectionMatrix*m;}',
      fragmentShader: Effects.NOISE + 'uniform float a,t;uniform vec3 c;varying vec2 u;varying vec3 n,p;void main(){float f=abs(dot(n,p)),y=1.-u.y;float w=fbm(vec2(abs(u.x-.5)*14.,u.y*9.-t*16.))*.8+vn(vec2(abs(u.x-.5)*46.,u.y*7.-t*24.))*.45;float k=pow(y,1.5)*pow(f,1.3)*mix(1.,w*1.5,smoothstep(0.,.25,u.y))*a+pow(y,9.)*pow(1.-f,2.)*a*.6;gl_FragColor=vec4(mix(c,vec3(1.,.95,.85),pow(y,5.)),k);}'
    });
    const shellP = []; for (let i = 0; i <= 40; i++) { const y = (i / 40) ** 2.4; shellP.push(new T.Vector2(y ** .4, y)); }
    const outer = new T.Mesh(new T.LatheGeometry(shellP, 48), mk(0xff3d14)), inner = new T.Mesh(new T.LatheGeometry(shellP, 48), mk(0xffa060));
    const nose = new T.Sprite(new T.SpriteMaterial({ map: glow, blending: T.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 }));
    tilt.add(outer, inner, nose);
    const N = 260, sp = new Float32Array(N * 6), seeds = [...Array(N)].map(() => [Math.random() * 36 - 18, Math.random() * 40, -14 * Math.random() - 1 + (Math.random() < .2 ? 6 : 0)]);
    const sg = new T.BufferGeometry(); sg.setAttribute('position', new T.BufferAttribute(sp, 3));
    const lines = new T.LineSegments(sg, new T.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0 })); lines.frustumCulled = false; tilt.add(lines);
    // 熔化甩出的火星
    const NS = 90, kp = new Float32Array(NS * 6), kc = new Float32Array(NS * 6), kg = new T.BufferGeometry(); kg.setAttribute('position', new T.BufferAttribute(kp, 3)); kg.setAttribute('color', new T.BufferAttribute(kc, 3));
    const sparks = new T.LineSegments(kg, new T.LineBasicMaterial({ vertexColors: true, transparent: true, blending: T.AdditiveBlending, depthWrite: false })); sparks.frustumCulled = false; tilt.add(sparks);
    const rs = [...Array(420)].map(() => [Math.random(), Math.random(), Math.random(), Math.random() * 6.283, Math.floor(Math.random() * 4)]);

    const sprites = Effects.Sprites(scene, 520, SUN, -1e4); sprites.show(true);
    // 三層雲:高度(公尺)、數量、厚度、濃度、雲塊大小
    const DECK = [[10800, 80, .8, .34, 4.6, .3], [6600, 150, 3, .85, 3.9, .06], [2800, 170, 4, .92, 4.4, .05]], SC = .011;
    const decks = DECK.map(([alt, n, thick, al, size, er]) => {
      // 一部分鋪在棒子周圍,好看出被推開的洞;其餘聚成一朵一朵
      const R = Math.random, heaps = [...Array(9)].map(() => [18 + 46 * R(), R() * 6.283, 5 + 5 * R()]);
      return { alt, al, size, er, p: [...Array(n)].map((_, i) => {
        if (i % 5 < 2) return [Math.sqrt(R()) * 17 + .5, R() * 6.283, (R() - .5) * thick * .7, .6 + .5 * R(), R() * 6.283, Math.floor(R() * 4)];
        const [hr, ha, w] = heaps[i % 9], q = Math.sqrt(R()), b = R() * 6.283, x = Math.cos(ha) * hr + Math.cos(b) * q * w * 1.5, z = Math.sin(ha) * hr + Math.sin(b) * q * w;
        return [Math.hypot(x, z), Math.atan2(z, x), (R() * 1.5 - .4) * thick * (1 - q * q * .8), .65 + .65 * R(), R() * 6.283, Math.floor(R() * 4)];
      }) };
    });
    const SMOKE = [.74, .69, .64], WHITE = [.95, .97, 1], WARM = [1, .8, .62], tint = [0, 0, 0];
    // 以棒子的軸為上方的座標,轉成場景座標
    const put = (x, y, z, ...r) => sprites.add(cr * x - sr * y, sr * x + cr * y, z, ...r);
    // side:1 為往左下飛,-1 為往右下飛。斜著飛時棒子躺得更平,剩下的角度由地平線的傾斜補足。g 為飛行方向與水平面的夾角
    function pose(g) {
      const d = Math.PI / 2 - g, a = ROLL - .62 * Math.max(0, d + ROLL); cr = Math.cos(a); sr = Math.sin(a) * side; cw = Math.cos(a + d); sw = Math.sin(a + d) * side;
      tilt.rotation.z = a * side; B.roll.value.set(cw, sw); down.set(sr, -cr, 0); rod?.material.userData.down.value.copy(down);
    }
    // 斷裂後的碎塊:先照原來的位置排成一列,再各自翻滾、散開
    function shards(n, parts, M, time) {
      while (bits.length < n) { const m = new T.Mesh(chip.geometry, chip.material); m.userData = { a: Math.random() * 6.283, r: .35 + .65 * Math.random(), s: Math.random() * 6.283, w: 2 + 4 * Math.random(), z: Math.random() - .5, k: .75 + .5 * Math.random() }; bits.push(m); tilt.add(m); }
      const ball = rad === 1.9, size = Math.max(.07, (ball ? Math.cbrt(1 / parts) : Math.cbrt(split0 / parts) / split0) * Math.cbrt(M)), go = 1 - Math.exp(-since * .75);
      bits.forEach((m, i) => { m.visible = i < n; if (!m.visible) return; const u = m.userData, j = i % split0, w = (4.4 * go + .25 * since) * u.r; m.position.set(Math.cos(u.a) * w, mix(ball ? 0 : bot, ball ? 0 : top, (j + .5) / split0) * (1 + .15 * go) + u.z * 5 * go, Math.sin(u.a) * w * .6); m.rotation.set(u.s * go + time * u.w * go, 0, time * u.w * .8 * go + u.a * go); m.scale.setScalar(size * mix(1, u.k, go)); });
    }
    return {
      scene, cam, quality(q) { lv = Effects.LEVEL[q]; }, lens: null,
      // L 為雲層上方的光線,under 為雲層下方的;穿過低雲時由前者變成後者
      light(L, under = L, w) {
        La = L; Lb = under; if (w) wx = w; B.cov.value = Math.max(wx.low, wx.mid); day = 1 - L.lamps; B.city.value = L.lamps; sun.color.setRGB(...L.color); this.dim(0);
      },
      dim(k) {
        const m = q => La[q].map((v, i) => mix(v, Lb[q][i], k)), lit = m('lit'); B.horD.value.fromArray(m('hor')); B.zenD.value.fromArray(m('zen')); B.lum.value.fromArray(lit); sprites.light({ lit, shade: m('shade') });
        sun.intensity = (.55 + 1.85 * La.day) * mix(1, Lb.power / La.power, k); amb.intensity = .22 + .28 * La.day;
      },
      setRod(shape, ld, tb, metal, water) {
        if (rod) { tilt.remove(rod); rod.geometry.dispose(); rod.material.dispose(); }
        rod = rodMesh(shape, ld, metal); tilt.add(rod); for (const b of bits) tilt.remove(b); bits = []; if (chip) { chip.geometry.dispose(); chip.material.dispose(); } chip = rodMesh(shape === 'sphere' ? 'sphere' : 'flat', 2.5, metal); chip.material.userData.even.value = 1; chip.material.userData.down.value = down; since = 0; tumble = tb; spin = 0; rod.material.userData.down.value.copy(down); rod.material.userData.even.value = tb ? 1 : 0;
        const ball = shape === 'sphere'; bot = ball ? -1.9 : tumble ? -2.5 : -4.5; top = -bot; rad = ball ? 1.9 : tumble ? 2.2 : Math.max(.1, 4.5 / ld); slim = !ball && !tumble; tail = slim ? 0 : ball ? .6 : 1; B.city.value *= water ? 0 : 1; B.land.value.set(water ? 0x2f6480 : 0x75805f).convertLinearToSRGB();
      },
      // g:飛行方向與水平面的夾角;left:離落點的水平距離(公尺);right:在畫面上往右飛
      // state:{ M 剩下的重量比例, blunt 棒頭熔鈍的程度, n 塊數 }
      update(dt, time, h, v, q, g = Math.PI / 2, left = 0, right = false, { M = 1, blunt = 0, n: parts = 1 } = {}, view = null) {
        this.dim(smooth(4200, 1800, h)); const broke = parts > 1; if (broke) { if (!since) split0 = parts; since += dt; } const whole = broke ? 1 - smooth(0, .35, since) : 1;
        side = right ? -1 : 1; pose(g); B.mv.value = left * side; const sg_ = Math.max(.2, Math.sin(g)), a = clamp(Math.log10(Math.max(q, 1) / 2e5) / 2.2), fire = clamp(Math.log10(Math.max(q, 1) / 4e8) / 1.8), k = h / 1000, thick = Math.exp(-k / 9);
        // fire:隕石般的高速時火球更大更亮
        // 燒起來後鏡頭拉遠,讓尾焰入鏡;空氣越濃晃得越兇
        const s = (cam.aspect < 1 ? 1.35 : 1) * (1 + .42 * smooth(.02, .5, a)), jolt = (.03 + .1 * thick) * a * Math.min(1, v / 2000), sx = jolt * (Math.sin(time * 67) + Math.sin(time * 113 + 1)), sy = jolt * (Math.sin(time * 79 + 2) + Math.sin(time * 131)), rise = 2.4 * smooth(.02, .5, a);
        cam.position.set(3 * s * side + sx, -3.5 + sy, 17 * s); cam.lookAt(-sr * (rise * .954 - 1.907) + sx * .5, cr * (rise * 1.053 - 1.686) + sy * .5, 0);
        // view:電影式運鏡的位置。繞著真正的鉛直線轉,仰角為正時從上往下看
        if (view) { const y = view.look, cx = -sr * y, cy = cr * y, D = view.dist * (cam.aspect < 1 ? 1.35 : 1), c = Math.cos(view.pitch), hx = Math.sin(view.yaw) * side * c * D, hy = Math.sin(view.pitch) * D, hz = Math.cos(view.yaw) * c * D; cam.position.set(cx + cw * hx - sw * hy + sx, cy + sw * hx + cw * hy + sy, hz); cam.up.set(-sw, cw, 0); cam.lookAt(cx + sx * .5, cy + sy * .5, 0); } else cam.up.set(0, 1, 0);
        cam.updateMatrixWorld();
        B.h.value = Math.max(h, 30); B.inv.value.copy(cam.projectionMatrixInverse); B.wm.value.copy(cam.matrixWorld);
        if (tumble) spin += dt * 5; rod.rotation.z = tumble ? spin : 0; rod.rotation.y += dt;
        rod.material.userData.heat.value = chip.material.userData.heat.value = a; rod.visible = !broke; { const k = Math.sqrt(M); rod.scale.set(k, slim ? 1 : k, k); rod.material.userData.blunt.value = Math.min(1, blunt); }
        const nb = broke ? Math.min(parts, split0 + Math.round((parts - split0) * Math.min(1, since)), Math.round(8 + 16 * lv.p)) : 0; shards(nb, parts, M, time);
        // 後製:背景順著下墜方向模糊,棒子保持清晰;棒頭周圍的空氣被加熱
        { const P = (x, y) => { const p = new T.Vector3(cr * x - sr * y, sr * x + cr * y, 0).project(cam); return [p.x / 2 + .5, p.y / 2 + .5]; }, A = P(0, bot), Bk = P(0, top), l = Math.hypot(Bk[0] - A[0], Bk[1] - A[1]) || 1, m = clamp(v / 4200, 0, 1.3) * (.018 + .075 * smooth(60, 4, k));
          this.lens = { glow: .55 + .25 * a + .3 * fire, lim: .82, warm: day * smooth(40, 14, k), motion: [(Bk[0] - A[0]) / l * m, (Bk[1] - A[1]) / l * m], keep: [...A, ...Bk], heat: a > .05 ? [[...A, .16, a * .9], [Bk[0], Bk[1], .22, a * .75]] : [] }; }
        for (const [m, w, l, g] of [[outer, 2.8, 21, slim ? .62 : .5], [inner, 1.6, 13, slim ? .4 : .3]]) {
          m.position.y = bot - .2 - rad * .12; m.scale.set((rad * w + .5) * (1 + .8 * fire), l * (1 + .5 * fire), (rad * w + .5) * (1 + .8 * fire)); m.material.uniforms.a.value = a * g * whole; m.material.uniforms.t.value = time;
        }
        nose.position.y = bot; nose.scale.setScalar((rad * (slim ? 4 : 2.6) + 1.4) * (1 + 1.6 * fire) * (.9 + .1 * Math.sin(time * 50))); nose.material.opacity = a * (slim ? .8 : .45) * whole; if (broke && since < .5) { const f = 1 - since / .5; nose.position.y = 0; nose.scale.setScalar((6 + 14 * (1 - f)) * (1 + .8 * fire)); nose.material.opacity = Math.max(.25, a) * f; }
        heat.intensity = a * 5; heat.position.set(0, bot - 1, 3);
        const rate = v / 90, len = clamp(v / 1800, .1, 4);
        seeds.forEach((q, i) => { q[1] = (q[1] + rate * dt) % 40; sp.set([q[0], q[1] - 20, q[2], q[0], q[1] - 20 + len, q[2]], i * 6); });
        sg.attributes.position.needsUpdate = true; lines.material.opacity = clamp((110 - k) / 90) * .3 + (wx.snow ? .25 : .4) * wx.wet * smooth(3400, 1800, h);

        const hot = smooth(.35, .8, a) * whole; sparks.visible = hot > 0;
        if (hot > 0) {
          for (let i = 0; i < NS; i++) { const r = rs[i], u = (r[0] + time * (1.4 + r[1])) % 1, w = rad * (.8 + r[2]) + u * (1 + 3.4 * r[1]), y = bot + rad + u * 24, l = .3 + 1.1 * r[2], b = i / NS < lv.p ? hot * (1 - u) ** 1.5 : 0, x = Math.cos(r[3]), z = Math.sin(r[3]); kp.set([x * w, y, z * w, x * (w + l * .12), y + l, z * (w + l * .12)], i * 6); kc.set([b, b * .55, b * .16, b * .6, b * .14, 0], i * 6); }
          kg.attributes.position.needsUpdate = kg.attributes.color.needsUpdate = true;
        }

        sprites.begin(cam);
        // 電漿尾焰:貼著棒身往後流,離開棒尾後變暗
        const nf = Math.round(130 * lv.p * whole), W0 = rad * (slim ? .75 : .55) + .22;
        if (a > .05) for (let i = 0; i < nf; i++) {
          const r = rs[i], u = (r[0] + time * (1.5 + .5 * r[1])) % 1, w = W0 * (.5 + 1.1 * r[2]) * (.55 + 1.5 * u); put(Math.cos(r[3]) * w, tail + u * (11 + 8 * a), Math.sin(r[3]) * w, W0 * (.75 + 1.7 * u) * (.7 + .6 * r[1]), r[3] + time * 2, (slim ? .75 : .6) * smooth(.05, .3, a) * smooth(0, .22, u) * (1 - smooth(.55, 1, u)), a * (1.25 - 1.05 * u), .08 + .35 * u, SMOKE, r[4]);
        }
        // 煙尾:空氣夠濃才留得住
        const sm = smooth(.12, .5, a) * smooth(75, 35, k) * (broke ? 1 - smooth(.2, 1.4, since) : 1), ns = Math.round(170 * lv.p);
        if (sm > 0) for (let i = 0; i < ns; i++) {
          const r = rs[130 + i], u = (r[0] + time * .85) % 1, y = top - .5 + u * 34, w = (rad * .6 + .2) + u * 3.4, tw = Math.sin(y * .45 - time * 7 + r[1]) * u * .9; put(Math.cos(r[3]) * w * r[2] + tw, y, Math.sin(r[3]) * w * r[2], (.55 + rad * .5 + 3.1 * u) * (.7 + .6 * r[1]), r[3] + time * (r[1] - .5) * 2, .62 * sm * smooth(0, .08, u) * (1 - smooth(.6, 1, u)), a * .85 * Math.exp(-u * 9), .06 + .3 * u, SMOKE, r[4]);
        }
        if (broke) {
          // 斷裂瞬間噴出的煙,以及每塊碎片各自拖著的尾巴
          if (since < 2.4) for (let i = 0; i < 40 * lv.p; i++) { const r = rs[i], g2 = 1 - Math.exp(-since * 2), w = 4.6 * g2 * Math.sqrt(r[0]); put(Math.cos(r[3]) * w, (r[1] - .5) * 9 + since * 7 * r[2], Math.sin(r[3]) * w, .5 + 1.9 * g2 * (.5 + r[2]), r[3] + since, .55 * smooth(0, .08, since) * (1 - smooth(.7, 2.4, since)), Math.max(a, .3) * 1.1 * Math.exp(-since * 3), .06 + .3 * smooth(.3, 2.4, since), SMOKE, r[4]); }
          const kt = Math.round(3 + 5 * lv.p); bits.forEach((b, j) => { if (b.visible) for (let i = 0; i < kt; i++) { const r = rs[(j * 9 + i) % 400], u = (i / kt + time * 1.6 + r[0] * .1) % 1; put(b.position.x + (r[1] - .5) * .5 * u, b.position.y + .15 + u * (3 + 5 * a), b.position.z, (.16 + .75 * u) * (.7 + .5 * r[2]), r[3], .5 * smooth(0, .12, u) * (1 - smooth(.5, 1, u)) * smooth(0, .4, since) * (.15 + .85 * smooth(.02, .3, a)), a * 1.2 * Math.exp(-u * 4), .1 + .35 * u, SMOKE, r[4]); } });
        }
        // 雲層由下往上掠過;棒子穿過後,震波把附近的雲往外推開
        const cover = [wx.high, wx.mid, wx.low]; for (const [deck, d] of decks.entries()) {
          const full = Math.min(1.2, 2.8 * cover[deck]); if (full < .06) continue; const y0 = (d.alt - h) * SC / sg_; if (y0 < -34 || y0 > 34) continue; const past = Math.max(0, y0 - bot), force = (.35 + .65 * a) * Math.min(1, v / 1500), push = 13 * force * (1 - Math.exp(-past / 6)), n = Math.round(d.p.length * (.35 + .65 * lv.p) * Math.min(1, full)), seen = smooth(34, 24, Math.abs(y0));
          for (let i = 0; i < n; i++) {
            const p = d.p[i], r = Math.sqrt(p[0] ** 2 + push ** 2), x = Math.cos(p[1]) * r, z = Math.sin(p[1]) * r, near = Math.exp(-((r - push) ** 2) / 14) * smooth(0, 4, past), y = y0 + p[2] + near * force * 2.2 - Math.exp(-p[0] / 5) * smooth(-6, 0, y0 - bot) * (past ? 0 : 1);
            const gone = Math.hypot(-sr * y0 + cw * x - sw * (y - y0) - cam.position.x, cr * y0 + sw * x + cw * (y - y0) - cam.position.y, z - cam.position.z), g = a * Math.exp(-r / 9) * .9; for (let c = 0; c < 3; c++) tint[c] = mix(WHITE[c], WARM[c], g);
            // 雲在水平面上展開,中心在棒子的航線上
            const cx = -sr * y0 + cw * x - sw * (y - y0), cy = cr * y0 + sw * x + cw * (y - y0);
            sprites.add(cx, cy, z, d.size * p[3] * (1 + .25 * near), p[4], Math.min(1, d.al * Math.max(1, full)) * seen * smooth(4, 11, gone), 0, d.er + .3 * smooth(0, 1, near) * force, tint, p[5]);
          }
        }
        sprites.end();
      }
    };
  }

  // ---------- 撞擊現場 ----------
  function Site() {
    const scene = new T.Scene(), cam = new T.PerspectiveCamera(42, 1, .2, 3000), sky = new T.Color(0xbfc9cf);
    scene.fog = new T.Fog(sky, 170, 950); const dome = Sky.dome(); scene.add(dome.mesh);
    const fill = new T.HemisphereLight(0xffffff, 0x8a8074, .53), sun = new T.DirectionalLight(0xffffff, 1); scene.add(fill, sun, sun.target);
    Object.assign(sun.shadow.camera, { left: -175, right: 175, top: 175, bottom: -175, near: 50, far: 850 }); sun.shadow.bias = -.0009; sun.castShadow = true; const drops = Weather.Drops(scene); let wx = Weather.PRESET.clear, light = Sky.at(Sky.PRESET.day), shade = true, every = 0;
    const cur = { az: .6, el: .5, dist: 270 };
    const NR = 140, NA = 160, gg = new T.BufferGeometry(), pos = new Float32Array((NR + 1) * (NA + 1) * 3), col = new Float32Array(pos.length), idx = [], rr = [];
    for (let i = 0; i < NR; i++) for (let j = 0; j < NA; j++) { const a = i * (NA + 1) + j, b = a + NA + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
    gg.setIndex(idx); gg.setAttribute('position', new T.BufferAttribute(pos, 3)); gg.setAttribute('color', new T.BufferAttribute(col, 3));
    const N = Effects.NOISE, U = { hot: { value: 0 }, wave: { value: 0 }, mapOn: { value: 0 }, near: { value: null }, far: { value: null }, half: { value: new T.Vector2(1, 1) }, zone: { value: new T.Vector4() }, ej: { value: 1 }, kk: { value: 0 }, front: { value: 0 }, uS: { value: 1 }, ex: { value: 1 }, fireK: { value: 0 }, lamps: { value: 0 }, eye: { value: new T.Vector3() }, wet: { value: 0 }, off: { value: new T.Vector2() },
      hgt: { value: null }, hP: { value: new T.Vector4(0, 1, 0, 1) }, seaN: { value: null }, seaF: { value: null }, wv: { value: new T.Vector4(0, 0, 4, 0) }, cav: { value: new T.Vector3(0, 1, 1) }, tm: { value: 0 }, ash: { value: 0 }, mins: { value: 0 }, slT: { value: null }, sl: { value: new T.Vector3() }, low: { value: 0 }, snow: { value: 1e6 }, wnd: { value: new T.Vector3(.863, .505, 1) }, damp: { value: new T.Vector2() }, wood: { value: null }, scar: { value: null }, fell: { value: new T.Vector4(0, 1, 0, 1) }, fT: { value: null }, fw: { value: new T.Vector4() }, pit: { value: null }, pH: { value: 0 }, fD: { value: null }, fH: { value: 0 }, ob: { value: new T.Vector4(1, 0, 1, 0) }, pl: { value: new T.Vector4() }, plR: { value: 1 }, ru: { value: new T.Vector3(0, 1, 1) }, photo: { value: 0 }, gnd: { value: null }, gH: { value: new T.Vector2() }, skyH: { value: new T.Vector3() }, skyZ: { value: new T.Vector3() } };
    // 地形高度(公尺,相對於落點)與水面波浪;座標 g 為離落點的公尺數,r 為場景單位
    // hP:有無地形、格網半寬、落點高度、抵銷建築高度放大的比例;wv:波前半徑、振幅、波長、湧上岸的距離;cav:水面空腔深度、消退、半徑
    // slT:走山的高度變化、範圍、滑到的秒數(雪崩另加 100)、離中線的距離;sl:撞擊後秒數、涵蓋的半寬(0 為沒有)、土石流的厚度
    // gnd:紅為裂縫、綠為液化程度、藍為噴砂;gH:涵蓋的半寬、一公尺的場景長度
    // fT:洪水到達的秒數、最高水面、剩下的比例;fw:涵蓋的半寬(0 為沒有)、潰堤後幾秒、水庫洩完的時間
    const TERR = `uniform highp sampler2D fT;uniform vec4 fw;uniform highp sampler2D fD;uniform float fH;uniform sampler2D gnd;uniform vec2 gH;uniform highp sampler2D hgt,slT;uniform vec4 hP;uniform vec2 off;uniform vec3 sl;uniform vec4 ob,pl;uniform float plR;
// 斜向撞擊,ob:飛行方向、長寬比的平方根、偏斜程度。oval 把橢圓坑換算成圓坑的半徑,lobe 為噴出物在各方向的遠近
float oval(vec2 g){return length(vec2(dot(g,ob.xy)/ob.z,(g.x*ob.y-g.y*ob.x)*ob.z));}
float lobe(vec2 g){return 1.+ob.w*dot(g,ob.xy)/max(length(g),.001);}
// 斷成多塊時,每處的相當距離與震波到達的時間(公尺)都讀災害圖;沒有斷裂就是離落點的距離
vec2 fld(vec2 g){float r=length(g);if(fH<=0.)return vec2(r);vec2 q=g/fH;float e=max(abs(q.x),abs(q.y));if(e>.99)return vec2(r);return mix(texture2D(fD,q*.5+.5).rg*fH,vec2(r),smoothstep(.93,.99,e));}
vec2 away(vec2 g){if(fH>0.){float e=fH/110.;vec2 d=vec2(fld(g+vec2(e,0.)).x-fld(g-vec2(e,0.)).x,fld(g+vec2(0.,e)).x-fld(g-vec2(0.,e)).x);if(dot(d,d)>1e-6)return normalize(d);}return length(g)>.01?normalize(g):vec2(1.,0.);}
// pl:撞擊坑削平地面後的斜面(東向、南向坡度,中心高度,進度);plR 為坑緣半徑
float terr0(vec2 g){if(hP.x<.5)return 0.;float h=texture2D(hgt,(g+off)/hP.y*.5+.5).r-hP.z;if(pl.w>0.){float q=oval(g)/plR;h=mix(h,dot(pl.xy,g)+pl.z,pl.w*(1.-smoothstep(.85,1.4,q)));}return h*hP.w;}
vec4 slide(vec2 g){vec2 q=(g+off)/max(sl.y,1.);return sl.y>0.&&max(abs(q.x),abs(q.y))<.99?texture2D(slT,q*.5+.5):vec4(0.);}
float since(vec4 m){return sl.x-m.b+100.*step(90.,m.b);}
vec3 crust(vec2 g){vec2 q=(g+off)/max(gH.x,1.);return gH.x>0.&&max(abs(q.x),abs(q.y))<.99?texture2D(gnd,q*.5+.5).rgb:vec3(0.);}
float soak(vec2 g){return smoothstep(.22,.55,crust(g).g)*smoothstep(.6,6.,sl.x-length(g)*gH.y/46.);}
float slid(vec2 g){vec4 m=slide(g);float a=since(m);return (m.r*smoothstep(0.,1.2,a)+m.g*sl.z*exp(-(a-.3)*(a-.3)*7.))*hP.w;}
float buried(vec2 g){vec4 m=slide(g);return smoothstep(.12,.4,m.g)*smoothstep(0.,.9,since(m));}
float terr(vec2 g){return terr0(g)+slid(g);}
// 洪水的深度(公尺):前緣到達後約一分鐘漲到最高,庫水流完後慢慢退
vec2 deluge(vec2 g){if(fw.x<=0.||fw.y<=0.)return vec2(0.);vec2 q=(g+off)/fw.x;if(max(abs(q.x),abs(q.y))>.985)return vec2(0.);vec4 t=texture2D(fT,q*.5+.5);float a=fw.y-t.r;if(a<=0.||t.r>9e4)return vec2(0.);
float d=max(0.,t.g-(terr0(g)/hP.w+hP.z));return vec2(d*smoothstep(0.,70.,a)*mix(t.b,1.,exp(-max(a-120.,0.)/fw.z)),a);}`;
    const WAVE = `uniform sampler2D seaN,seaF;uniform vec4 wv;uniform vec3 ru;uniform vec3 cav;uniform vec2 halfs;uniform float wet,mapOn,low;
// 水位下降後露出的湖底;low 為岸線退縮的距離
float bare(vec2 g){vec2 n=(g+off)/halfs.x;if(low<=0.||max(abs(n.x),abs(n.y))>.98)return 0.;vec4 w=texture2D(seaN,n*.5+.5);return smoothstep(.2,.45,w.r)*w.a*(1.-smoothstep(low-.006,low+.012,w.b));}
float seaAt(vec2 g){if(mapOn<.5)return wet;vec2 n=(g+off)/halfs.x,f=(g+off)/halfs.y;float w=max(abs(n.x),abs(n.y))<.98?texture2D(seaN,n*.5+.5).r:texture2D(seaF,f*.5+.5).r;return smoothstep(.2,.45,w)*(1.-bare(g));}
float wave(float r){float a=wv.x-r,q=r/cav.z,h=0.;if(a>0.)h=sin(a/wv.z)*wv.y*exp(-a/(wv.z*9.))*cav.y/sqrt(max(q,1.));
return h+cav.x*(q<1.?-(1.-q*q)+.25*pow(q,6.):.25*exp(-(q-1.)*2.5));}`;
    const gMat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: T.DoubleSide });
    // 有線上地圖時,地面改用地圖貼圖,再疊上撞擊坑、噴出物與落塵。zone:坑緣、20、5、1 psi 半徑(公尺)
    gMat.onBeforeCompile = s => {
      Object.assign(s.uniforms, U);
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${TERR}${WAVE}varying vec2 vG;varying float vH;uniform float uS,ex;`).replace('#include <begin_vertex>', '#include <begin_vertex>\nvG=position.xz;vH=position.y;float se_=seaAt(vG/uS),sd_=slid(vG/uS);transformed.y+=(terr0(vG/uS)+(sd_<0.?sd_*(1.-se_):sd_)+deluge(vG/uS).x*hP.w)*ex*uS+wave(length(vG))*se_;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
${N}${Props.ASH}${TERR}${WAVE}float lump(vec2 p){return fbm(p*.62)*1.7+vn(p*2.6)*.3;}
varying vec2 vG;varying float vH;uniform float ej,kk,front,uS,ex,hot,flare,tm,mins,snow,photo;uniform sampler2D near,far;uniform vec4 zone;uniform vec3 skyH,skyZ;uniform vec2 damp;uniform sampler2D wood,scar;uniform vec4 fell;uniform sampler2D pit;float rise_(vec2 q){vec4 t=texture2D(pit,q);return t.r-.6*t.b;}uniform float pH;`).replace('#include <color_fragment>', `vec2 g=vG/uS,fd=fld(g);float r=fd.x,ra=fd.y,rg=length(g),rc=oval(g),lb=lobe(g),a=atan(g.y,g.x),sea=seaAt(g),flood=0.,foam=0.;vec2 e_=vec2(hP.y/200.,0.);
vec2 slope=hP.x>.5?vec2(terr0(g+e_)-terr0(g-e_),terr0(g+e_.yx)-terr0(g-e_.yx))/(2.*e_.x)*ex*(1.-sea):vec2(0.),dig=vec2(0.);float slk=0.,lq=0.,ck=0.,mud=bare(g);vec3 cu=vec3(0.);vec4 sm=slide(g);
if(sm.g>0.){vec2 h_=vec2(sl.y/200.,0.);dig=vec2(slid(g+h_)-slid(g-h_),slid(g+h_.yx)-slid(g-h_.yx))/(2.*h_.x)*ex;slk=smoothstep(.1,.4,sm.g+(vn(vG*.7)-.5)*.35)*smoothstep(-.05,.35,since(sm));if(sm.r>0.)sea*=1.-slk;}if(wet<.5)sea*=1.-kk*(1.-smoothstep(zone.x*1.02,zone.x*1.3,rc));
if(mapOn>.5){
vec2 n=(g+off)/halfs.x,f=(g+off)/halfs.y;float en=max(abs(n.x),abs(n.y)),ef=max(abs(f.x),abs(f.y));
vec3 c=texture2D(far,vec2(.5+.5*f.x,.5-.5*f.y)).rgb;vec3 cn=texture2D(near,vec2(.5+.5*n.x,.5-.5*n.y)).rgb;
c=mix(cn,c,smoothstep(.94,1.,en));c=mix(c,vec3(.52,.57,.6),smoothstep(.8,1.,ef));
// 陡坡露出岩土
c=mix(c,vec3(.3,.27,.23)*(.7+.6*vn(g*.05)),smoothstep(.55,1.3,length(slope))*.6*(1.-.8*photo));
// 雪線以上積雪,太陡的地方留不住
if(hP.x>.5&&snow<9e5){float alt=terr0(g)/hP.w+hP.z;c=mix(c,vec3(.76,.8,.84),smoothstep(-60.,110.,alt-snow+(vn(g*.011)*.7+vn(g*.047)*.3-.5)*240.)*(1.-.8*smoothstep(.8,1.4,length(slope)+(vn(g*.06)-.5)*.5))*(1.-sea));}
diffuseColor.rgb=c;}else{
#include <color_fragment>
}
// 新雪蓋住地面;下雨時地面變暗
if(damp.y>0.)diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.74,.78,.83),damp.y*.9*smoothstep(.2,.55,vn(vG*.4)*.4+vn(vG*1.7)*.25+damp.y*.45)*(1.-smoothstep(.7,1.3,length(slope)))*(1.-sea));diffuseColor.rgb*=1.-.3*damp.x*(1.-sea);
float fine=fbm(vG*.55),rough=fbm(vG*.13+3.);
vec3 dry=diffuseColor.rgb;float glow_=0.;
// 樹林:震波掃過後成片倒伏,樹幹朝外躺;被火燒過的留下焦土。wood:紅為樹林、綠為闊葉
if(mapOn>.5){vec2 n=(g+off)/halfs.x;if(max(abs(n.x),abs(n.y))<.98){vec2 wd=texture2D(wood,n*.5+.5).rg;float wk=smoothstep(.35,.65,wd.r)*(1.-sea);if(wk>0.){
float f=mix(1.-smoothstep(fell.x,fell.y,r*(.8+.4*rough)),1.-smoothstep(fell.z,fell.w,r*(.8+.4*rough)),smoothstep(.4,.6,wd.g))*smoothstep(0.,14.,(front-ra)*uS)*wk;
if(f>.01){float w_=max(.9*uS,.16),lr_=log2(max(rg*uS,1.)),b_=floor(lr_),h0_=vn(vec2(a*exp2(b_)*.7/w_,lr_*7.)),h1_=vn(vec2(a*exp2(b_+1.)*.7/w_,lr_*7.)),lg=mix(h0_,h1_,lr_-b_);
vec3 fl=mix(vec3(.17,.14,.085),vec3(.34,.28,.17),fine);fl=mix(fl,vec3(.56,.47,.33),smoothstep(.62,.8,lg)*.8);fl*=1.-.55*smoothstep(.4,.2,lg);dry=mix(dry,fl,f*(.62+.3*smoothstep(.2,.7,rough)));}
if(mins>0.){float bt=texture2D(scar,n*.5+.5).r*255.*2.,ag=mins-bt-(fine-.5)*16.;if(bt<500.){float bn=smoothstep(0.,9.,ag)*wk;dry=mix(dry,mix(vec3(.035,.03,.028),vec3(.2,.19,.18),smoothstep(.5,.8,fine)*smoothstep(20.,120.,ag))*(.6+.7*rough),bn*.93);glow_=smoothstep(-2.,3.,ag)*(1.-smoothstep(6.,26.,ag))*smoothstep(.45,.75,fbm(vG*1.3+4.))*wk;}}
}}}
if(wet<.5){vec3 c=dry;float hit=clamp((front-ra)*uS/12.,0.,1.),q=r*(.6+.8*rough);
c=mix(c,vec3(.25,.205,.16)*(.7+.6*fine),hit*.55*(1.-smoothstep(zone.z*.55,zone.z*1.35,q)));
float ray=.45+.75*vn(vec2(a*7.,1.5))*(.6+.8*vn(vec2(a*23.,4.)));
c=mix(c,vec3(.27,.2,.14)*(.5+.95*fine),kk*pow(clamp(1.-(rc-zone.x)/max(max(ej*1.4*lb,zone.x*(1.+.5*lb))*ray-zone.x,.01),0.,1.),.6)*.92);
c=mix(c,vec3(.05,.041,.036)*(.6+.9*fine),hit*.78*(1.-smoothstep(zone.y*.35,zone.y*1.3,q))*smoothstep(zone.x*1.05,zone.x*1.6,rc));
// 坑壁露出一層層的土石
float bed=vn(vec2(vH*1.7+rough*1.5,a*1.2));if(rc<zone.x*1.08)c=mix(c,mix(vec3(.13,.09,.062),vec3(.25,.19,.135),bed)*(.5+.9*fine)*(.55+.45*smoothstep(.1,.95,rc/zone.x)),kk*.95*(1.-smoothstep(zone.x*.98,zone.x*1.08,rc)));
c+=vec3(.5,.46,.4)*flare*exp(-pow((front-ra)*uS/4.,2.));dry=c;}
// 碎片砸出的一個個小坑
if(pH>0.&&wet<.5){vec2 q=g/pH;if(max(abs(q.x),abs(q.y))<.99){vec4 p_=texture2D(pit,q*.5+.5)*smoothstep(0.,10.,(front-ra)*uS)*(1.-sea);dry=mix(dry,vec3(.36,.29,.21)*(.5+.9*fine),p_.g*(.7+.4*rough));dry=mix(dry,vec3(.66,.55,.41)*(.6+.7*fine),min(1.,p_.b*1.2));dry=mix(dry,vec3(.008,.006,.005),min(1.,p_.r*1.12));}}
// 露出的湖底:濕泥與裂紋,越靠近水邊越暗
if(mud>0.){float cr=min(abs(vn(vG*1.1+rough*3.)-.5),abs(vn(vG*1.7+9.)-.5));dry=mix(dry,vec3(.25,.205,.15)*(.55+.75*fine)*(.55+.45*smoothstep(.0,.05,cr)),mud);}
// 走山:上段露出新鮮的岩土與沖刷的條紋,下段是夾著石塊的土石堆
if(slk>0.){float w_=sm.a*uS,st=vn(vec2(w_*.9+fine*.8,sm.b*2.))*.6+vn(vec2(w_*2.7,sm.b*3.5+5.))*.4,rk=vn(vG*2.3);
vec3 c=mix(vec3(.4,.315,.225)*(.5+.5*st+.35*fine),vec3(.29,.235,.18)*(.45+.7*fine+.4*smoothstep(.62,.8,rk)),smoothstep(-.12,.12,sm.r/sl.z+(rough-.5)*.3));
if(sm.b>90.)c=mix(vec3(.56,.63,.7)*(.82+.25*st+.1*fine),vec3(.84,.87,.9)*(.6+.35*fine+.22*rk),smoothstep(-.03,.03,sm.r/sl.z));dry=mix(dry,c,slk*.95);}
if(ash>0.)dry=mix(dry,vec3(.37,.335,.29)*(.65+.55*fine),ashAt(vG)*.8);
// 液化的泥水與噴出的砂堆,幾小時後慢慢乾掉;裂縫
cu=crust(g);lq=soak(g+(vec2(fine,rough)-.5)*9./uS)*(1.-sea)*(1.-slk);ck=wet<.5?cu.r*smoothstep(.02,.7,(front-ra)*uS/46.)*(1.-sea)*(1.-slk)*smoothstep(zone.x*.98,zone.x*1.1,rc):0.;
if(lq>0.){float d_=1.-exp(-mins/70.);dry=mix(dry,mix(vec3(.15,.132,.11),vec3(.4,.36,.3),d_)*(.65+.6*fine),lq*(.68+.28*smoothstep(.35,.6,rough))*(1.-.35*d_));
float b=cu.b*smoothstep(.1,.5,lq);dry=mix(dry,vec3(.47,.43,.36)*(.75+.4*fine),smoothstep(.04,.3,b));dry=mix(dry,vec3(.07,.065,.06),smoothstep(.8,.93,b));}
if(ck>0.){dry=mix(dry,vec3(.3,.25,.19)*(.5+.8*fine),smoothstep(.08,.26,ck)*.75);dry=mix(dry,vec3(.022,.018,.015),smoothstep(.4,.7,ck));}
{float R=rg*uS,ar=wv.x-R,rise=smoothstep(0.,9.,ar),k=pow(1./max(R/cav.z,1.),.3);
// 岸邊:離水面的距離加上高度,小於浪湧上的距離就會淹到,退去後留下濕地
// ru:溯上高度(公尺)、那是離落點多遠處的值、隨距離衰減的次方。往內陸每走 25 公尺當作損失 1 公尺的高度
if(mapOn>.5&&sea<.99&&wv.w>0.){vec2 n=(g+off)/halfs.x;if(max(abs(n.x),abs(n.y))<.97){float d=texture2D(seaN,n*.5+.5).g*255./4.*(2.*halfs.x/512.)*.04+max(0.,terr(g)/max(hP.w,.01)-.6),top=ru.x*pow(ru.y/max(rg,ru.y*.02),ru.z)*rise;d+=(vn(vG*.5)-.5)*.35*top;float sf=max(.12*top,.02);
flood=smoothstep(-sf*2.,sf,top*exp(-max(ar-12.,0.)/20.)-d)*step(.05,top)*(1.-sea)*(1.-slk)*(1.-mud);dry*=1.-.5*smoothstep(-sf*2.,sf,top-d)*step(.05,top)*(1.-sea);foam+=flood*(.3+.5*smoothstep(.35,.7,fine));}}
float w=max(sea,flood);if(w>0.){vec3 c=mix(mapOn>.5?dry:diffuseColor.rgb,vec3(.012,.07,.1),.72);
foam+=smoothstep(.3,1.,wave(R)/max(wv.y,.01)*sqrt(max(R/cav.z,1.)))*cav.y*step(.02,wv.y)*(.25+.5*rough)*step(0.,ar);
foam+=smoothstep(.35,.8,fine*.35+rough*.35+.42*vn(vG*1.5+vec2(tm*.9,-tm*.7)))*hot*wet*(1.-smoothstep(zone.x*.7,zone.x*mix(2.,5.,smoothstep(.75,1.,hot)),rg));foam+=flare*.8*exp(-pow((front-ra)*uS/3.,2.));
dry=mix(dry,mix(c,vec3(.72,.8,.84),clamp(foam,0.,.92)),w);}sea=w;
// 潰堤的洪水:夾著泥沙的濁水,前緣翻著白沫
{vec2 dl=deluge(g);float k=smoothstep(.12,.7,dl.x+(fine-.5)*.3);if(k>0.){float ed=exp(-dl.y/45.),sw=vn(vG*.11+vec2(tm*.12,-tm*.09)+vn(vG*.23)*1.6),fo=smoothstep(.62,.85,vn(vG*.7+vec2(tm*1.1,-tm*.8))*.55+sw*.35+ed*.3)*(.18+.8*ed);
dry=mix(dry,mix(mix(vec3(.17,.115,.06),vec3(.105,.075,.042),smoothstep(1.,10.,dl.x))*(.72+.55*sw),vec3(.62,.56,.46),fo),k*.97);foam=mix(foam,.12+.6*fo,k);sea=max(sea,k*.95);}}diffuseColor.rgb=dry;}`).replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(roughness,.2+.25*smoothstep(.2,1.5,fwidth(vG.x)+fwidth(vG.y))+.6*clamp(foam,0.,1.),sea);roughnessFactor=mix(roughnessFactor,.28,lq*exp(-mins/50.)*smoothstep(.4,.6,vn(vG*.35+4.)));if(damp.x>0.)roughnessFactor=mix(roughnessFactor,.3,damp.x*(1.-sea)*smoothstep(.45,.75,vn(vG*.22+8.)*.6+vn(vG*.9)*.4)*.8);').replace('#include <normal_fragment_maps>',`
normal=normalize(normal-mat3(viewMatrix)*vec3(slope.x+dig.x*.8,0.,slope.y+dig.y*.8));
if(slk>.01&&wet>.5||slk>.01&&r>zone.y){float amp=slk*.8*(1.-smoothstep(.25,.7,fwidth(vG.x)+fwidth(vG.y)));vec2 ex_=vec2(.12,0.);float b0=lump(vG);normal=normalize(normal-mat3(viewMatrix)*vec3(lump(vG+ex_)-b0,0.,lump(vG+ex_.yx)-b0)/.12*amp);}
// 翻起的土石在光線下的凹凸
if(wet<.5){float rough_=kk*(1.-smoothstep(zone.x*.9,max(ej*1.25*lb,zone.x*1.6),rc))+.25*clamp((front-ra)*uS/12.,0.,1.)*(1.-smoothstep(zone.y*.6,zone.y*1.3,r));
if(rough_>.01){float amp=rough_*(1.-smoothstep(.25,.7,fwidth(vG.x)+fwidth(vG.y)));vec2 ex_=vec2(.12,0.);float b0=lump(vG);
normal=normalize(normal-mat3(viewMatrix)*vec3(lump(vG+ex_)-b0,0.,lump(vG+ex_.yx)-b0)/.12*amp*faceDirection);}}
if(pH>0.&&wet<.5&&max(abs(g.x),abs(g.y))<pH*.98){vec2 h_=vec2(pH/512.,0.),q=g/pH*.5+.5,e_=h_/pH*.5;float up=smoothstep(0.,10.,(front-ra)*uS);normal=normalize(normal+mat3(viewMatrix)*vec3(rise_(q+e_)-rise_(q-e_),0.,rise_(q+e_.yx)-rise_(q-e_.yx))*up*1.1);}
if(ck>.02||cu.b*lq>.02){vec2 h_=vec2(gH.x/512.,0.);vec3 a_=crust(g+h_)-crust(g-h_),b_=crust(g+h_.yx)-crust(g-h_.yx);normal=normalize(normal+mat3(viewMatrix)*(vec3(a_.r,0.,b_.r)*step(.001,ck)*.9-vec3(a_.b,0.,b_.b)*lq*1.6));}
// 水面:細碎的波紋加上撞擊造成的浪
if(sea>0.){float R=length(vG),px=fwidth(vG.x)+fwidth(vG.y);vec2 q=vG*.55,d1=vec2(.13,0.),t1=vec2(tm*.35,tm*.22),t2=vec2(-tm*.27,tm*.3);
#define RIP(p) (vn((p)+t1)+.6*vn((p)*2.3+t2)+.35*vn((p)*5.1-t1))
float h0=RIP(q);vec2 gr=vec2(RIP(q+d1)-h0,RIP(q+d1.yx)-h0)/.13*.16*(1.-smoothstep(.25,1.6,px)*.85);
gr+=vG/max(R,.01)*(wave(R+.4)-wave(R-.4))/.8;vec3 wn=normalize(mat3(viewMatrix)*vec3(-gr.x,1.,-gr.y));normal=normalize(mix(normal,wn,sea));}`).replace('#include <emissivemap_fragment>',`
if(wet<.5&&rc<zone.x*1.6){float em=smoothstep(.42,.72,fbm(vG*.8+11.))*(1.-smoothstep(zone.x*.3,zone.x*1.5,rc))*hot;totalEmissiveRadiance+=vec3(2.2,.42,.05)*em*(1.-sea);}
if(glow_>0.)totalEmissiveRadiance+=vec3(2.1,.55,.07)*glow_;
if(ck>.5)totalEmissiveRadiance+=vec3(2.,.38,.05)*hot*smoothstep(.6,.95,ck)*(1.-smoothstep(zone.x*1.1,zone.x*2.4,rc));
// 倒映的天空:越斜著看越亮
if(sea>0.){vec3 v=normalize(vViewPosition),up=mat3(viewMatrix)*vec3(0.,1.,0.);float f=.03+.97*pow(1.-clamp(dot(normal,v),0.,1.),4.);vec3 rf=reflect(-v,normal);
totalEmissiveRadiance+=mix(skyH,skyZ,pow(clamp(dot(rf,up),0.,1.),.55))*f*.75*sea*(1.-clamp(foam,0.,1.));}`);
      s.uniforms.halfs = U.half; s.uniforms.flare = U.wave;
    };
    const ground = new T.Mesh(gg, gMat); ground.frustumCulled = false; ground.castShadow = ground.receiveShadow = true; scene.add(ground);
    const gDepth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, side: T.DoubleSide }); ground.customDepthMaterial = gDepth;
    gDepth.onBeforeCompile = s => { Object.assign(s.uniforms, U); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${TERR}uniform float uS,ex;`).replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.y+=terr(position.xz/uS)*ex*uS;'); };
    // 建築:頂點座標為公尺,崩塌、殘牆與破窗都在著色器裡計算
    const HEAD = `#include <common>
${TERR}
attribute vec4 cen;attribute vec2 aD;attribute float top,aB;varying vec4 vC;varying vec4 vP;varying vec3 vW;uniform float front,uS,ex;uniform vec4 zone;`, BEND = `
float r=aD.x,age=(front-aD.y)*uS/46.,k=smoothstep(0.,1.5,age);vec3 transformed=position;transformed.y*=ex;
// 斜坡上的房子把地基往下延伸,不會懸空
if(position.y<.01)transformed.y-=hP.x*(3.+.02*r)*ex;vP=vec4(transformed,top*ex);vC=vec4(cen.z,aD.x,age,aB);
vec2 o=away(cen.xy-off);float h=transformed.y;
if(cen.w*oval(cen.xy-off)<zone.x*1.05*max(length(cen.xy-off),.001)){if(front>0.)transformed=vec3(cen.x,-1.,cen.y);}
else if(r<zone.y){transformed.y*=mix(1.,.8,k);transformed.xz+=o*k*h*.16;}
else if(r<zone.z){transformed.y*=mix(1.,.93,k);transformed.xz+=o*k*min(h*(.04+.12*cen.z),5.);}
else if(r<zone.w&&age>0.)transformed.xz+=o*h*.035*sin(age*13.)*exp(-age*2.6);
transformed.y+=(terr0(cen.xy-off)+min(slid(cen.xy-off),0.))*ex-buried(cen.xy-off)*top*ex*.85;
// 水深超過三公尺,低矮的房子被沖垮
if(fw.y>0.&&r>zone.z){float dp=deluge(cen.xy-off).x;transformed.y-=max(h,0.)*.8*smoothstep(2.5,4.5,dp)*(1.-smoothstep(9.,16.,top));}
// 土壤液化:房子歪斜、下陷
if(r>zone.x){float sk=soak(cen.xy-off),an=cen.z*43.;transformed.xz+=vec2(cos(an),sin(an))*max(h,0.)*sk*(.03+.17*fract(cen.z*7.7));transformed.y-=sk*min(top*.16,3.2)*ex;}vW=transformed;`;
    // 殘牆的高度:超過 cut 的部分不畫
    const CUT = `float big=vn(vP.xz/(7.*q)+vC.x*31.),small=vn(vP.xz/(1.7*q)+5.),n=big*.72+small*.28;
float f=lv>2.5?.04+.62*n*n:.3+1.05*n;f=mix(f,.03,1.-smoothstep(zone.x,zone.x*1.35,lr));float cut=mix(1.03,min(f,1.03),smoothstep(0.,1.4,age-.25*small))*vP.w;
if(vP.y>cut)discard;
`;
    const hMat = new T.MeshStandardMaterial({ roughness: .9, flatShading: true, side: T.DoubleSide });
    hMat.onBeforeCompile = s => {
      Object.assign(s.uniforms, U);
      s.vertexShader = s.vertexShader.replace('#include <common>', HEAD).replace('#include <begin_vertex>', BEND);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
${N}varying vec4 vC;varying vec4 vP;varying vec3 vW;uniform float front,uS,ex,fireK,lamps,mins,tm;uniform vec3 eye;uniform vec4 zone;uniform vec2 damp;uniform float photo;uniform vec2 halfs;uniform sampler2D near;${Props.ASH}`).replace('#include <color_fragment>', `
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
// 屋頂用影像上的樣子
if(photo>.5){vec2 n=vP.xz/halfs.x;if(max(abs(n.x),abs(n.y))<1.)col=mix(col*.86,texture2D(near,vec2(.5+.5*n.x,.5-.5*n.y)).rgb,1.-wall);}
col=mix(col,vec3(.78,.82,.87),(1.-wall)*damp.y*.92)*(1.-.2*damp.x);
if(lv>1.5){${CUT}float soot=fbm(vP.xz/(4.*q)+vP.y/(5.*q)),edge=1.-smoothstep(0.,1.6*q,cut-vP.y);
vec3 dirty=lv>2.5?vec3(.085,.07,.062)*(.6+1.1*soot):mix(vec3(.36,.29,.24),vec3(.09,.075,.07),smoothstep(.42,.66,soot)*(.4+.6*fireK));
col=mix(col,mix(dirty,col*dirty*2.2,.35),hitK*.93);col=mix(col,vec3(.42,.38,.33)*(.5+small),edge*hitK*.55);
if(lv<2.5)col=mix(col,vec3(.5,.1,.05),hitK*.14);}
else if(lv>.5)col=mix(col,vec3(.74,.45,.27),hitK*.22);
diffuseColor.rgb=col;
// 夜裡亮著的窗;震波經過的地方停電
float on=lamps*(1.-(r<zone.w*1.15?smoothstep(0.,.5,age):0.)),char_=smoothstep(2.,45.,mins-vC.w),burning=smoothstep(0.,7.,mins-vC.w)*(1.-smoothstep(45.,110.,mins-vC.w)),litW=on*(1.-char_)*(win*sharp*step(.52,fract(id*7.7))*(.45+.55*fract(id*31.))+wall*(1.-sharp)*.045*step(.3,fract(vC.x*13.)));
// 災後:蔓延的火燒黑建築,落塵蓋住屋頂
float patchy=fbm(vP.xz/(5.*q)+vP.y/(4.*q)+3.);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.06,.05,.045)*(.6+patchy),char_*smoothstep(.12,.5,patchy+.25*char_)*.93);
if(ash>0.)diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.42,.385,.34)*(.8+.3*patchy),ashAt(vW.xz*uS)*mix(.8,.25,wall));
float ember=burning*(win*sharp*(.5+.5*sin(tm*(7.+6.*id)+id*40.))+wall*(1.-sharp)*.12+smoothstep(.62,.75,patchy)*.25);`).replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=vec3(1.,.66,.3)*litW+vec3(1.9,.52,.07)*ember;'); s.uniforms.halfs = U.half;
    };
    // 影子用同樣的變形,倒塌後的影子才會對
    const hDepth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, side: T.DoubleSide });
    hDepth.onBeforeCompile = s => {
      Object.assign(s.uniforms, U); s.vertexShader = s.vertexShader.replace('#include <common>', HEAD).replace('#include <begin_vertex>', BEND);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${N}varying vec4 vC;varying vec4 vP;uniform float uS,ex;uniform vec4 zone;`).replace('#include <map_fragment>', `float r=vC.y,age=vC.z,q=max(1.,.09/uS),lr=length(vP.xz),lv=r<zone.y?3.:r<zone.z?2.:0.;if(lv>1.5){${CUT}}`);
    };
    const tGeo = [Props.conifer(), Props.broad()];
    let props = [], many = 1;
    const TC = { ok: new T.Color(0x47693a), leaf: new T.Color(0x67843f), ash: new T.Color(0xa09482), burn: new T.Color(0x2b221b), down: new T.Color(0x7a6a45), snow: new T.Color(0xe4ebf0) }, eu = new T.Euler(), qt = new T.Quaternion(), tv = new T.Vector3(), ts = new T.Vector3();
    // 選落點時的紅色標記
    const mark = new T.Group(), mRed = new T.MeshBasicMaterial({ color: 0xff2a12, depthTest: false, transparent: true, fog: false }), mWhite = new T.MeshBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true, fog: false });
    { const cone = new T.ConeGeometry(3.1, 11, 32); cone.rotateX(Math.PI); cone.translate(0, 5.5, 0); const ball = new T.SphereGeometry(4, 32, 24); ball.translate(0, 13, 0); const eye = new T.SphereGeometry(1.7, 24, 16);
      const w = new T.Mesh(eye, mWhite); w.position.y = 13; mark.add(new T.Mesh(cone, mRed), new T.Mesh(ball, mRed), w); mark.children.forEach((m, i) => m.renderOrder = 5 + i); scene.add(mark); }
    let slip = null, pond = null, loss = null, map = null, houses = null, trees = null, mins = 0, lit = null; // mins:撞擊後幾分鐘;lit:火勢蔓延到每棟建築與每棵樹的時間
    const each = (o, f) => o && o.children.forEach(f);
    function paintTrees(front) {
      if (!trees) return; const count = [0, 0], ash = U.ash.value;
      map.trees.forEach(([x, z, s], i) => {
        const rg = Math.hypot(x, z), [r, ra] = d.at ? d.at(x, z) : [rg, rg], k = clamp((front - ra * S) / 12), kf = map.kinds[i] * 2, down = r < d.fell[kf] + (d.fell[kf + 1] - d.fell[kf]) * hash(x, z + 7) ** 1.5, gone = (rg < d.rim * 1.05 * Physics.rimAt(d, x, z) || r < d.r20 * .7) && front > 0;
        // 被震波推倒的樹朝外倒下;kind:針葉或闊葉
        const kind = map.kinds[i], m = trees.children[kind], n = count[kind]++, sm = slip?.at(x, z), go = sm ? clamp((front / 46 - sm[2] % 100) / 1.6) : 0; let lay = down ? k * 1.45 : 0, ox = x / (rg || 1), oz = z / (rg || 1), px = x, pz = z, size = gone ? 0 : s * S;
        // 走山上的樹跟著土石往下滑,大半被掩埋
        if (go > 0) { const [gx, gz] = slip.grad(x, z), g = Math.hypot(gx, gz) || 1, far = go * slip.half * .05 * (.4 + hash(z, x)); ox = -gx / g; oz = -gz / g; px += ox * far; pz += oz * far; lay = Math.max(lay, go * 1.3); if (hash(x, z) < .72) size *= 1 - go; }
        eu.set(oz * lay, x * 1.7, -ox * lay, 'XZY'); qt.setFromEuler(eu); ts.setScalar(size); m.setMatrixAt(n, m4.compose(tv.set(px * S, map.hill ? (map.hill.H(px, pz) + (go > 0 ? sm[0] * go : 0)) * S : .02, pz * S), qt, ts));
        const burnt = lit ? clamp((mins - lit.trees[i]) / 25) : 0; cc.copy(kind ? TC.leaf : TC.ok).offsetHSL((s - 1) * .05, 0, (s - 1) * .06).lerp(r < d.r20 ? TC.burn : TC.down, down ? k : 0).lerp(TC.burn, burnt * .9).lerp(sm?.[2] > 90 ? TC.snow : TC.down, go * .8); if (map.hill && map.hill.H(x, z) > map.hill.snow) cc.lerp(TC.snow, .6 * (1 - go)); else if (wx.white) cc.lerp(TC.snow, .6 * wx.white * (1 - burnt) * (1 - k * (down ? .7 : .2)));
        if (ash) { const { x: ax, z: az, k: gust } = Weather.wind, px = x * S - 62 * ax * gust * ash, pz = z * S - 62 * az * gust * ash, u = (px * ax + pz * az) / 1.75, v = pz * ax - px * az; cc.lerp(TC.ash, ash * .75 * Math.exp(-(u * u + v * v) / (38 + 88 * ash) ** 2)); }
        m.setColorAt(n, cc);
      });
      each(trees, m => { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; });
    }
    // 火從起火點往四周蔓延,時間與距離都照實際尺寸算。blaze.stat 為六小時內的統計
    let blaze = null;
    function kindle(w) {
      const homes = (map ? map.b : fake)?.homes || [], half = Math.min(map ? map.inner : 1e9, 230 / S), m = (c, lv) => map ? (x, z) => map.mask(x, z, c) > lv : () => false, wood = m(1, 100), near = (x, z) => [[0, 0], [30, 0], [-30, 0], [0, 30], [0, -30]].some(([a, b]) => wood(x + a, z + b));
      // 下雨時,屋外的火頭有一部分直接熄滅
      const seeds = [...fx.fires.map(f => [f.x / S, f.z / S]), ...(d.v > 300 && d.tnt > .02 ? Nature.lights(homes, d) : []), ...(fireK > .3 && near(0, 0) ? [[d.rim, 0], [-d.rim, 0], [0, d.rim], [0, -d.rim]] : [])].filter(([x, z], i) => !(near(x, z) && hash(i, 6.1) < .7 * w.wet));
      const r = Nature.burn({ half, homes, seeds, wood, grass: m(2, 100), water: m(0, 90), wx: w, wind: Weather.wind }); r.seeds = seeds;
      r.homes = Float32Array.from(homes, (h, i) => { if (h[2] < d.rim || hash(i, 3.7) < .3) return 1e5; const t = r.time(h[0], h[1]); return t < 1e4 ? t * (.75 + .5 * hash(i, 9.1)) : 1e5; }); r.n = r.homes.reduce((a, t) => a + (t < 360), 0); return r;
    }
    function ignite() {
      const homes = (map ? map.b : fake)?.homes || [], r = blaze = kindle(wx), seeds = r.seeds; lit = { homes: r.homes, trees: new Float32Array(map?.trees.length || 0).fill(1e5) };
      // 溼的時候慢多少:同樣的風、晴天的溼度再算一次
      r.dry = wx.wet || wx.white || wx.rh > 80 ? kindle({ ...wx, wet: 0, white: 0, rh: 50 }) : null;
      const sites = [], out = 1 - .25 * wx.wet; if (seeds.length) {
        homes.forEach((b, i) => { const x = b[0] * S, z = b[1] * S, t = lit.homes[i]; if (Math.hypot(x, z) < 260 && t < 1e4 && t > 4) sites.push({ x, z, w: clamp(b[4] * S, .8, 3), y: Math.min(b[3] * S * U.ex.value * .7, 7), on: t, off: t + (55 + 50 * hash(i, 5)) * out }); });
        map?.trees.forEach(([x, z], i) => { const wild = map.mask(x, z, 1) > 200; if (!wild && hash(i, 8.3) < .5) return; const t = r.time(x, z) * (.9 + .2 * hash(i, 2.2)); if (t > 9e4) return; lit.trees[i] = t; if ((wild || !homes.length) && t > 4) sites.push({ x: x * S, z: z * S, w: 1.1, y: 1.5, on: t, off: t + (40 + 40 * hash(i, 5)) * out }); });
      }
      // 樹林裡火燒過的時間畫成一張圖(每 2 分鐘一階),地面依序變黑
      U.scar.value?.dispose(); const n2 = 256, sc = new Uint8Array(n2 * n2).fill(255); if (map && seeds.length) for (let j = 0; j < n2; j++) for (let i = 0; i < n2; i++) { const x = ((i + .5) / n2 * 2 - 1) * map.inner, z = ((j + .5) / n2 * 2 - 1) * map.inner; if (map.mask(x, z, 1) > 100) sc[j * n2 + i] = Math.min(255, r.time(x, z) / 2); }
      U.scar.value = plain(sc, n2);
      // 畫得出來的火焰有限,從各時段平均挑選
      sites.sort((a, b) => a.on - b.on); const n = Math.min(sites.length, fx.max); fx.spread(Array.from({ length: n }, (_, i) => sites[Math.floor((i + .5) * sites.length / n)]));
      if (houses) { const at = houses.geometry.attributes.aB, st = (map ? map.b : fake).start; lit.homes.forEach((t, i) => at.array.fill(t, st[i], st[i + 1])); at.needsUpdate = true; }
    }
    const cc = new T.Color(), plain = (a, n, f = T.RedFormat) => { const t = new T.DataTexture(a, n, n, f); t.magFilter = t.minFilter = T.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; return t; };
    // 貼著地形起伏的災害範圍圈
    const ringMat = color => { const m = new T.MeshBasicMaterial({ color, side: T.DoubleSide, depthTest: false, transparent: true }); m.onBeforeCompile = s => { Object.assign(s.uniforms, U); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${TERR}uniform float uS,ex;`).replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.z+=terr(vec2(position.x,-position.y)/uS)*ex*uS;'); }; return m; };
    let fake = null, fresh = false, rings = new T.Group(), S = 1, d = null, water = false, labels = [];
    scene.add(rings);
    // 斜向撞擊時,地面上指出飛來方向的箭頭
    const arrow = new T.Mesh(new T.BufferGeometry(), ringMat(0xffffff)); arrow.rotation.x = -Math.PI / 2; arrow.position.y = .3; arrow.renderOrder = 3; arrow.frustumCulled = false; scene.add(arrow);
    function aimArrow() {
      arrow.visible = d.skew > 0; if (!arrow.visible) return; const [x, z] = d.dir, end = d.rim * S * Physics.rimAt(d, -x, -z) + 2.5, head = 7, long = 46, p = [], ix = [], n = 20;
      // s:往來向的距離;w:離中線的距離
      const add = (s, w) => p.push(-x * s - z * w, z * s - x * w, 0); add(end, 0); add(end + head, 4.4); add(end + head, -4.4); ix.push(0, 1, 2);
      for (let i = 0; i <= n; i++) { const s = end + head + (long - head) * i / n; add(s, 1.4); add(s, -1.4); if (i % 4 < 3 && i < n) { const o = 3 + i * 2; ix.push(o, o + 2, o + 1, o + 1, o + 2, o + 3); } }
      arrow.geometry.dispose(); arrow.geometry = new T.BufferGeometry(); arrow.geometry.setAttribute('position', new T.Float32BufferAttribute(p, 3)); arrow.geometry.setIndex(ix);
    }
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
    const HAZE = [.66, .61, .55], raw = [0, 0, 0]; let lift = 0, fireK = 0, power = 1, tide = 0, tick = 0, grit = 0, was = 0;
    const domes = Array.from({ length: 9 }, () => { const m = new T.Mesh(shock.geometry, shock.material.clone()); m.visible = false; scene.add(m); return m; });
    scene.add(shock, flash, streak);
    const m4 = new T.Matrix4(), hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
    const vn = (x, y) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); return mix(mix(hash(i, j), hash(i + 1, j), u), mix(hash(i, j + 1), hash(i + 1, j + 1), u), v); };
    // 坑緣高低不齊,坑壁有崩落的階地,坑外的噴出物堆成一道道土丘
    // r 為換算成圓坑後的半徑
    const height = (r, k, a = 0) => {
      const R = d.rim * S, D = d.depth * S;
      if (water && !loss?.dry) return 0; // 水面的空腔與波浪在著色器裡計算
      const q = r / R, x = Math.cos(a), z = Math.sin(a), edge = vn(x * 3.2 + 9, z * 3.2 + 9), lip = D * (.17 + .22 * edge);
      if (q < 1) return k * (lip * .6 * (Physics.lobe(d, x, z) - 1) * q ** 6 + -D + (D + lip) * q ** 2.3 + D * (.09 * Math.sin(q * 17 + edge * 5) * q * q * (1 - q) * 2 + .16 * (vn(x * q * 5 + 3, z * q * 5 + 3) - .5) * (1 - q * .6)));
      const lb = Physics.lobe(d, x, z), E = Math.max(d.ejecta * S * 1.2 * lb, R * (1.2 + .4 * lb)), out = clamp(1 - (r - R) / (E - R)), ray = vn(x * 6 + 20, z * 6 + 20);
      return k * (lip * (.4 + .6 * lb) * q ** -3 + D * .13 * out * out * (vn(x * r * .34 + 40, z * r * .34 + 40) - .32) * (.5 + ray) * clamp((q - 1) * 5));
    };
    function shapeGround(k) {
      const base = new T.Color(water ? 0x2f6d86 : 0xb3ab9d), pit = new T.Color(water ? 0x174458 : 0x5c4a3c), ej = new T.Color(0x9a8871), c = new T.Color(), R = d.rim * S, E = d.ejecta * S;
      for (let i = 0; i <= NR; i++) for (let j = 0; j <= NA; j++) {
        const o = (i * (NA + 1) + j) * 3, a = j / NA * Math.PI * 2, x = Math.cos(a), z = Math.sin(a), m = Physics.rimAt(d, x, z), l = rr[i] * mix(m, 1, ease(clamp((rr[i] / R - 1.5) / 6))), r = l / m, lb = Physics.lobe(d, x, z);
        pos[o] = l * x; pos[o + 2] = l * z; pos[o + 1] = height(r, k, a);
        c.copy(base);
        if (r < R && !water) c.lerp(pit, k * (.55 + .45 * (1 - r / R)));
        else if (!water && r < E * 1.3) { const ray = .6 + .4 * Math.sin(a * 11 + Math.sin(a * 5) * 3); c.lerp(ej, k * clamp(1 - (r - R) / (E * 1.3 * ray * lb - R)) ** .7 || 0); }
        col[o] = c.r; col[o + 1] = c.g; col[o + 2] = c.b;
      }
      gg.attributes.position.needsUpdate = gg.attributes.color.needsUpdate = true; gg.computeVertexNormals();
    }
    // 離落點 (x, z) 處的地面高度(場景單位)
    const at0 = () => map?.hill ? map.hill.H(U.off.value.x, U.off.value.y) : 0;
    const land = (x, z) => map?.hill ? (map.hill.H(x / S + U.off.value.x, z / S + U.off.value.y) - U.hP.value.z) * S : 0;
    const drop3 = o => { scene.remove(o); o.dispose?.(); };
    function raise(b) {
      if (houses) { scene.remove(houses); houses.geometry.dispose(); houses = null; } if (!b.idx.length) return;
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(b.pos, 3)); g.setAttribute('cen', new T.BufferAttribute(b.cen, 4)); g.setAttribute('top', new T.BufferAttribute(b.top, 1)); g.setAttribute('aB', new T.BufferAttribute(new Float32Array(b.top.length).fill(1e5), 1)); g.setIndex(new T.BufferAttribute(b.idx, 1));
      g.setAttribute('aD', new T.BufferAttribute(new Float32Array(b.top.length * 2), 2)); houses = new T.Mesh(g, hMat); houses.frustumCulled = false; houses.castShadow = houses.receiveShadow = true; houses.customDepthMaterial = hDepth; scene.add(houses);
    }
    // 車輛、路燈與電線桿;p 為 RealMap.street 的結果
    function street(p) {
      for (const o of props) { scene.remove(o); o.geometry.dispose(); o.material.dispose(); o.customDepthMaterial?.dispose(); } props = []; if (!p) return;
      for (const [kind, list] of [['car', p.cars], ['lamp', p.lamps], ['post', p.posts]]) if (list.length) { const o = Props.make(kind, list, U, TERR); props.push(o); scene.add(o); }
      if (p.lamps.length) { const o = Props.pools(p.lamps, U, TERR); props.push(o); scene.add(o); } thin();
    }
    const thin = () => props.forEach(o => { o.geometry.instanceCount = Math.ceil(o.userData.total * many); });
    // 地面的樣子:手繪風格的地圖或衛星影像
    const tx = c => { const t = new T.CanvasTexture(c); t.encoding = T.sRGBEncoding; t.anisotropy = 8; return t; };
    function skin(near, far, photo) { U.near.value?.dispose(); U.far.value?.dispose(); U.near.value = tx(near); U.far.value = tx(far); U.photo.value = photo ? 1 : 0; }
    // 換上新的地圖資料;null 代表沒有地圖,改用示意街區
    function setMap(m) {
      if (houses) { scene.remove(houses); houses.geometry.dispose(); houses = null; } fake = null; each(trees, m => { m.dispose(); m.material.dispose(); }); if (trees) scene.remove(trees); trees = null; street(null);
      slip = pond = loss = null; U.sl.value.y = 0; U.snow.value = m?.hill?.snow ?? 1e6; span3(null); for (const k of ['near', 'far', 'hgt', 'seaN', 'seaF', 'slT', 'wood', 'scar']) { U[k].value?.dispose(); U[k].value = null; } U.hP.value.set(0, 1, 0, 1); map = m; U.mapOn.value = m ? 1 : 0; if (!m) return;
      skin(m.near, m.far, false); U.half.value.set(m.inner, m.outer);
      pond = m.lake; const sea = d => { const t = new T.DataTexture(new Uint8Array(d.buffer), 512, 512); t.magFilter = t.minFilter = T.LinearFilter; t.needsUpdate = true; return t; }; U.seaN.value = sea(m.sea[0]); U.seaF.value = sea(m.sea[1]);
      if (m.hill && !window.WebGL2RenderingContext) m.hill = null; // 舊瀏覽器無法在頂點著色器讀高度圖,改用平地
      if (m.hill) { const { data, n, R } = m.hill, h = new Uint16Array(n * n); for (let i = 0; i < h.length; i++) h[i] = T.DataUtils.toHalfFloat(T.MathUtils.clamp(data[i], -6e4, 6e4)); const t = new T.DataTexture(h, n, n, T.RedFormat, T.HalfFloatType); t.magFilter = t.minFilter = T.LinearFilter; t.needsUpdate = true; U.hgt.value = t; U.hP.value.set(1, R, 0, 1); }
      { const n = 512, w = new Uint8Array(n * n * 2), c = 2 * m.inner / n; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = (i + .5) * c - m.inner, z = (j + .5) * c - m.inner; if (m.mask(x, z, 1) > 200) { w[(j * n + i) * 2] = 255; w[(j * n + i) * 2 + 1] = 255 * clamp(kindAt(x, z)); } } U.wood.value = plain(w, n, T.RGFormat); }
      raise(m.b); span3(m.bridges);
      if (m.trees.length) {
        // 同一片樹林的樹種相近
        m.kinds = m.trees.map(([x, z]) => kindAt(x, z) + (hash(x, z) - .5) * .5 > .5 ? 1 : 0); trees = new T.Group(); scene.add(trees);
        tGeo.forEach((g, k) => { const t = new T.InstancedMesh(g, new T.MeshStandardMaterial({ roughness: 1, flatShading: true, vertexColors: true }), Math.max(1, m.kinds.filter(q => q === k).length)); t.count = m.kinds.filter(q => q === k).length; t.frustumCulled = false; t.castShadow = t.receiveShadow = true; trees.add(t); });
      }
      street(m.props);
    }
    // ---------- 橋梁與高架道路 ----------
    let deck = null, legs = null, sway = null;
    function span3(b) {
      for (const o of [deck, legs]) if (o) { scene.remove(o); o.geometry.dispose(); o.material.dispose(); o.dispose(); } deck = legs = sway = null; if (!b) return;
      const make = (g, n) => { const o = new T.InstancedMesh(g, new T.MeshStandardMaterial({ vertexColors: true, roughness: .92, flatShading: true }), n); o.frustumCulled = false; o.castShadow = o.receiveShadow = true; scene.add(o); return o; }; deck = make(Props.deck(), b.spans.length); legs = make(Props.leg(), b.spans.length);
    }
    const ua = new T.Vector3(), ub = new T.Vector3(), un = new T.Vector3(), uy = new T.Vector3(0, 1, 0), mb = new T.Matrix4();
    function paintSpans(front) {
      if (!deck) return; const list = map.bridges.spans, ex = U.ex.value, z0 = U.hP.value.z, [ox, oz] = [U.off.value.x, U.off.value.y]; if (!sway) sway = list.map(q => [Works.strain(q, d), d.at ? d.at(q.x, q.z)[1] : Math.hypot(q.x, q.z)]);
      deck.visible = legs.visible = S > .03;
      list.forEach((q, i) => {
        const [k, A] = sway[i], age = (front - A * S) / 46, rg = Math.hypot(q.x, q.z) || 1, px = q.x / rg, pz = q.z / rg; let ya = q.a[2], yb = q.b[2], push = 0, roll = 0, size = 1;
        if (age > 0 && k) {
          if (k > 2) size = 0; else if (k > 1) { const f = clamp(age / (.7 + .5 * q.v)) ** 2, e = 1 - (1 - clamp(age / 1.4)) ** 2, both = q.u < .55; ya += (q.a[3] + .4 - ya) * (both || q.v < .5 ? f : 0); yb += (q.b[3] + .4 - yb) * (both || q.v >= .5 ? f : 0); push = (1 + 5 * q.v) * e; roll = (q.u - .4) * .7 * f; }
          else { const e = clamp(age / .8); push = .9 * q.u * e; ya -= .7 * q.v * e; roll = (q.v - .5) * .08 * e + .02 * Math.sin(age * 12) * Math.exp(-age * 2); }
        }
        // 高度:地形照比例,橋面離地的部分和建築一樣放大
        const Y = (y, g) => (g - z0 + (y - g) * ex) * S; ua.set((q.a[0] + px * push - ox) * S, Y(ya, q.a[3]), (q.a[1] + pz * push - oz) * S); ub.set((q.b[0] + px * push - ox) * S, Y(yb, q.b[3]), (q.b[1] + pz * push - oz) * S);
        tv.copy(ub).sub(ua); const len = tv.length() || 1e-3; tv.divideScalar(len); un.crossVectors(tv, uy).normalize(); ts.crossVectors(un, tv); mb.makeBasis(tv, ts, un); qt.setFromRotationMatrix(mb); if (roll) { eu.set(roll, 0, 0); qt.multiply(new T.Quaternion().setFromEuler(eu)); }
        ts.set(len * 1.004, S * ex * size, q.w * S).multiplyScalar(size || 0); if (!size) ts.setScalar(0); deck.setMatrixAt(i, m4.compose(tv.copy(ua).add(ub).multiplyScalar(.5), qt, ts)); deck.setColorAt(i, cc.set(q.rail ? 0xa39482 : 0xffffff).multiplyScalar(k > 1 && age > 0 ? .62 : k && age > 0 ? .85 : 1));
        // 橋墩立在每一跨的前端;橋斷了多半還留著一截
        const hi = (q.a[2] - q.a[3]) * ex, stump = k > 2 && age > 0 ? 0 : k > 1 ? 1 - clamp(age / 1.2) * (.2 + .6 * q.u) : 1; eu.set(k > 1 ? pz * .25 * q.v * clamp(age) : 0, Math.atan2(-(q.b[1] - q.a[1]), q.b[0] - q.a[0]), k > 1 ? -px * .25 * q.v * clamp(age) : 0, 'XYZ'); qt.setFromEuler(eu); ts.set(S * Math.min(2.4, 1 + q.w * .07), hi > 2 ? hi * S * stump : 0, q.w * .62 * S); if (hi <= 2 || !stump) ts.setScalar(0); legs.setMatrixAt(i, m4.compose(tv.set((q.a[0] - ox) * S, (q.a[3] - z0) * S, (q.a[1] - oz) * S), qt, ts));
      });
      deck.instanceMatrix.needsUpdate = legs.instanceMatrix.needsUpdate = true; if (deck.instanceColor) deck.instanceColor.needsUpdate = true;
    }
    // ---------- 潰堤 ----------
    let burst = null, wave0 = 0, run = 0; // burst:洪水的計算;run:潰堤後幾秒(動畫裡以快轉呈現)
    function spill() {
      burst = null; U.fw.value.set(0, 0, 1, 0); if (!map?.dam) return; const b = Works.breach(map.dam, d); if (!b.broke) return;
      wave0 = d.at ? d.at(map.dam.x, map.dam.z)[1] : Math.hypot(map.dam.x, map.dam.z); burst = Works.flood(map, map.dam, b, Math.min(400 / S, map.outer * .97));
    }
    function flow() {
      if (!burst) return; if (!burst.done) { burst.step(7); if (!burst.done) return; }
      if (!U.fw.value.x) { U.fT.value?.dispose(); const t = U.fT.value = new T.DataTexture(Uint16Array.from(burst.map, v => T.DataUtils.toHalfFloat(clamp(v, -6e4, 6.5e4))), burst.n, burst.n, T.RGBAFormat, T.HalfFloatType); t.magFilter = t.minFilter = T.LinearFilter; t.needsUpdate = true; U.fw.value.x = burst.half; U.fw.value.z = Math.max(300, burst.tau); shade = true; }
    }
    const kindAt = (x, z) => vn(x / 90 + 5, z / 90);
    const span = q => q.span || Math.max(q.r1, q.rim * 2.2);
    // 斷成多塊時:把災害圖放進著色器,並把其他碎塊的坑畫成一張貼圖
    let strewn = [];
    function pits() {
      U.pit.value?.dispose(); U.pit.value = null; U.fD.value?.dispose(); U.fD.value = null; U.pH.value = U.fH.value = 0; strewn = []; if (!d.field) return;
      { const { N, H, D, A } = d.field, h = new Uint16Array(N * N * 2), f = T.DataUtils.toHalfFloat; for (let i = 0; i < N * N; i++) { h[i * 2] = f(Math.min(D[i] / H, 9)); h[i * 2 + 1] = f(Math.min(A[i] / H, 9)); } const t = U.fD.value = new T.DataTexture(h, N, N, T.RGFormat, T.HalfFloatType); t.magFilter = t.minFilter = T.LinearFilter; t.needsUpdate = true; U.fH.value = H; }
      // 太小的坑放大到看得見
      const see = 260 / S, half = Math.min(see, d.field.H); strewn = (d.pieces || []).slice(1).filter(p => Math.max(Math.abs(p.x), Math.abs(p.z)) < half).map(p => [p.x, p.z, Math.max(p.rim, .8 / S), p]);
      if (water || !strewn.length) return; const cv = document.createElement('canvas'), n = cv.width = cv.height = 2048, g = cv.getContext('2d'), q = n / 2 / half; g.fillStyle = '#000'; g.fillRect(0, 0, n, n); g.globalCompositeOperation = 'lighter';
      const blob = (x, y, r, c, k) => { const s = g.createRadialGradient(x, y, 0, x, y, r); s.addColorStop(0, c); s.addColorStop(k, c); s.addColorStop(1, '#000'); g.fillStyle = s; g.fillRect(x - r, y - r, 2 * r, 2 * r); };
      const [ax, az] = d.axis || d.dir, turn = Math.atan2(az, ax), long = Math.sqrt(d.asp);
      for (const [x, z, r] of strewn.slice(0, 1500)) { g.setTransform(1, 0, 0, 1, n / 2 + x * q, n / 2 + z * q); g.rotate(turn); g.scale(long, 1 / long); blob(0, 0, Math.max(2, r * q * 2.4), '#0d0', .3); blob(0, 0, Math.max(1.2, r * q), '#e00', .62); if (r * q > 2.5) { const R = r * q * 1.5, s = g.createRadialGradient(0, 0, 0, 0, 0, R); s.addColorStop(0, '#000'); s.addColorStop(.5, '#000'); s.addColorStop(.68, '#00e'); s.addColorStop(1, '#000'); g.fillStyle = s; g.fillRect(-R, -R, 2 * R, 2 * R); } }
      const t = U.pit.value = new T.CanvasTexture(cv); t.flipY = false; t.anisotropy = 8; U.pH.value = half;
    }
    // 災害圖上某個程度的邊界(marching squares),線寬以場景單位計
    function outline(lv) {
      const { N, H, D, cell } = d.field, p = [], ix = [], w = .42, X = i => ((i + .5) * cell - H) * S, seg = (a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy); if (l < 1e-4) return; const nx = -dy / l * w, ny = dx / l * w, ex = dx / l * .15, ey = dy / l * .15, o = p.length / 3; p.push(a[0] + nx - ex, -(a[1] + ny - ey), 0, a[0] - nx - ex, -(a[1] - ny - ey), 0, b[0] + nx + ex, -(b[1] + ny + ey), 0, b[0] - nx + ex, -(b[1] - ny + ey), 0); ix.push(o, o + 1, o + 2, o + 2, o + 1, o + 3); };
      for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) {
        const o = j * N + i, v = [D[o], D[o + 1], D[o + N + 1], D[o + N]], q = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]], cut = []; for (let k = 0; k < 4; k++) { const a = v[k], b = v[k + 1 & 3]; if (a < lv !== b < lv) { const f = (lv - a) / (b - a), A = q[k], B = q[k + 1 & 3]; cut.push([X(A[0] + (B[0] - A[0]) * f), X(A[1] + (B[1] - A[1]) * f)]); } }
        if (cut.length > 1) seg(cut[0], cut[1]); if (cut.length > 3) seg(cut[2], cut[3]);
      }
      // 格子太粗畫不出來的小圈,每塊各畫一個
      for (const q of (d.pieces || []).slice(0, 160)) { const r = q.r1 * lv / d.r1; if (r > 3 * cell || r * S < .5) continue; const o = r + 1.5 * cell; if ([[o, 0], [-o, 0], [0, o], [0, -o]].every(([a, b]) => d.at(q.x + a, q.z + b)[0] < lv)) continue; for (let k = 0; k < 24; k++) { const c = t => [(q.x + r * Math.cos(t * Math.PI / 12)) * S, (q.z + r * Math.sin(t * Math.PI / 12)) * S]; seg(c(k), c(k + 1)); } }
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setIndex(ix); return g;
    }
    // 沿著 a 方向,災害範圍最遠到哪裡(公尺)
    const rimOf = (lv, a) => { const c = Math.cos(a), z = Math.sin(a), M = 100 / S * 1.2; for (let r = M; r > 0; r -= M / 240) if (d.at(r * c, r * z)[0] < lv) return r; return d.pieces ? d.pieces[0].r1 * lv / d.r1 : lv; };
    return {
      scene, cam, cur, span, skin, quality(q) {
        fx.level(q); fresh = true; many = Effects.LEVEL[q].p; thin(); const n = Effects.LEVEL[q].shadow; every = q === 'high' ? 2 : 4;
        sun.castShadow = n > 0; if (n && sun.shadow.mapSize.x !== n) { sun.shadow.mapSize.set(n, n); sun.shadow.map?.dispose(); sun.shadow.map = null; } shade = true;
      },
      light(L) {
        light = L; sun.position.copy(L.dir).multiplyScalar(430); sun.color.setRGB(...L.color); sun.intensity = L.power; fill.color.setRGB(...L.fillColor); fill.groundColor.setRGB(.5, .46, .42); fill.intensity = L.fill;
        U.lamps.value = L.lamps; dome.U.zen.value.fromArray(L.zen); dome.U.sunD.value.copy(L.sun); dome.U.sunC.value.set(1, .62 + .3 * L.day, .3 + .45 * L.day).multiplyScalar(L.up ? .5 + .5 * L.dusk : 0); dome.U.night.value = L.lamps; dome.U.cover.value = L.cover ?? .25; dome.U.veil.value = L.veil || 0; U.skyH.value.set(...L.hor.map(v => v ** 2.2)); U.skyZ.value.set(...L.zen.map(v => v ** 2.2)); fx.light(L); shade = true;
      },
      // 天氣:風向改變時,火勢與落塵也要重算
      weather(w) { wx = w; const { x, z, k } = Weather.wind; U.wnd.value.set(x, z, k); U.damp.value.set(w.snow ? 0 : w.wet, w.white); lit = null; this.lf = null; shade = true; },
      // 影子只在畫面有變動時重畫
      shadows(t) { const live = t > 0 && t < 5; if (live && every > 1 && ++this.sk % every) return false; const on = shade || live; shade = false; return on && sun.castShadow; }, sk: 0, lens: null, get labels() { return labels; }, info: '',
      // 選落點時平移地圖,x、z 為落點離地圖原點的公尺數
      slide(x, z) { U.off.value.set(x, z); U.hP.value.z = at0(); houses?.position.set(-x * S, 0, -z * S); trees?.position.set(-x * S, -U.hP.value.z * S, -z * S); if (deck) paintSpans(this.lf ?? 0); for (const o of props) o.position.set(-x * S, 0, -z * S); for (const l of labels) l.p.y = 1 + land(l.p.x, l.p.z); shade = true; },
      // 找一個不會被高樓擋住落點的觀看方位,最多偏離 from 多少由 turn 決定
      get dam() { return burst ? map.dam : null; },
      clearView(from, turn = Math.PI) {
        if (burst) { from = Math.atan2(map.dam.toe[0] - map.dam.edge[0], map.dam.toe[1] - map.dam.edge[1]) + .5; turn = .6; }
        const homes = (map ? map.b : fake)?.homes || [], far = 300; let best = from, low = Infinity;
        for (let i = 0; i < 24; i++) {
          const off = Math.ceil(i / 2) * Math.PI / 12; if (off > turn) break; const az = from + (i % 2 ? 1 : -1) * off, ux = Math.sin(az), uz = Math.cos(az); let c = i * .15; for (let f = 20; f < far; f += 14) c += Math.max(0, land(ux * f, uz * f) - f * .42) * .5;
          for (const [x, z, r, h, w] of homes) {
            if (r < d.r20 || r * S > far) continue; const f = (x * ux + z * uz) * S, side = Math.abs(x * uz - z * ux) * S - w * S; if (f < 0 || side > 26) continue;
            const over = h * S * U.ex.value + land(x * S, z * S) - f * .42; if (over > 0) c += Math.min(over, 60) * (side > 0 ? .6 * (1 - side / 26) : 1);
          }
          if (c < low) { low = c; best = az; }
        }
        return best;
      },
      // 從 az 方位看落點時,仰角要多高才不會被房屋擋住
      above(az) {
        const ux = Math.sin(az), uz = Math.cos(az); let up = 0; for (const [x, z, r, h, w] of (map ? map.b : fake)?.homes || []) { const f = (x * ux + z * uz) * S, side = Math.abs(x * uz - z * ux) * S - w * S; if (f < 6 || f > 115 || side > 7 || r < d.rim) continue; up = Math.max(up, Math.atan2(h * S * U.ex.value + land(x * S, z * S) - 5, f)); } return up;
      },
      pick(x, y) { const r = new T.Raycaster(); r.setFromCamera({ x, y }, cam); const p = r.ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), 0), new T.Vector3()); return p && Math.hypot(p.x, p.z) < 650 ? [p.x / S, p.z / S] : null; },
      // m:地圖資料、'wait'(載入中)或 null(無法取得)
      build(data, isWater, ringList, m) {
        const real = m && m !== 'wait' ? m : null; if (real !== map) setMap(real);
        lit = null; d = data; water = isWater; S = 100 / span(d); U.off.value.set(0, 0); U.hP.value.z = at0(); this.lb = null; this.ld = null;
        pits(); U.zone.value.set(d.rim, d.r20, d.r5, d.r1); U.ej.value = d.ejecta; U.uS.value = S; U.fell.value.set(...d.fell); sway = null; spill(); run = 0; U.ob.value.set(...(d.axis || d.dir), Math.sqrt(d.asp), d.lean ?? d.skew); U.pl.value.set(d.bed?.sx || 0, d.bed?.sz || 0, d.bed && map?.hill ? d.bed.mid : 0, 0); U.plR.value = d.rim; loss = water && real ? Nature.drain(pond, d) : null; U.wet.value = water && !loss?.dry ? 1 : 0; slip = null; U.sl.value.y = U.gH.value.x = 0; // 湖水全乾時,照陸地的撞擊坑畫
        const ex = U.ex.value = clamp(.1 / S, 1, 3); U.hP.value.w = 1 / ex; fresh = shade = true;
        rr.length = 0; const R = d.rim * S;
        for (let i = 0; i <= NR; i++) rr.push(i <= 60 ? i / 60 * R * 1.5 : R * 1.5 * Math.pow(1400 / (R * 1.5), (i - 60) / (NR - 60)));
        const ext = 190 / S, pitch = Math.max(24, ext * 2 / 84);
        const wide = pitch >= 1000 ? (pitch / 1000).toFixed(1) + tr(' 公里') : Math.round(pitch / 10) * 10 + tr(' 公尺');
        this.info = m === 'wait' ? tr('正在載入當地地圖') : real ? (real.b.total ? tr('真實街道與建築') + (ex > 1.05 ? tr(',建築高度放大 {0} 倍', ex.toFixed(1)) : '') : tr('真實地圖,這一帶沒有建築資料')) : isWater ? tr('海面示意') : pitch < 60 ? tr('示意街區,每棟建築寬約 15 公尺') : tr('示意街區,每個方塊代表約 {0}見方的街廓', wide);
        if (!water && !m) {
          const n = Math.ceil(ext / pitch), list = [], w = pitch * .32;
          for (let x = -n; x <= n; x++) for (let y = -n; y <= n; y++) {
            const px = (x + .5) * pitch, pz = (y + .5) * pitch, r = Math.hypot(px, pz); if (r > ext || hash(x, y + 9) < .07) continue;
            const top = 5 + 17 * hash(x + 3, y) ** 2 + (hash(y, x) > .98 ? 22 : 0);
            list.push({ rings: [[[-w, -w], [w, -w], [w, w], [-w, w]].map(([a, b]) => new T.Vector2(px + a, pz + b))], cx: px, cy: pz, top, bot: 0, a: 4 * w * w });
          }
          fake = RealMap.extrude(list); raise(fake);
          const roads = []; if (pitch < 60) for (let i = -n; i <= n; i++) { roads.push([[-ext, i * pitch, ext, i * pitch], 7, i % 3 === 0], [[i * pitch, -ext, i * pitch, ext], 7, i % 3 === 0]); } street(RealMap.street(roads, ext * .95));
        } else if (!real) street(null); if ((water || m) && !real && houses) { scene.remove(houses); houses.geometry.dispose(); houses = fake = null; }
        if (houses) {
          houses.scale.setScalar(S); const at = houses.geometry.attributes.aD, b = map ? map.b : fake;
          for (let i = 0; i < b.homes.length; i++) { const [x, z, r, , w] = b.homes[i], [e, f] = d.home ? d.home(x, z, w) : [r, r]; for (let k = b.start[i]; k < b.start[i + 1]; k++) { at.array[k * 2] = e; at.array[k * 2 + 1] = f; } } at.needsUpdate = true;
        } for (const o of props) { o.scale.setScalar(S); o.visible = S > .075; }
        rings.children.forEach(m => { m.geometry.dispose(); m.material.dispose(); }); rings.clear();
        aimArrow();
        // 斜向撞擊時,標籤避開飛來的那一側;al:標籤往左挪自身寬度的幾倍
        const sg = d.right ? 1 : -1, fly = Math.atan2(d.dir[1], d.dir[0]), spots = d.skew ? [[fly + sg * 1.571, .5], [fly - sg * .5, +!d.right], [fly + sg * .35, +!d.right], [fly + sg * 2.3, +d.right]] : [[2.5, 1], [-.95, 0], [-.15, 0], [2.3, 1]];
        labels = ringList.map(([r, c, t], i) => {
          const lv = i && d.field ? [0, d.r20, d.r5, d.r1][i] : 0, q = r * S, m = new T.Mesh(lv ? outline(lv) : new T.RingGeometry(Math.max(0, q - .8), q, 160), ringMat(c)); m.frustumCulled = false;
          if (!i && d.asp > 1) { const p = m.geometry.attributes.position; for (let j = 0; j < p.count; j++) { const x = p.getX(j), y = p.getY(j), f = x || y ? Physics.rimAt(d, x, -y) : 1; p.setXY(j, x * f, y * f); } }
          m.rotation.x = -Math.PI / 2; m.position.y = .3; m.renderOrder = 2; rings.add(m);
          const [a, al] = spots[i], q2 = lv ? rimOf(lv, a) * S : i ? q : q * Physics.rimAt(d, Math.cos(a), Math.sin(a)); return { t, c, al, low: al === .5, p: new T.Vector3(q2 * Math.cos(a), 1, q2 * Math.sin(a)) };
        });
      },
      // 災後時間(分鐘),只在動畫結束後有作用
      after(m) { mins = m; if (m && burst) { while (!burst.done) burst.step(500); flow(); } this.lf = null; shade = true; }, get map() { return map; }, get pond() { return pond; }, get loss() { return loss; }, get slip() { return slip; }, get burst() { return burst; },
      // 火災延燒的結果;需要時才算
      get blaze() { if (!lit && d && !water && !fresh) ignite(); return blaze; },
      // 湧浪溯上岸邊的高度:[公尺, 那是離落點多遠處的值, 隨距離衰減的次方]
      surge(v) { U.ru.value.set(...v); },
      think() { flow(); }, kindAt: (x, z) => kindAt(x, z) > .5 ? 1 : 0,
      // t:撞擊後秒數(動畫時間);負值為撞擊前;Infinity 為最終狀態
      update(t, now = 0) {
        const end = t === Infinity, pre = t === -Infinity, sc = cam.aspect < 1 ? 1.35 : 1, D = cur.dist * sc; let e = cur.el;
        // 山擋在鏡頭與落點之間時抬高鏡頭
        if (map?.hill) { let up = 0; for (let f = 12; f <= D; f += 8) up = Math.max(up, Math.atan2(land(Math.sin(cur.az) * f, Math.cos(cur.az) * f) + 5, f)); e = Math.min(1.5, Math.max(e, up + .06)); }
        // 低角度的鏡頭不鑽進房子裡
        if (cur.film) { const x = Math.sin(cur.az), z = Math.cos(cur.az), key = Math.round(cur.az * 40) + ',' + Math.round(D / 4); if (this.rk !== key) { this.rk = key; this.roof = 0; const X = x * D * Math.cos(e), Z = z * D * Math.cos(e); for (const b of (map ? map.b : fake)?.homes || []) if (Math.hypot(b[0] * S - X, b[1] * S - Z) < b[4] * S + 14) this.roof = Math.max(this.roof, b[3] * S * U.ex.value + land(b[0] * S, b[1] * S)); } lift = tick && now > tick ? lift + (this.roof - lift) * Math.min(1, (now - tick) * 3) : this.roof; if (lift > 0) e = Math.min(1.5, Math.max(e, Math.atan2(lift + 4, D))); }
        { const fov = cur.film?.fov || 42; if (cam.fov !== fov) { cam.fov = fov; cam.updateProjectionMatrix(); } }
        if (t > 0 && fresh) {
          const homes = (map ? map.b : fake)?.homes || []; fresh = false; lit = null;
          // 落地太慢就沒有火球,只有塵土
          fireK = clamp((d.v - 500) / 1500) * clamp((Math.log10(Math.max(d.tnt1, 1e-6)) + 3) / 2); power = clamp((Math.log10(Math.max(d.tnt, 1e-6)) + 4) / 5, .25, 1.3);
          slip = map?.hill && fireK + power > .4 ? Nature.slides(map.hill, { X: 100 / S, rim: d.rim, r1: d.r1, rain: wx.snow ? 0 : wx.wet, wet: (x, z) => map.mask(x, z, 0) > 90, snowy: (x, z) => wx.white > .5 || map.hill.H(x, z) > map.hill.snow + 60 || (map.mask(x, z, 1) > 150 && map.mask(x, z, 2) > 150) }) : null; U.slT.value?.dispose(); U.slT.value = null; U.sl.value.set(0, slip?.half || 0, slip ? slip.deep * .5 : 0);
          if (slip) { const h = Uint16Array.from(slip.data, T.DataUtils.toHalfFloat), x = U.slT.value = new T.DataTexture(h, slip.n, slip.n, T.RGBAFormat, T.HalfFloatType); x.magFilter = x.minFilter = T.LinearFilter; x.needsUpdate = true; }
          // 裂縫與液化;落得太慢的不會震裂地面
          const cr = !water && d.v > 300 && d.tnt > .02 ? Nature.crust(map, d.field ? { ...d, tnt: d.shake, r5: !d.pieces || d.shake === d.tnt ? d.r5 : d.pieces[0].r1 * d.r5 / d.r1 } : d, S, d.hard) : null; U.gnd.value?.dispose(); U.gnd.value = null; U.gH.value.set(cr?.half || 0, S);
          if (cr) { const x = U.gnd.value = new T.CanvasTexture(cr.cv); x.flipY = false; x.anisotropy = 8; }
          // 高溫燙到的水面:落點附近的河、湖會冒出蒸汽
          const wet = []; if (!water && map) for (let i = 0; i < 900 && wet.length < 40; i++) { const a = i * 2.4, r = Math.min(d.r5 * 1.1, map.inner) * Math.sqrt((i + .5) / 900), x = r * Math.cos(a), z = r * Math.sin(a); if (r > d.rim && map.mask(x, z, 0) > 100) wet.push([x * S, z * S]); }
          fx.build({ bits: strewn.slice(0, 110).map(([x, z, w, p]) => [x * S, z * S, clamp(w * S * 1.6, .8, 12), p.wait, clamp((p.v - 500) / 1500) * clamp((Math.log10(Math.max(p.E / Physics.TNT, 1e-6)) + 3) / 2)]), dir: d.axis || d.dir, skew: d.lean ?? d.skew, wet, dry: loss?.dry, slides: (slip?.list || []).map(l => ({ pts: l.pts.map(([x, z]) => [x * S, z * S]), w: l.w * S, t0: l.t0, dur: l.dur, snow: l.snow })), boils: (cr?.boils || []).map(([x, z, w]) => [x * S, z * S, w * S]),  R: water ? clamp(d.rim * S * .5, 4, 12) : Math.max(5, Math.min(24, d.rim * S * 1.3)), fire: fireK, water, unit: S, r20: d.r20 * S, r5: d.r5 * S, ej: d.ejecta * S, ground: land, trees: water || !map ? [] : map.trees.map(([x, z]) => { const r = Math.hypot(x, z), [e, f] = d.at ? d.at(x, z) : [r, r]; return [x * S, z * S, e * S, 5 * S, 1.2, f * S]; }), homes: water ? [] : homes.map(b => { const [e, f] = d.home ? d.home(b[0], b[1], b[4]) : [b[2], b[2]]; return [b[0] * S, b[1] * S, e * S, b[3] * S * U.ex.value, b[4] * S, f * S]; }).filter(b => b[2] < d.r5 * S) });
        }
        // 先猛烈再漸弱的地面震動
        const sh = !end && t > 0 && t < 3 ? power * (3.6 * Math.exp(-t * 2.6) + .8 * (1 - t / 3)) : 0, wob = f => Math.sin(t * f) * .6 + Math.sin(t * f * 1.73 + 1) * .4, sx = sh && sh * wob(61), sy = sh && sh * wob(83);
        cam.position.set(D * Math.cos(e) * Math.sin(cur.az) + sx, D * Math.sin(e) + sy, D * Math.cos(e) * Math.cos(cur.az)); cam.lookAt(sx * .4, (cur.film ? cur.film.look : pre ? 0 : 4) + sy * .4, 0); U.eye.value.copy(cam.position); mark.visible = pre; mark.scale.setScalar(cur.dist / 270);
        const k = end ? 1 : clamp(t / .7), front = end ? 1e4 : t < 0 ? 0 : t * 46;
        if (this.lk !== k || this.ld !== d) { shapeGround(k); this.lk = k; this.ld = d; }
        if (!end) mins = 0; if (end && mins > 0 && !lit && !water) ignite(); U.sl.value.x = end ? 1e3 : Math.max(0, t); if (loss || pond || !burst) U.low.value = loss ? loss.low * 4 / 255 * (end ? 1 : clamp((t - .6) / 7)) : 0; U.mins.value = mins; fx.mins = mins; fx.wash = wx.wet; U.ash.value = water ? 0 : clamp(power * .9, .25, 1) * (1 - .6 * wx.wet) * (1 - Math.exp(-mins / 55));
        if (!end || this.lf !== front || this.lb !== d) { paintTrees(front); paintSpans(front); this.lf = front; this.lb = d; }
        // 洪水:動畫裡一秒當二十秒看,結束後照災後時間走;沒拉動時間時繼續流到十分鐘
        if (burst) { if (pre || t <= 0) run = 0; else if (!end) run = Math.max(0, t - wave0 * S / 46 - .8) * 20; else run = mins >= 1 ? 180 + mins * 60 : Math.max(180, run >= 600 ? 600 : run + clamp(now - tick, 0, .1) * 20); U.fw.value.y = run; if (burst.done && !loss && !pond) U.low.value = map.dam.deepest * .92 * (1 - Math.exp(-run / burst.tau)) * 4 / 255; }
        U.front.value = front / S; U.kk.value = k; U.pl.value.w = !water && d.bed && map?.hill ? k : 0;
        // 波浪的時鐘在動畫結束後繼續走,直到水面平靜
        if (pre || t <= 0) tide = 0; else if (!end) tide = t; else if (mins > 1) tide = 60; else tide = tide ? Math.min(60, tide + clamp(now - tick, 0, .1)) : 60; tick = now; U.tm.value = now % 1e3;
        {
          const R = Math.max(2, d.rim * S), deep = Math.min(d.depth * S, 26), a = tide, big = water ? clamp(deep * .3, .5, 3.6) : .55 * power, calmed = clamp((40 - a) / 25);
          const open = !water || !a ? 0 : a < .35 ? Math.sin(a / .35 * Math.PI / 2) : Math.exp(-(a - .35) * .85) * Math.cos((a - .35) * 2.1);
          U.wv.value.set(a >= 60 ? 0 : (a - (water ? .5 : 0)) * 23, big, water ? clamp(R * .32, 2, 5) : 1.6, water && a > 0 && a < 60 ? 1 : 0); U.cav.value.set(open * deep, Math.exp(-a / 14) * calmed, R);
        }
        rings.children.forEach((m, i) => { m.material.opacity = pre ? .75 : end ? 1 : clamp((front - labels[i].p.length()) / 10); });
        arrow.material.opacity = pre || end ? .95 : clamp((t - 4.5) / 1.5);
        shock.visible = !end && t > 0 && front < 220; shock.scale.setScalar(Math.max(.01, front)); shock.material.uniforms.a.value = clamp(1.2 - front / 150) * power;
        domes.forEach((m, i) => { const p = !end && t > 0 && d.pieces?.[i + 1], r = p ? (t - p.wait) * 46 : 0, far = p ? Math.max(6, p.r1 * S * 1.6) : 1; m.visible = r > 0 && r < far && p.v > 340; if (!m.visible) return; m.position.set(p.x * S, land(p.x * S, p.z * S), p.z * S); m.scale.setScalar(r); m.material.uniforms.a.value = (1 - r / far) * power; });
        const live = !end && t > 0; const quick = cur.film ? 2.6 : 1; flash.visible = live && t * quick < 1.6 && fireK > 0; flash.position.set(0, 5, 0); flash.scale.setScalar(60 + 300 * clamp(t * 9)); flash.material.opacity = fireK * clamp(1 - t * quick / 1.6) ** 2;
        white.visible = live && t < .8 && fireK > 0; white.material.uniforms.a.value = fireK * (t < .03 ? 1 : cur.film ? Math.exp(-(t - .03) * 16) : t < .05 ? 1 : Math.exp(-(t - .05) * 6) * clamp((.8 - t) * 4)) * .95;
        const flick = .85 + .15 * Math.sin(now * 13) * Math.sin(now * 7.3); lamp.position.set(0, 14 + Math.min(40, Math.max(0, t) * 12), 0); lamp.intensity = live ? fireK * (water ? .9 : 2.2) * Math.exp(-t / 1.5) : end && !water ? fireK * (.22 + .2 * light.lamps) * flick * Math.exp(-mins / 80) : 0;
        const murk = water || t <= 0 ? 0 : (.25 + .55 * fireK) * (end ? .75 * Math.exp(-mins / (90 - 60 * wx.wet)) : clamp(t / 3)); for (let i = 0; i < 3; i++) raw[i] = mix(light.hor[i], HAZE[i] * light.shade[i], murk); dome.U.hor.value.fromArray(raw); dome.U.murk.value = murk; dome.U.inv.value.copy(cam.projectionMatrixInverse); cam.updateMatrixWorld(); dome.U.wm.value.copy(cam.matrixWorld); scene.fog.color.setRGB(...raw).convertSRGBToLinear(); const thick = Math.max(wx.fog, wx.wet * (wx.snow ? .6 : .4)); scene.fog.near = mix(170, 40, thick) - 60 * murk * (1 - thick * .6); scene.fog.far = mix(950, 540, thick); drops.update(wx, cam, now, light, many * (pre ? .45 : 1), Weather.wind);
        U.fireK.value = fireK; U.wave.value = live ? clamp(1 - front / 130) * .8 : 0; U.hot.value = t <= 0 ? 0 : water ? (end ? .75 * Math.exp(-mins / 7) * Math.min(1, fireK * 1.3) : clamp(t / .8) * mix(.75 * Math.min(1, fireK * 1.3), 1, clamp((9 - t) / 5))) : fireK * (end ? .3 * Math.exp(-mins / 40) : .3 + .9 * Math.exp(-t / 3));
        fx.update(t, now, cam);
        // 後製:火球與火場上方的熱氣、地面震動的殘影、撞擊後噴到鏡頭上的塵土
        {
          const pt = (x, y, z) => { const p = new T.Vector3(x, y, z).project(cam); return p.z < 1 ? [p.x / 2 + .5, p.y / 2 + .5, .5 / Math.max(1, cam.position.distanceTo(tv.set(x, y, z)) * .384)] : null; }, heat = [], put = (x, y, z, r, a) => { const p = pt(x, y, z); if (p && a > .02) heat.push([p[0], p[1], r * p[2] * 2, a]); };
          if (live) { const up = 1 - Math.exp(-t / 2); put(0, 8 + 60 * up, 0, 22 + 26 * up, fireK * .9 * Math.exp(-t / 5)); } if (t > 0 && !water) put(0, 5, 0, d.rim * S * 1.6, U.hot.value * .5);
          if (t > 0 && fireK > .15) for (const f of (end ? fx.burning() : t > 2 ? fx.fires : []).slice(0, 6 - heat.length)) put(f.x, land(f.x, f.z) + f.y + 5, f.z, 7 + 3 * f.w, .4);
          const arrive = D / 46, spray = live ? clamp((t - arrive * .55) / 1.2) : 0; if (live) grit = spray * clamp(power) * (d.v > 300 ? 1 : 0); else if (pre) grit = 0; else grit = Math.max(0, grit - clamp(now - was, 0, .1) / 14); was = now;
          this.lens = t > 0 || light.lamps > .3 ? { glow: (.35 + .45 * light.lamps) + (live ? .5 * fireK * Math.exp(-t / 3) : 0), lim: mix(.9, .74, light.lamps), warm: (1 - light.lamps) * (live ? clamp((t - .25) / .6) : 1), motion: sh ? [sx * .011, sy * .016] : [0, 0], heat, mud: grit * (water ? .55 : .9) * Math.exp(-mins / 4), haze: water ? [1.25 * light.shade[0], 1.5 * light.shade[1], 1.8 * light.shade[2]] : light.shade } : null;
        }
        streak.visible = !pre && t < .06 && (!(d.n > 1) || d.v > 500); const y = Math.max(0, -t / .45) * 420; const el = d.deg * Math.PI / 180; tv.set(-d.dir[0] * Math.cos(el), Math.sin(el), -d.dir[1] * Math.cos(el)); streak.quaternion.setFromUnitVectors(ts.set(0, 1, 0), tv); streak.position.copy(tv).multiplyScalar(y); streak.scale.set(1, 160, 1);
      }
    };
  }
  return { Globe, Chase, Site, clamp, mix };
})();
