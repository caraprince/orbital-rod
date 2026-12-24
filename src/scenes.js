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
    const mat = new T.MeshStandardMaterial({ color, metalness: .75, roughness: .38 }), U = mat.userData = { heat: { value: 0 }, even: { value: 0 }, down: { value: new T.Vector3(0, -1, 0) }, span: { value: new T.Vector2(shape === 'sphere' ? -1.9 : -4.5, shape === 'sphere' ? 3.8 : 9) } };
    // 迎風面與棒尖最熱,往後漸暗:暗紅、橘、黃白。even 為 1 時(翻滾)只看迎風面
    mat.onBeforeCompile = s => {
      Object.assign(s.uniforms, U);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform vec3 down;uniform vec2 span;varying float vT,vF;varying vec2 vL;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvT=(position.y-span.x)/span.y;vF=dot(normalize(mat3(modelMatrix)*normal),down);vL=vec2(atan(position.z,position.x),position.y);');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + Effects.NOISE + 'uniform float heat,even;varying float vT,vF;varying vec2 vL;').replace('#include <color_fragment>', `#include <color_fragment>
float burn=heat*mix(1.28-vT*(1.25-.45*heat)+.12*vF,.55+.6*vF,even)+(vn(vec2(vL.x*2.,vL.y*3.))-.5)*.16*heat;diffuseColor.rgb*=1.-.75*smoothstep(.0,.5,burn+.25*heat);`).replace('#include <emissivemap_fragment>', `
totalEmissiveRadiance+=mix(mix(vec3(.55,.02,0.),vec3(1.5,.24,.015),smoothstep(.2,.55,burn)),vec3(2.6,1.7,.75),smoothstep(.6,1.1,burn))*smoothstep(.08,.35,burn);`);
    };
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
    const scene = new T.Scene(), cam = new T.PerspectiveCamera(42, 1, .1, 400), ROLL = -.32, cr = Math.cos(ROLL), sr = Math.sin(ROLL);
    const amb = new T.AmbientLight(0xbfd4ff, .5); scene.add(amb); const SUN = new T.Vector3(-5, 6, 7).normalize(), sun = new T.DirectionalLight(0xffffff, 2.4); sun.position.set(-5, 6, 7); scene.add(sun);
    const heat = new T.PointLight(0xff5a20, 0, 40); scene.add(heat);
    const tilt = new T.Group(); tilt.rotation.z = ROLL; scene.add(tilt);
    const smooth = Effects.smooth, down = new T.Vector3(sr, -cr, 0);
    let rod = null, spin = 0, tumble = false, slim = true, tail = 0, bot = -4.5, top = 4.5, rad = .3, lv = Effects.LEVEL.high;

    // 天空、地平線與下方的地表,依高度計算
    const B = { h: { value: 1e5 }, inv: { value: new T.Matrix4() }, wm: { value: new T.Matrix4() }, land: { value: new T.Color() }, roll: { value: new T.Vector2(cr, sr) }, horD: { value: new T.Vector3() }, zenD: { value: new T.Vector3() }, lum: { value: new T.Vector3(1, 1, 1) }, city: { value: 0 } };
    const back = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({
      depthTest: false, depthWrite: false, uniforms: B,
      vertexShader: 'uniform mat4 inv,wm;uniform vec2 roll;varying vec3 d;void main(){vec4 v=inv*vec4(position.xy,1.,1.);vec3 w=mat3(wm)*(v.xyz/v.w);d=vec3(roll.x*w.x+roll.y*w.y,-roll.y*w.x+roll.x*w.y,w.z);gl_Position=vec4(position.xy,.999,1.);}',
      fragmentShader: `${Effects.NOISE}uniform float h,city;uniform vec3 land,horD,zenD,lum;varying vec3 d;
void main(){vec3 n=normalize(d);float km=h/1000.,dip=sqrt(2.*h/6.371e6),e=asin(clamp(n.y,-1.,1.))+dip,air=exp(-km/16.);
vec3 zen=mix(vec3(.012,.016,.03),mix(vec3(.05,.13,.33)*lum,zenD,smoothstep(.25,1.,air)),smoothstep(0.,.35,air)),hor=mix(vec3(.3,.55,.85)*lum,horD,air);
vec3 c=mix(zen,hor,exp(-max(e,0.)*mix(26.,3.2,air)));
vec2 s=floor(n.xy*170.);float star=step(.9965,hs(s+floor(n.z*9.)*31.))*smoothstep(.45,.1,length(fract(n.xy*170.)-.5));c+=star*(1.-smoothstep(0.,.25,air))*smoothstep(.05,.2,e);
if(e<0.){float dist=h/max(-n.y,.02);vec2 p=n.xz/max(-n.y,.02)*h;float cl=fbm(p/26000.+3.)*.65+fbm(p/7000.)*.35,fade=smoothstep(0.,-.12,e);
vec3 g=land*(.75+.5*fbm(p/3500.+9.));g=mix(g,vec3(.93,.95,.97),smoothstep(.47,.68,cl)*.85*smoothstep(2000.,16000.,h));g*=lum;g+=vec3(1.,.68,.32)*city*smoothstep(.55,.75,fbm(p/9000.+2.))*(.25+.75*vn(p/700.))*(1.-smoothstep(.47,.68,cl))*.55;c=mix(hor,mix(g,vec3(.5,.66,.82)*lum,clamp(dist/4.5e5,.12,.8)),fade);}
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
    return {
      scene, cam, quality(q) { lv = Effects.LEVEL[q]; },
      light(L) {
        B.horD.value.fromArray(L.hor); B.zenD.value.fromArray(L.zen); B.lum.value.fromArray(L.lit); B.city.value = L.lamps; sprites.light(L);
        sun.color.setRGB(...L.color); sun.intensity = .55 + 1.85 * L.day; amb.intensity = .22 + .28 * L.day;
      },
      setRod(shape, ld, tb, color, water) {
        if (rod) { tilt.remove(rod); rod.geometry.dispose(); rod.material.dispose(); }
        rod = rodMesh(shape, ld, color); tilt.add(rod); tumble = tb; spin = 0; rod.material.userData.down.value.copy(down); rod.material.userData.even.value = tb ? 1 : 0;
        const ball = shape === 'sphere'; bot = ball ? -1.9 : tumble ? -2.5 : -4.5; top = -bot; rad = ball ? 1.9 : tumble ? 2.2 : Math.max(.1, 4.5 / ld); slim = !ball && !tumble; tail = slim ? 0 : ball ? .6 : 1; B.city.value *= water ? 0 : 1; B.land.value.set(water ? 0x2f6480 : 0x75805f).convertLinearToSRGB();
      },
      update(dt, time, h, v, q) {
        const a = clamp(Math.log10(Math.max(q, 1) / 2e5) / 2.2), k = h / 1000, thick = Math.exp(-k / 9);
        // 燒起來後鏡頭拉遠,讓尾焰入鏡;空氣越濃晃得越兇
        const s = (cam.aspect < 1 ? 1.35 : 1) * (1 + .42 * smooth(.02, .5, a)), jolt = (.03 + .1 * thick) * a * Math.min(1, v / 2000), sx = jolt * (Math.sin(time * 67) + Math.sin(time * 113 + 1)), sy = jolt * (Math.sin(time * 79 + 2) + Math.sin(time * 131)), rise = 2.4 * smooth(.02, .5, a);
        cam.position.set(3 * s + sx, -3.5 + sy, 17 * s); cam.lookAt(-.6 + rise * .3 + sx * .5, -1.6 + rise + sy * .5, 0); cam.updateMatrixWorld();
        B.h.value = Math.max(h, 30); B.inv.value.copy(cam.projectionMatrixInverse); B.wm.value.copy(cam.matrixWorld);
        if (tumble) spin += dt * 5; rod.rotation.z = tumble ? spin : 0; rod.rotation.y += dt;
        rod.material.userData.heat.value = a;
        for (const [m, w, l, g] of [[outer, 2.8, 21, slim ? .62 : .5], [inner, 1.6, 13, slim ? .4 : .3]]) {
          m.position.y = bot - .2 - rad * .12; m.scale.set(rad * w + .5, l, rad * w + .5); m.material.uniforms.a.value = a * g; m.material.uniforms.t.value = time;
        }
        nose.position.y = bot; nose.scale.setScalar((rad * (slim ? 4 : 2.6) + 1.4) * (.9 + .1 * Math.sin(time * 50))); nose.material.opacity = a * (slim ? .8 : .45);
        heat.intensity = a * 5; heat.position.set(0, bot - 1, 3);
        const rate = v / 90, len = clamp(v / 1800, .1, 4);
        seeds.forEach((q, i) => { q[1] = (q[1] + rate * dt) % 40; sp.set([q[0], q[1] - 20, q[2], q[0], q[1] - 20 + len, q[2]], i * 6); });
        sg.attributes.position.needsUpdate = true; lines.material.opacity = clamp((110 - k) / 90) * .3;

        const hot = smooth(.35, .8, a); sparks.visible = hot > 0;
        if (hot > 0) {
          for (let i = 0; i < NS; i++) { const r = rs[i], u = (r[0] + time * (1.4 + r[1])) % 1, w = rad * (.8 + r[2]) + u * (1 + 3.4 * r[1]), y = bot + rad + u * 24, l = .3 + 1.1 * r[2], b = i / NS < lv.p ? hot * (1 - u) ** 1.5 : 0, x = Math.cos(r[3]), z = Math.sin(r[3]); kp.set([x * w, y, z * w, x * (w + l * .12), y + l, z * (w + l * .12)], i * 6); kc.set([b, b * .55, b * .16, b * .6, b * .14, 0], i * 6); }
          kg.attributes.position.needsUpdate = kg.attributes.color.needsUpdate = true;
        }

        sprites.begin(cam);
        // 電漿尾焰:貼著棒身往後流,離開棒尾後變暗
        const nf = Math.round(130 * lv.p), W0 = rad * (slim ? .75 : .55) + .22;
        if (a > .05) for (let i = 0; i < nf; i++) {
          const r = rs[i], u = (r[0] + time * (1.5 + .5 * r[1])) % 1, w = W0 * (.5 + 1.1 * r[2]) * (.55 + 1.5 * u); put(Math.cos(r[3]) * w, tail + u * (11 + 8 * a), Math.sin(r[3]) * w, W0 * (.75 + 1.7 * u) * (.7 + .6 * r[1]), r[3] + time * 2, (slim ? .75 : .6) * smooth(.05, .3, a) * smooth(0, .22, u) * (1 - smooth(.55, 1, u)), a * (1.25 - 1.05 * u), .08 + .35 * u, SMOKE, r[4]);
        }
        // 煙尾:空氣夠濃才留得住
        const sm = smooth(.12, .5, a) * smooth(75, 35, k), ns = Math.round(170 * lv.p);
        if (sm > 0) for (let i = 0; i < ns; i++) {
          const r = rs[130 + i], u = (r[0] + time * .85) % 1, y = top - .5 + u * 34, w = (rad * .6 + .2) + u * 3.4, tw = Math.sin(y * .45 - time * 7 + r[1]) * u * .9; put(Math.cos(r[3]) * w * r[2] + tw, y, Math.sin(r[3]) * w * r[2], (.55 + rad * .5 + 3.1 * u) * (.7 + .6 * r[1]), r[3] + time * (r[1] - .5) * 2, .62 * sm * smooth(0, .08, u) * (1 - smooth(.6, 1, u)), a * .85 * Math.exp(-u * 9), .06 + .3 * u, SMOKE, r[4]);
        }
        // 雲層由下往上掠過;棒子穿過後,震波把附近的雲往外推開
        for (const d of decks) {
          const y0 = (d.alt - h) * SC; if (y0 < -34 || y0 > 34) continue; const past = Math.max(0, y0 - bot), force = (.35 + .65 * a) * Math.min(1, v / 1500), push = 13 * force * (1 - Math.exp(-past / 6)), n = Math.round(d.p.length * (.35 + .65 * lv.p)), seen = smooth(34, 24, Math.abs(y0));
          for (let i = 0; i < n; i++) {
            const p = d.p[i], r = Math.sqrt(p[0] ** 2 + push ** 2), x = Math.cos(p[1]) * r, z = Math.sin(p[1]) * r, near = Math.exp(-((r - push) ** 2) / 14) * smooth(0, 4, past), y = y0 + p[2] + near * force * 2.2 - Math.exp(-p[0] / 5) * smooth(-6, 0, y0 - bot) * (past ? 0 : 1);
            const gone = Math.hypot(x - 3 * s, y + 3.5, z - 17 * s), g = a * Math.exp(-r / 9) * .9; for (let c = 0; c < 3; c++) tint[c] = mix(WHITE[c], WARM[c], g);
            put(x, y, z, d.size * p[3] * (1 + .25 * near), p[4], d.al * seen * smooth(4, 11, gone), 0, d.er + .3 * smooth(0, 1, near) * force, tint, p[5]);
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
    Object.assign(sun.shadow.camera, { left: -175, right: 175, top: 175, bottom: -175, near: 50, far: 850 }); sun.shadow.bias = -.0009; sun.castShadow = true; let light = Sky.at(Sky.PRESET.day), shade = true, every = 0;
    const cur = { az: .6, el: .5, dist: 270 };
    const NR = 110, NA = 120, gg = new T.BufferGeometry(), pos = new Float32Array((NR + 1) * (NA + 1) * 3), col = new Float32Array(pos.length), idx = [], rr = [];
    for (let i = 0; i < NR; i++) for (let j = 0; j < NA; j++) { const a = i * (NA + 1) + j, b = a + NA + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
    gg.setIndex(idx); gg.setAttribute('position', new T.BufferAttribute(pos, 3)); gg.setAttribute('color', new T.BufferAttribute(col, 3));
    const N = Effects.NOISE, U = { hot: { value: 0 }, wave: { value: 0 }, mapOn: { value: 0 }, near: { value: null }, far: { value: null }, half: { value: new T.Vector2(1, 1) }, zone: { value: new T.Vector4() }, ej: { value: 1 }, kk: { value: 0 }, front: { value: 0 }, uS: { value: 1 }, ex: { value: 1 }, fireK: { value: 0 }, lamps: { value: 0 }, eye: { value: new T.Vector3() }, wet: { value: 0 }, off: { value: new T.Vector2() } };
    const gMat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: T.DoubleSide });
    // 有線上地圖時,地面改用地圖貼圖,再疊上撞擊坑、噴出物與落塵。zone:坑緣、20、5、1 psi 半徑(公尺)
    gMat.onBeforeCompile = s => {
      Object.assign(s.uniforms, U);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vG;varying float vH;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvG=position.xz;vH=position.y;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
${N}float lump(vec2 p){return fbm(p*.62)*1.7+vn(p*2.6)*.3;}
varying vec2 vG;varying float vH;uniform float mapOn,ej,kk,front,uS,wet,hot,wave;uniform sampler2D near,far;uniform vec2 half_,off;uniform vec4 zone;`.replace('half_', 'halfs')).replace('#include <color_fragment>', `vec2 g=vG/uS;float r=length(g),a=atan(g.y,g.x);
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
c=mix(c,vec3(.27,.2,.14)*(.5+.95*fine),kk*pow(clamp(1.-(r-zone.x)/max(ej*1.4*ray-zone.x,.01),0.,1.),.6)*.92);
c=mix(c,vec3(.05,.041,.036)*(.6+.9*fine),hit*.78*(1.-smoothstep(zone.y*.35,zone.y*1.3,q))*smoothstep(zone.x*1.05,zone.x*1.6,r));
// 坑壁露出一層層的土石
float bed=vn(vec2(vH*1.7+rough*1.5,a*1.2));if(r<zone.x*1.08)c=mix(c,mix(vec3(.13,.09,.062),vec3(.25,.19,.135),bed)*(.5+.9*fine)*(.55+.45*smoothstep(.1,.95,r/zone.x)),kk*.95*(1.-smoothstep(zone.x*.98,zone.x*1.08,r)));
c+=vec3(.5,.46,.4)*wave*exp(-pow((front-r)*uS/4.,2.));diffuseColor.rgb=c;}
else{float foam=smoothstep(.35,.85,fine*.6+rough*.5)*hot*(1.-smoothstep(zone.x*1.2,zone.x*5.,r));diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.8,.88,.92),clamp(foam*.75+wave*.8*exp(-pow((front-r)*uS/3.,2.)),0.,1.));}`).replace('#include <normal_fragment_maps>',`
// 翻起的土石在光線下的凹凸
if(wet<.5){float rough_=kk*(1.-smoothstep(zone.x*.9,max(ej*1.25,zone.x*1.6),r))+.25*clamp((front-r)*uS/12.,0.,1.)*(1.-smoothstep(zone.y*.6,zone.y*1.3,r));
if(rough_>.01){float amp=rough_*(1.-smoothstep(.25,.7,fwidth(vG.x)+fwidth(vG.y)));vec2 ex_=vec2(.12,0.);float b0=lump(vG);
normal=normalize(normal-mat3(viewMatrix)*vec3(lump(vG+ex_)-b0,0.,lump(vG+ex_.yx)-b0)/.12*amp*faceDirection);}}`).replace('#include <emissivemap_fragment>',`
if(wet<.5&&r<zone.x*1.6){float em=smoothstep(.42,.72,fbm(vG*.8+11.))*(1.-smoothstep(zone.x*.3,zone.x*1.5,r))*hot;totalEmissiveRadiance+=vec3(2.2,.42,.05)*em;}`);
      s.uniforms.halfs = U.half;
    };
    const ground = new T.Mesh(gg, gMat); ground.frustumCulled = false; ground.castShadow = ground.receiveShadow = true; scene.add(ground);
    // 建築:頂點座標為公尺,崩塌、殘牆與破窗都在著色器裡計算
    const HEAD = `#include <common>
attribute vec4 cen;attribute float top;varying vec4 vC;varying vec4 vP;varying vec3 vW;uniform float front,uS,ex;uniform vec4 zone;`, BEND = `
float r=cen.w,age=(front-r)*uS/46.,k=smoothstep(0.,1.5,age);vec3 transformed=position;transformed.y*=ex;vP=vec4(transformed,top*ex);vC=vec4(cen.zw,age,0.);
vec2 o=length(cen.xy)>.01?normalize(cen.xy):vec2(1.,0.);float h=transformed.y;
if(r<zone.x*1.05){if(front>0.)transformed=vec3(cen.x,-1.,cen.y);}
else if(r<zone.y){transformed.y*=mix(1.,.8,k);transformed.xz+=o*k*h*.16;}
else if(r<zone.z){transformed.y*=mix(1.,.93,k);transformed.xz+=o*k*min(h*(.04+.12*cen.z),5.);}
else if(r<zone.w&&age>0.)transformed.xz+=o*h*.035*sin(age*13.)*exp(-age*2.6);
vW=transformed;`;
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
${N}varying vec4 vC;varying vec4 vP;varying vec3 vW;uniform float front,uS,ex,fireK,lamps;uniform vec3 eye;uniform vec4 zone;`).replace('#include <color_fragment>', `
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
if(lv>1.5){${CUT}float soot=fbm(vP.xz/(4.*q)+vP.y/(5.*q)),edge=1.-smoothstep(0.,1.6*q,cut-vP.y);
vec3 dirty=lv>2.5?vec3(.085,.07,.062)*(.6+1.1*soot):mix(vec3(.36,.29,.24),vec3(.09,.075,.07),smoothstep(.42,.66,soot)*(.4+.6*fireK));
col=mix(col,mix(dirty,col*dirty*2.2,.35),hitK*.93);col=mix(col,vec3(.42,.38,.33)*(.5+small),edge*hitK*.55);
if(lv<2.5)col=mix(col,vec3(.5,.1,.05),hitK*.14);}
else if(lv>.5)col=mix(col,vec3(.74,.45,.27),hitK*.22);
diffuseColor.rgb=col;
// 夜裡亮著的窗;震波經過的地方停電
float on=lamps*(1.-(r<zone.w*1.15?smoothstep(0.,.5,(front-r)*uS/46.):0.)),litW=on*(win*sharp*step(.52,fract(id*7.7))*(.45+.55*fract(id*31.))+wall*(1.-sharp)*.045*step(.3,fract(vC.x*13.)));`).replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=vec3(1.,.66,.3)*litW;');
          };
    // 影子用同樣的變形,倒塌後的影子才會對
    const hDepth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, side: T.DoubleSide });
    hDepth.onBeforeCompile = s => {
      Object.assign(s.uniforms, U); s.vertexShader = s.vertexShader.replace('#include <common>', HEAD).replace('#include <begin_vertex>', BEND);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${N}varying vec4 vC;varying vec4 vP;uniform float uS,ex;uniform vec4 zone;`).replace('#include <map_fragment>', `float r=vC.y,age=vC.z,q=max(1.,.09/uS),lr=length(vP.xz),lv=r<zone.y?3.:r<zone.z?2.:0.;if(lv>1.5){${CUT}}`);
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
    const HAZE = [.66, .61, .55], raw = [0, 0, 0]; let fireK = 0, power = 1;
    scene.add(shock, flash, streak);
    const m4 = new T.Matrix4(), hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
    const vn = (x, y) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); return mix(mix(hash(i, j), hash(i + 1, j), u), mix(hash(i, j + 1), hash(i + 1, j + 1), u), v); };
    // 坑緣高低不齊,坑壁有崩落的階地,坑外的噴出物堆成一道道土丘
    const height = (r, k, a = 0) => {
      const R = d.rim * S, D = d.depth * S;
      if (water) {
        const c = r < R ? -D * (1 - (r / R) ** 2) : 0, open = Math.sin(Math.min(1, k * 1.6) * Math.PI);
        const fr = k * 260, w = r < fr ? Math.sin((fr - r) / Math.max(3, R * .5)) * D * .22 * Math.exp(-(fr - r) / (R * 1.6 + 6)) * Math.sqrt(R / Math.max(r, R)) * (1 - k * .5) : 0;
        return c * open + w * (k >= 1 ? 0 : 1);
      }
      const q = r / R, x = Math.cos(a), z = Math.sin(a), edge = vn(x * 3.2 + 9, z * 3.2 + 9), lip = D * (.17 + .22 * edge);
      if (q < 1) return k * (-D + (D + lip) * q ** 2.3 + D * (.09 * Math.sin(q * 17 + edge * 5) * q * q * (1 - q) * 2 + .16 * (vn(x * q * 5 + 3, z * q * 5 + 3) - .5) * (1 - q * .6)));
      const E = Math.max(d.ejecta * S * 1.2, R * 1.6), out = clamp(1 - (r - R) / (E - R)), ray = vn(x * 6 + 20, z * 6 + 20);
      return k * (lip * q ** -3 + D * .13 * out * out * (vn(x * r * .34 + 40, z * r * .34 + 40) - .32) * (.5 + ray) * clamp((q - 1) * 5));
    };
    function shapeGround(k) {
      const base = new T.Color(water ? 0x2f6d86 : 0xb3ab9d), pit = new T.Color(water ? 0x174458 : 0x5c4a3c), ej = new T.Color(0x9a8871), c = new T.Color(), R = d.rim * S, E = d.ejecta * S;
      for (let i = 0; i <= NR; i++) for (let j = 0; j <= NA; j++) {
        const o = (i * (NA + 1) + j) * 3, a = j / NA * Math.PI * 2, r = rr[i];
        pos[o] = r * Math.cos(a); pos[o + 2] = r * Math.sin(a); pos[o + 1] = water && map && r > R && map.mask(pos[o] / S, pos[o + 2] / S, 0) < 90 ? 0 : height(r, k, a);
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
      houses = new T.Mesh(g, hMat); houses.frustumCulled = false; houses.castShadow = houses.receiveShadow = true; houses.customDepthMaterial = hDepth; scene.add(houses);
    }
    // 換上新的地圖資料;null 代表沒有地圖,改用示意街區
    function setMap(m) {
      if (houses) { scene.remove(houses); houses.geometry.dispose(); houses = null; } fake = null; if (trees) { drop3(trees); trees.material.dispose(); trees = null; }
      U.near.value?.dispose(); U.far.value?.dispose(); U.near.value = U.far.value = null; map = m; U.mapOn.value = m ? 1 : 0; if (!m) return;
      const tx = c => { const t = new T.CanvasTexture(c); t.encoding = T.sRGBEncoding; t.anisotropy = 8; return t; };
      U.near.value = tx(m.near); U.far.value = tx(m.far); U.half.value.set(m.inner, m.outer);
      raise(m.b);
      if (m.trees.length) { trees = new T.InstancedMesh(tGeo, new T.MeshStandardMaterial({ roughness: 1, flatShading: true }), m.trees.length); trees.frustumCulled = false; trees.castShadow = trees.receiveShadow = true; scene.add(trees); }
    }
    const span = q => Math.max(q.r1, q.rim * 2.2);
    return {
      scene, cam, cur, span, quality(q) {
        fx.level(q); fresh = true; const n = Effects.LEVEL[q].shadow; every = q === 'high' ? 2 : 4;
        sun.castShadow = n > 0; if (n && sun.shadow.mapSize.x !== n) { sun.shadow.mapSize.set(n, n); sun.shadow.map?.dispose(); sun.shadow.map = null; } shade = true;
      },
      light(L) {
        light = L; sun.position.copy(L.dir).multiplyScalar(430); sun.color.setRGB(...L.color); sun.intensity = L.power; fill.color.setRGB(...L.fillColor); fill.groundColor.setRGB(.5, .46, .42); fill.intensity = L.fill;
        U.lamps.value = L.lamps; dome.U.zen.value.fromArray(L.zen); dome.U.sunD.value.copy(L.sun); dome.U.sunC.value.set(1, .62 + .3 * L.day, .3 + .45 * L.day).multiplyScalar(L.up ? .5 + .5 * L.dusk : 0); dome.U.night.value = L.lamps; fx.light(L); shade = true;
      },
      // 影子只在畫面有變動時重畫
      shadows(t) { const live = t > 0 && t < 5; if (live && every > 1 && ++this.sk % every) return false; const on = shade || live; shade = false; return on && sun.castShadow; }, sk: 0, get labels() { return labels; }, info: '',
      // 選落點時平移地圖,x、z 為落點離地圖原點的公尺數
      slide(x, z) { U.off.value.set(x, z); for (const o of [houses, trees]) o?.position.set(-x * S, 0, -z * S); shade = true; },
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
        const ex = U.ex.value = clamp(.1 / S, 1, 3); fresh = shade = true;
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
        const flick = .85 + .15 * Math.sin(now * 13) * Math.sin(now * 7.3); lamp.position.set(0, 14 + Math.min(40, Math.max(0, t) * 12), 0); lamp.intensity = live ? fireK * (water ? .9 : 2.2) * Math.exp(-t / 1.5) : end && !water ? fireK * (.22 + .2 * light.lamps) * flick : 0;
        const murk = water || t <= 0 ? 0 : (.25 + .55 * fireK) * (end ? .75 : clamp(t / 3)); for (let i = 0; i < 3; i++) raw[i] = mix(light.hor[i], HAZE[i] * light.shade[i], murk); dome.U.hor.value.fromArray(raw); dome.U.murk.value = murk; dome.U.inv.value.copy(cam.projectionMatrixInverse); cam.updateMatrixWorld(); dome.U.wm.value.copy(cam.matrixWorld); scene.fog.color.setRGB(...raw).convertSRGBToLinear(); scene.fog.near = 170 - 60 * murk;
        U.fireK.value = fireK; U.wave.value = live ? clamp(1 - front / 130) * .8 : 0; U.hot.value = t <= 0 ? 0 : water ? (end ? 0 : clamp(t / .8) * clamp((9 - t) / 5)) : fireK * (end ? .3 : .3 + .9 * Math.exp(-t / 3));
        fx.update(t, now, cam);
        streak.visible = !pre && t < .06; const y = Math.max(0, -t / .45) * 420; streak.position.set(0, y, 0); streak.scale.set(1, 160, 1);
      }
    };
  }
  return { Globe, Chase, Site, clamp, mix };
})();
