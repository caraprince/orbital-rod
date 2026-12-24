// 地球儀的外觀:日夜分界、城市燈光、飄動的雲層與大氣層光暈
const Earth = (() => {
  const T = THREE, rad = Math.PI / 180;
  // 大氣顏色:白天藍、晨昏線偏橘、夜晚只剩微光。sunny 為該處日照方向的餘弦
  const AIR = `vec3 air(float sunny){float d=smoothstep(-.22,.3,sunny),t=exp(-pow((sunny+.02)/.13,2.));return mix(vec3(.012,.026,.075),vec3(.17,.42,1.),d)+vec3(.6,.2,.03)*t*.5;}`;
  const VERT = `varying vec2 vU;varying vec3 vN,vP;void main(){vU=uv;vN=normalize(mat3(modelMatrix)*normal);vec4 w=modelMatrix*vec4(position,1.);vP=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`;
  // 落點座標系裡的太陽高度角、方位角換成地球座標的方向
  function toward(lat, lon, { el, az }) {
    const p = lat * rad, l = lon * rad, e = el * rad, a = az * rad, sp = Math.sin(p), cp = Math.cos(p), sl = Math.sin(l), cl = Math.cos(l);
    const north = new T.Vector3(-sp * cl, cp, sp * sl), east = new T.Vector3(-sl, 0, -cl);
    return new T.Vector3(cp * cl, sp, -cp * sl).multiplyScalar(Math.sin(e)).addScaledVector(north, Math.cos(e) * Math.cos(a)).addScaledVector(east, Math.cos(e) * Math.sin(a)).normalize();
  }
  function build(day, relief, lights, clouds) {
    const group = new T.Group(), sun = { value: new T.Vector3(1, 0, 0) }, drift = { value: 0 }, cloudT = { value: clouds };
    clouds.wrapS = T.RepeatWrapping;
    const ground = new T.Mesh(new T.SphereGeometry(1, 128, 96), new T.ShaderMaterial({
      uniforms: { sun, drift, clouds: cloudT, day: { value: day }, relief: { value: relief }, lights: { value: lights } }, vertexShader: VERT,
      fragmentShader: `uniform sampler2D day,relief,lights,clouds;uniform vec3 sun;uniform float drift;varying vec2 vU;varying vec3 vN,vP;${AIR}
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
float g=texture2D(lights,vU).r;o+=mix(vec3(1.,.45,.13),vec3(1.,.83,.55),g)*(g*.5+g*g*1.5)*smoothstep(.1,-.12,s)*(1.-.6*sh);
float rim=1.-max(dot(N,V),0.);o=mix(o,air(s),clamp(pow(rim,3.2)*.85+.05*lit,0.,.9));
gl_FragColor=vec4(o,1.);
#include <encodings_fragment>
}` }));
    const sky = new T.Mesh(new T.SphereGeometry(1.007, 128, 96), new T.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { sun, drift, clouds: cloudT }, vertexShader: VERT,
      // 靠近時雲層淡出,才看得清楚落點;兩極的圖資是拉長的條紋,一併淡掉
      fragmentShader: `uniform sampler2D clouds;uniform vec3 sun;uniform float drift;varying vec2 vU;varying vec3 vN,vP;${AIR}
void main(){vec3 N=normalize(vN),V=normalize(cameraPosition-vP),E=normalize(vec3(N.z,0.,-N.x)+vec3(1e-5,0.,0.)),Q=cross(N,E);vec2 u=vU+vec2(drift,0.);
float k=texture2D(clouds,u).r,s=dot(N,sun),lit=smoothstep(-.12,.25,s),far=smoothstep(.12,1.1,distance(cameraPosition,vP));
float edge=k-texture2D(clouds,u+vec2(dot(sun,E),dot(sun,Q))*.002).r;
vec3 c=mix(vec3(1.,.5,.3),vec3(1.),smoothstep(.0,.35,s))*lit*(.8+edge*.9)*(.45+.6*max(s,0.))+vec3(.034,.045,.075)*(1.-lit);
float rim=1.-max(dot(N,V),0.);c=mix(c,air(s),clamp(pow(rim,3.2)*.85,0.,.9));
gl_FragColor=vec4(c,smoothstep(.06,.8,k)*.9*far*smoothstep(1.,.965,abs(N.y))*mix(.55,1.,lit));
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
    return { group, sun: sun.value, drift: t => { drift.value = -(t * .0005) % 1; } };
  }
  return { build, toward };
})();
