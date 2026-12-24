// 畫面後製:強光的光暈、動態模糊、熱氣造成的扭曲、鏡頭上的塵土。先照常畫好畫面,再複製下來加工
const Post = (() => {
  const T = THREE, HEAT = 6;
  const QUAD = 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}';
  // 鏡頭上的灰塵與水漬:紅為細點、綠為大片污漬
  function dirt() {
    const c = document.createElement('canvas'); c.width = 1024; c.height = 576; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 1024, 576); g.globalCompositeOperation = 'lighter';
    let q = 99; const rnd = () => (q = q * 16807 % 2147483647) / 2147483647;
    const spot = (x, y, r, color, a, hard) => { const k = g.createRadialGradient(x, y, 0, x, y, r); k.addColorStop(0, `rgba(${color},${a})`); k.addColorStop(hard, `rgba(${color},${a * .8})`); k.addColorStop(1, `rgba(${color},0)`); g.fillStyle = k; g.fillRect(x - r, y - r, 2 * r, 2 * r); };
    for (let i = 0; i < 620; i++) spot(rnd() * 1024, rnd() * 576, 1 + 5 * rnd() ** 3, '255,0,0', .25 + .7 * rnd(), .5);
    for (let i = 0; i < 46; i++) spot(rnd() * 1024, rnd() * 576, 24 + 90 * rnd(), '0,255,0', .1 + .2 * rnd(), .3);
    g.strokeStyle = 'rgba(255,0,0,.16)'; for (let i = 0; i < 16; i++) { const x = rnd() * 1024, y = rnd() * 576; g.lineWidth = .5 + rnd(); g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 60 * (rnd() - .5), y + 40 * (rnd() - .5), x + 180 * (rnd() - .5), y + 90 * (rnd() - .5)); g.stroke(); }
    return new T.CanvasTexture(c);
  }
  return function make(ren) {
    const scene = new T.Scene(), cam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new T.Mesh(new T.PlaneGeometry(2, 2)); quad.frustumCulled = false; scene.add(quad);
    const mat = (uniforms, fragmentShader, defines) => new T.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms, vertexShader: QUAD, fragmentShader, defines: defines || {} });
    const val = v => ({ value: v }), px = val(new T.Vector2());
    const bright = mat({ src: val(null), px, lim: val(.8), warm: val(0) }, `uniform sampler2D src;uniform vec2 px;uniform float lim,warm;varying vec2 u;
vec3 pick(vec2 p){vec3 c=texture2D(src,p).rgb;float m=max(c.r,max(c.g,c.b));return c*smoothstep(lim,min(lim+.22,1.),m)*mix(1.,smoothstep(.16,.5,c.r-c.b),warm);}
void main(){gl_FragColor=vec4((pick(u+px*vec2(-1.,-1.))+pick(u+px*vec2(1.,-1.))+pick(u+px*vec2(-1.,1.))+pick(u+px*vec2(1.,1.)))*.25,1.);}`);
    const blur = mat({ src: val(null), dir: val(new T.Vector2()) }, `uniform sampler2D src;uniform vec2 dir;varying vec2 u;
void main(){vec3 c=texture2D(src,u).rgb*.227;c+=(texture2D(src,u+dir*1.385).rgb+texture2D(src,u-dir*1.385).rgb)*.316;c+=(texture2D(src,u+dir*3.231).rgb+texture2D(src,u-dir*3.231).rgb)*.0703;gl_FragColor=vec4(c,1.);}`);
    // heat:螢幕位置、半徑、強度;motion:模糊的方向與長度;keep:保持清晰的線段(棒子)
    const U = { src: val(null), b0: val(null), b1: val(null), b2: val(null), dirt: val(null), glow: val(0), heat: val(Array.from({ length: HEAT }, () => new T.Vector4())), motion: val(new T.Vector2()), keep: val(new T.Vector4()), sharp: val(0), mud: val(0), haze: val(new T.Vector3(1, 1, 1)), asp: val(1), t: val(0) };
    const final = mat(U, `${Effects.NOISE}uniform sampler2D src,b0,b1,b2,dirt;uniform float glow,mud,asp,t,sharp;uniform vec4 heat[${HEAT}],keep;uniform vec2 motion;uniform vec3 haze;varying vec2 u;
void main(){vec2 p=u,a=vec2(asp,1.);float h=0.;
for(int i=0;i<${HEAT};i++){if(heat[i].w<=0.)continue;vec2 d=(u-heat[i].xy)*a/heat[i].z;d.y*=d.y>0.?.55:1.6;h+=heat[i].w*exp(-dot(d,d)*1.6);}
if(h>.002){vec2 q=u*a*26.+vec2(0.,-t*2.6);p+=(vec2(vn(q),vn(q+31.))-.5+(vec2(vn(q*2.3-t),vn(q*2.3+9.))-.5)*.5)*min(h,1.)*.011;}
vec3 c=texture2D(src,p).rgb;
if(dot(motion,motion)>1e-7){vec2 k=keep.zw-keep.xy,w=(u-keep.xy)*a,ka=k*a;float s=clamp(dot(w,ka)/max(dot(ka,ka),1e-5),0.,1.),far=mix(1.,smoothstep(.03,.2,length(w-ka*s)),sharp);vec3 m=c;float j=hs(gl_FragCoord.xy)-.5;
for(int i=1;i<TAPS;i++){float f=(float(i)+j)/float(TAPS)-.5;m+=texture2D(src,p+motion*f*far).rgb;}c=m/float(TAPS);}
vec3 g=texture2D(b0,p).rgb*.5+texture2D(b1,p).rgb*.6+texture2D(b2,p).rgb*.75;vec2 s=texture2D(dirt,u).rg;
c=1.-(1.-c)*(1.-min(g*glow,1.));
// 強光照亮鏡頭上的灰塵;沾上的塵土則讓畫面局部變暗、變濁
c+=texture2D(b2,u).rgb*glow*(s.r*.5+s.g*.45)*(.35+mud);
if(mud>0.){c=mix(c,haze*vec3(.34,.29,.235),clamp(s.r*.85*mud,0.,.85));c=mix(c,haze*vec3(.6,.53,.45),clamp((s.g*.75+.07)*mud,0.,.6));}
gl_FragColor=vec4(c,1.);}`, { TAPS: 12 });
    let frame = null, sets = [], W = 0, H = 0, taps = 12; const size = new T.Vector2(), zero = new T.Vector2(), v = new T.Vector3();
    function resize() {
      ren.getDrawingBufferSize(size); if (size.x === W && size.y === H) return; W = size.x; H = size.y; frame?.dispose(); sets.flat().forEach(r => r.dispose());
      frame = new T.FramebufferTexture(W, H, T.RGBAFormat); frame.minFilter = frame.magFilter = T.LinearFilter; frame.generateMipmaps = false;
      sets = [4, 10, 24].map(k => [0, 1].map(() => new T.WebGLRenderTarget(Math.max(2, W / k | 0), Math.max(2, H / k | 0), { depthBuffer: false })));
    }
    const pass = (m, target) => { quad.material = m; ren.setRenderTarget(target); ren.render(scene, cam); };
    return {
      set level(q) { const n = q === 'high' ? 12 : 7; if (n !== taps) { taps = n; final.defines.TAPS = n; final.needsUpdate = true; } },
      // 場景座標換成螢幕座標(0–1)
      spot(c, x, y, z) { v.set(x, y, z).project(c); return v.z < 1 ? [v.x / 2 + .5, v.y / 2 + .5] : null; },
      // warm:白天只讓火焰這類暖色發光,免得白牆和雲也跟著亮
      // o:{ glow, lim, warm, heat, motion, keep, mud, haze, t }
      draw(o) {
        resize(); U.dirt.value ||= dirt(); ren.copyFramebufferToTexture(zero, frame); const auto = ren.shadowMap.needsUpdate; ren.shadowMap.needsUpdate = false;
        px.value.set(1 / W, 1 / H); bright.uniforms.src.value = frame; bright.uniforms.lim.value = o.lim ?? .8; bright.uniforms.warm.value = o.warm || 0; let from = frame;
        sets.forEach(([a, b], i) => { if (i) { blur.uniforms.src.value = from; blur.uniforms.dir.value.set(1 / a.width, 0); pass(blur, b); } else { pass(bright, a); blur.uniforms.src.value = a.texture; blur.uniforms.dir.value.set(1 / a.width, 0); pass(blur, b); } blur.uniforms.src.value = b.texture; blur.uniforms.dir.value.set(0, 1 / a.height); pass(blur, a); U['b' + i].value = from = a.texture; });
        U.src.value = frame; U.glow.value = o.glow || 0; U.mud.value = o.mud || 0; U.t.value = (o.t || 0) % 500; U.asp.value = W / H; if (o.haze) U.haze.value.fromArray(o.haze);
        U.heat.value.forEach((h, i) => { const s = o.heat?.[i]; s ? h.set(...s) : h.set(0, 0, 1, 0); }); U.motion.value.set(...(o.motion || [0, 0])); U.sharp.value = o.keep ? 1 : 0; if (o.keep) U.keep.value.set(...o.keep);
        pass(final, null); ren.shadowMap.needsUpdate = auto;
      }
    };
  };
})();
