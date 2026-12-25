// 現場的小東西:車輛、路燈、電線桿與樹木的外形,以及被震波掀翻、吹倒的動作
const Props = (() => {
  const T = THREE;
  // 落塵:順風拉長的一片,ash 為 0–1 的累積程度,p 為場景單位
  const ASH = `uniform float ash;uniform vec3 wnd;float ashAt(vec2 p){if(ash<=0.)return 0.;vec2 w=wnd.xy,q=p-w*62.*wnd.z*ash,d=vec2(dot(q,w)/1.75,dot(q,vec2(-w.y,w.x)))/(38.+88.*ash);return ash*exp(-dot(d,d))*(.65+.55*vn(p*.09));}`;
  // 把幾塊幾何合成一個。每塊為 [幾何, 顏色, 種類];種類:0 一般、1 發光、2 車漆
  function merge(parts) {
    const pos = [], col = [], tag = [], c = new T.Color();
    for (const [g0, color, t = 0] of parts) { const g = g0.index ? g0.toNonIndexed() : g0, p = g.attributes.position; c.set(color); for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); col.push(c.r, c.g, c.b); tag.push(t); } }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new T.Float32BufferAttribute(col, 3)); g.setAttribute('tag', new T.Float32BufferAttribute(tag, 1)); g.computeVertexNormals(); return g;
  }
  const box = (w, h, d, x = 0, y = 0, z = 0) => new T.BoxGeometry(w, h, d).translate(x, y, z), pole = (r0, r1, h, n, x = 0, y = 0, z = 0) => new T.CylinderGeometry(r0, r1, h, n).translate(x, y + h / 2, z);
  // 車頭朝 +x,單位為公尺
  function car() {
    const cab = box(2.5, .62, 1.62, -.25, 1.38, 0), p = cab.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) > 1.4) { p.setX(i, -.25 + (p.getX(i) + .25) * .7); p.setZ(i, p.getZ(i) * .84); }
    const wheel = (x, z) => new T.CylinderGeometry(.34, .34, .24, 10).rotateX(Math.PI / 2).translate(x, .34, z);
    return merge([[box(4.4, .72, 1.8, 0, .72, 0), 0xffffff, 2], [cab, 0x1b232b], [box(1.7, .06, 1.34, -.25, 1.72, 0), 0xffffff, 2], ...[[1.4, .82], [1.4, -.82], [-1.4, .82], [-1.4, -.82]].map(([x, z]) => [wheel(x, z), 0x14151a]), [box(.08, .16, 1.5, 2.2, .82, 0), 0xfff4d8, 1], [box(.08, .14, 1.5, -2.2, .86, 0), 0x9c1710]]);
  }
  const lamp = () => merge([[pole(.09, .14, 8, 6), 0x767d82], [box(2.1, .1, .1, 1, 7.95, 0), 0x767d82], [box(.8, .14, .32, 1.9, 7.86, 0), 0xffe6b8, 1]]);
  const post = () => merge([[pole(.15, .22, 10, 6), 0x8a8379], [box(2.4, .14, .14, 0, 9.4, 0), 0x6f6a62], [box(1.7, .12, .12, 0, 8.6, 0), 0x6f6a62], [pole(.3, .3, .9, 8, 0, 7.1, .42), 0x9aa09f], ...[-1.05, 0, 1.05].map(x => [pole(.06, .08, .28, 5, x, 9.46, 0), 0xd8dad6])]);
  // 針葉樹三層、闊葉樹三團;樹幹的顏色會再乘上整棵樹的色調
  const rough = (g, k) => { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), q = Math.sin(x * 5.1 + y * 3.7 + z * 4.3) * k; p.setXYZ(i, x * (1 + q), y + q * .5, z * (1 + q)); } return g; };
  const conifer = () => merge([[pole(.16, .26, 2, 5), 0xb08a6a], ...[[2.1, 3.6, 1.3], [1.65, 3.1, 3.3], [1.1, 2.8, 5.4]].map(([r, h, y], i) => [rough(new T.ConeGeometry(r, h, 8).rotateY(i).translate(0, y + h / 2, 0), .09), [0xd8d8d8, 0xededed, 0xffffff][i]])]);
  const broad = () => merge([[pole(.17, .3, 3, 5), 0xb08a6a], ...[[2, 0, 4.7, 0], [1.45, 1.25, 3.9, .6], [1.5, -.95, 4, -.85], [1.25, .1, 6.1, .1]].map(([r, x, y, z], i) => [rough(new T.IcosahedronGeometry(r, 1).scale(1, .86, 1).translate(x, y, z), .11), [0xf4f4f4, 0xdadada, 0xd2d2d2, 0xffffff][i]])]);

  // 位置與動作全在頂點著色器裡算,座標為公尺。iP:x、z、方向、亂數
  const HEAD = terr => `#include <common>
${terr}attribute vec4 iP;attribute float tag;uniform float front,uS,ex;uniform vec4 zone;varying vec4 vI;varying vec2 vW2;`;
  const MOVE = car => `
vec2 g0=iP.xy-off,o=away(g0),fd=fld(g0);float r=fd.x,age=(front-fd.y)*uS/46.,sd=iP.w,s2=fract(sd*17.3),lv=r<zone.y*1.15?3.:r<zone.z?2.:r<zone.w*.5?1.:0.;
float c0=cos(iP.z),s0=sin(iP.z);vec3 q=vec3(position.x*c0+position.z*s0,position.y,-position.x*s0+position.z*c0);float th=0.,hop=0.,mv=0.;
${car ? `float k=clamp(age/(1.+.6*s2),0.,1.),e=1.-pow(1.-k,1.7);
if(lv>2.5){th=1.5708*(2.+floor(sd*5.))*e;mv=mix(12.,34.,s2)*e;hop=mix(3.,9.,sd)*4.*k*(1.-k);}else if(lv>1.5){th=(sd<.5?1.5708*(1.+step(.3,sd)):0.)*e;mv=mix(1.5,7.,s2)*e;hop=(sd<.5?1.6:.3)*4.*k*(1.-k);}else if(lv>.5)mv=.5*s2*e;
q.y-=.75;` : `float k=clamp(age/(.8+.6*s2),0.,1.),e=k*k*(1.+.12*sin(k*9.)*(1.-k));
if(lv>1.5){th=1.53*e;if(lv>2.5){mv=mix(4.,16.,s2)*k;hop=2.*4.*k*(1.-k);}}else if(r<zone.w*.7)th=(.05+.32*sd*sd)*(1.-exp(-max(age,0.)*3.))+.05*sin(max(age,0.)*11.)*exp(-max(age,0.)*2.);`}
float sk=r>zone.x?soak(g0):0.;${car ? 'q.y-=.7*sk;' : 'if(lv<2.)th+=(.08+.4*sd)*sk;'}
// 繞著與震波垂直的水平軸翻倒
vec3 ax=vec3(o.y,0.,-o.x);float ct=cos(th),st=sin(th);q=q*ct+cross(ax,q)*st+ax*dot(ax,q)*(1.-ct);
${car ? 'q.y+=mix(.75,.92,abs(st));' : 'q.y+=.12*st;'}
vec2 gp=g0+o*mv;vec3 transformed=vec3(iP.x+o.x*mv+q.x,q.y+hop+(terr(gp)-8.*buried(gp))*ex,iP.y+o.y*mv+q.z);
if(oval(g0)<zone.x*1.1&&front>0.)transformed=vec3(iP.x,-300.,iP.y);vI=vec4(sd,lv,age,tag);vW2=gp*uS;`;
  function patch(mat, U, terr, noise, isCar, shadow) {
    mat.onBeforeCompile = s => {
      Object.assign(s.uniforms, U); s.vertexShader = s.vertexShader.replace('#include <common>', HEAD(terr)).replace('#include <begin_vertex>', MOVE(isCar)); if (shadow) return;
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${noise}${ASH}varying vec4 vI;varying vec2 vW2;uniform float lamps,fireK;`).replace('#include <color_fragment>', `#include <color_fragment>
float hitK=smoothstep(0.,.4,vI.z);${isCar ? `if(vI.w>1.5){float c=vI.x*8.;diffuseColor.rgb=c<2.6?vec3(.78,.79,.8):c<4.?vec3(.36,.38,.4):c<5.2?vec3(.035,.037,.042):c<6.2?vec3(.45,.045,.035):c<7.?vec3(.05,.13,.34):vec3(.85,.52,.03);}
if(vI.y>2.5)diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.055,.045,.04),hitK*(.35+.55*fireK));` : ''}
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.42,.385,.34),ashAt(vW2)*.6);`).replace('#include <emissivemap_fragment>', `if(vI.w>.5&&vI.w<1.5)totalEmissiveRadiance+=vec3(1.,.74,.4)*lamps*${isCar ? '.9*step(.62,fract(vI.x*31.))*(1.-hitK*step(1.5,vI.y))' : '2.4*(vI.z>0.&&vI.y>.5?0.:1.)'};`);
    };
    mat.customProgramCacheKey = () => 'prop' + isCar + shadow; return mat;
  }
  // list:[x, z, 方向, 亂數],依離落點由近到遠排好
  function make(kind, list, U, terr) {
    const isCar = kind === 'car', src = { car, lamp, post }[kind](), g = new T.InstancedBufferGeometry(); for (const k in src.attributes) g.setAttribute(k, src.attributes[k]);
    g.setAttribute('iP', new T.InstancedBufferAttribute(new Float32Array(list.flat()), 4)); g.instanceCount = list.length;
    const m = new T.Mesh(g, patch(new T.MeshStandardMaterial({ vertexColors: true, roughness: isCar ? .45 : .8, metalness: isCar ? .2 : 0, flatShading: true, side: T.DoubleSide }), U, terr, Effects.NOISE, isCar));
    m.customDepthMaterial = patch(new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, side: T.DoubleSide }), U, terr, '', isCar, true);
    m.frustumCulled = false; m.castShadow = m.receiveShadow = true; m.userData.total = list.length; return m;
  }
  // 路燈照在地上的光
  function pools(list, U, terr) {
    const q = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), g = new T.InstancedBufferGeometry(); g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('iP', new T.InstancedBufferAttribute(new Float32Array(list.flat()), 4)); g.instanceCount = list.length;
    const m = new T.Mesh(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, uniforms: U,
      vertexShader: `${terr}attribute vec4 iP;uniform float front,uS,ex;uniform vec4 zone;varying vec2 vQ;varying float vA;void main(){vec2 g=iP.xy-off+vec2(cos(iP.z),-sin(iP.z))*1.9+position.xz*19.;vQ=position.xz*2.;vec2 fd=fld(iP.xy-off);vA=buried(iP.xy-off)>.5?0.:front>fd.y&&fd.x<zone.w*1.15?0.:1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(g.x+off.x,terr(g)*ex+.35,g.y+off.y,1.);}`,
      fragmentShader: 'uniform float lamps;varying vec2 vQ;varying float vA;void main(){float d=length(vQ);gl_FragColor=vec4(vec3(1.,.7,.36)*lamps*vA*.42*pow(max(0.,1.-d),1.7),1.);}' }));
    m.frustumCulled = false; m.renderOrder = 1; m.userData.total = list.length; return m;
  }
  // 橋面:長寬各 1,由場景依每一跨的尺寸縮放;橋墩高 1
  const deck = () => merge([[box(1, 1.1, 1, 0, -.55, 0), 0x9d9a93], [box(1, .06, .94, 0, .03, 0), 0x77777a], [box(1, .9, .035, 0, .45, .48), 0xb9b5ab], [box(1, .9, .035, 0, .45, -.48), 0xb9b5ab], [box(.5, .04, .018, 0, .08, 0), 0xf0eee4]]);
  const leg = () => merge([[box(1.3, 1, .42, 0, .5, 0), 0xa29e95], [box(1.7, .12, 1.25, 0, .93, 0), 0xaeaaa0]]);
  return { deck, leg, make, pools, conifer, broad, ASH };
})();
