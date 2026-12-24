// 地球儀的外觀:日夜分界、城市燈光、飄動的雲層與大氣層光暈
const Earth = (() => {
  const T = THREE, rad = Math.PI / 180;
  // 大氣顏色:白天藍、晨昏線偏橘、夜晚只剩微光。sunny 為該處日照方向的餘弦
  const AIR = `vec3 air(float sunny){float d=smoothstep(-.22,.3,sunny),t=exp(-pow((sunny+.02)/.13,2.));return mix(vec3(.012,.026,.075),vec3(.17,.42,1.),d)+vec3(.6,.2,.03)*t*.5;}`;
  // 從太空看的撞擊:hitD 為落點方向,hitV 為波前半徑、影響半徑、閃光、有無(地球半徑為 1)
  const HIT = 'uniform vec3 hitD;uniform vec4 hitV;';
  const VERT = `varying vec2 vU;varying vec3 vN,vP;void main(){vU=uv;vN=normalize(mat3(modelMatrix)*normal);vec4 w=modelMatrix*vec4(position,1.);vP=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`;
  // 落點座標系裡的太陽高度角、方位角換成地球座標的方向
  function toward(lat, lon, { el, az }) {
    const p = lat * rad, l = lon * rad, e = el * rad, a = az * rad, sp = Math.sin(p), cp = Math.cos(p), sl = Math.sin(l), cl = Math.cos(l);
    const north = new T.Vector3(-sp * cl, cp, sp * sl), east = new T.Vector3(-sl, 0, -cl);
    return new T.Vector3(cp * cl, sp, -cp * sl).multiplyScalar(Math.sin(e)).addScaledVector(north, Math.cos(e) * Math.cos(a)).addScaledVector(east, Math.cos(e) * Math.sin(a)).normalize();
  }
  function build(day, relief, lights, clouds) {
    const group = new T.Group(), sun = { value: new T.Vector3(1, 0, 0) }, drift = { value: 0 }, cloudT = { value: clouds }, hitD = { value: new T.Vector3(0, 1, 0) }, hitV = { value: new T.Vector4() };
    clouds.wrapS = T.RepeatWrapping;
    const ground = new T.Mesh(new T.SphereGeometry(1, 128, 96), new T.ShaderMaterial({
      uniforms: { sun, drift, hitD, hitV, clouds: cloudT, day: { value: day }, relief: { value: relief }, lights: { value: lights } }, vertexShader: VERT,
      fragmentShader: `${Effects.NOISE}${HIT}uniform sampler2D day,relief,lights,clouds;uniform vec3 sun;uniform float drift;varying vec2 vU;varying vec3 vN,vP;${AIR}
void main(){
vec3 N=normalize(vN),V=normalize(cameraPosition-vP),E=normalize(vec3(N.z,0.,-N.x)+vec3(1e-5,0.,0.)),Q=cross(N,E);
float s=dot(N,sun),near=distance(cameraPosition,vP),h=texture2D(relief,vU).r;
vec2 px=vec2(1./1024.,1./512.);vec3 B=normalize(N-(E*(texture2D(relief,vU+vec2(px.x,0.)).r-h)+Q*(texture2D(relief,vU+vec2(0.,px.y)).r-h))*1.5);
vec3 c=texture2D(day,vU).rgb;float sea=smoothstep(.0,.035,c.b-c.r*1.15)*(1.-smoothstep(.25,.5,c.r));
float lit=smoothstep(-.1,.22,s),sh=texture2D(clouds,vU+vec2(drift,0.)-vec2(dot(sun,E),dot(sun,Q))*.0016).r*smoothstep(.1,.6,near);
vec3 warm=mix(vec3(1.,.5,.26),vec3(1.,.97,.92),smoothstep(.0,.4,s));
vec3 o=c*warm*lit*(.4+1.5*max(dot(B,sun),0.))*(1.-.5*sh);
o+=warm*sea*lit*pow(max(dot(reflect(-sun,N),V),0.),42.)*(.06+.26*smoothstep(.3,2.,near))*(1.-sh);
o+=(c*vec3(.16,.23,.42)+vec3(.0015,.003,.008))*(1.-lit);
float g=texture2D(lights,vU).r,hd=hitV.w>.5?length(N-hitD):9.;
// 城市燈光由內往外一圈圈熄滅,每一小區的時間略有先後
if(hd<hitV.y*1.3){vec2 cell=floor(vU*vec2(1400.,700.));float j=hs(cell),q=(floor(hd/hitV.y*7.)+.4+.7*j)/7.;g*=1.-step(q*hitV.y,hitV.x)*(1.-smoothstep(.82,1.12,hd/hitV.y+.22*(j-.5)))*.97;}
o+=mix(vec3(1.,.45,.13),vec3(1.,.83,.55),g)*(g*.5+g*g*1.5)*smoothstep(.1,-.12,s)*(1.-.6*sh);
float rim=1.-max(dot(N,V),0.);o=mix(o,air(s),clamp(pow(rim,3.2)*.85+.05*lit,0.,.9));
if(hitV.w>.5){float w=(hd-hitV.x)/(hitV.y*.05);
o+=(c*2.5+.06)*vec3(1.,.82,.56)*hitV.z*(1.6*exp(-pow(hd/(hitV.y*.8),2.))+.35*exp(-hd/(hitV.y*2.)));
o+=vec3(.6,.75,1.)*exp(-w*w)*(1.-smoothstep(.55,1.5,hitV.x/hitV.y))*(.25+.35*lit);}
gl_FragColor=vec4(o,1.);
#include <encodings_fragment>
}` }));
    const sky = new T.Mesh(new T.SphereGeometry(1.007, 128, 96), new T.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { sun, drift, hitD, hitV, clouds: cloudT }, vertexShader: VERT,
      // 靠近時雲層淡出,才看得清楚落點;兩極的圖資是拉長的條紋,一併淡掉
      fragmentShader: `${HIT}uniform sampler2D clouds;uniform vec3 sun;uniform float drift;varying vec2 vU;varying vec3 vN,vP;${AIR}
void main(){vec3 N=normalize(vN),V=normalize(cameraPosition-vP),E=normalize(vec3(N.z,0.,-N.x)+vec3(1e-5,0.,0.)),Q=cross(N,E);vec2 u=vU+vec2(drift,0.);
float k=texture2D(clouds,u).r,s=dot(N,sun),lit=smoothstep(-.12,.25,s),far=smoothstep(.12,1.1,distance(cameraPosition,vP));
float edge=k-texture2D(clouds,u+vec2(dot(sun,E),dot(sun,Q))*.002).r;
vec3 c=mix(vec3(1.,.5,.3),vec3(1.),smoothstep(.0,.35,s))*lit*(.8+edge*.9)*(.45+.6*max(s,0.))+vec3(.034,.045,.075)*(1.-lit);
float rim=1.-max(dot(N,V),0.);c=mix(c,air(s),clamp(pow(rim,3.2)*.85,0.,.9));
float al=smoothstep(.06,.8,k)*.9*far*smoothstep(1.,.965,abs(N.y))*mix(.55,1.,lit);
// 震波推開雲層,前緣凝出一圈薄雲
if(hitV.w>.5){float hd=length(N-hitD),w=(hd-hitV.x)/(hitV.y*.09),ring=exp(-w*w)*(1.-smoothstep(.6,1.5,hitV.x/hitV.y));al=smoothstep(.06,.8,k)*.8*mix(.6,1.,lit);al*=1.-.92*(1.-smoothstep(hitV.x*.8,hitV.x,hd))*(1.-smoothstep(hitV.y*.8,hitV.y*1.25,hd));
c+=vec3(1.,.8,.55)*hitV.z*(1.2*exp(-pow(hd/hitV.y,2.))+.2*exp(-hd/(hitV.y*2.5)));c=mix(c,vec3(.75,.85,1.)*(.12+.75*lit),ring*.8);al=max(al,ring*.55);}
gl_FragColor=vec4(c,al);
#include <encodings_fragment>
}` }));
    // 光暈:依視線離地面的最近距離遞減。圓殼只畫背面,被地球擋住的部分不會出現
    const halo = new T.Mesh(new T.SphereGeometry(1.1, 96, 64), new T.ShaderMaterial({
      side: T.BackSide, transparent: true, blending: T.AdditiveBlending, depthWrite: false, uniforms: { sun }, vertexShader: VERT,
      fragmentShader: `uniform vec3 sun;varying vec3 vP;${AIR}
void main(){vec3 d=normalize(vP-cameraPosition),q=cameraPosition-d*dot(cameraPosition,d);float b=max(length(q)-1.,0.),a=(exp(-b/.011)*.95+exp(-b/.034)*.32)*smoothstep(.095,.05,b);
gl_FragColor=vec4(air(dot(normalize(q),sun))*a,1.);
#include <encodings_fragment>
}` }));
    sky.renderOrder = 2; halo.renderOrder = 1; group.add(ground, halo, sky);
    return { group, sun: sun.value, hitD: hitD.value, hitV: hitV.value, drift: t => { drift.value = -(t * .0005) % 1; } };
  }
  return { build, toward };
})();
