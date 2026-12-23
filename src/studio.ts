import * as T from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import moduleUrl from './assets/kit.glb?url&inline'
import planUrl from './assets/plans.glb?url&inline'
import roomMap from './assets/apartment_ao.png'
import coreMap from './assets/circulation_ao.png'
import suiteAtlas from './assets/suites.png'
import sunset from './assets/twilight.png'
import canopies from './assets/trees.png'

export const storey = 3.6
export const gap = 3.25

// Keep all art bundled locally: the default build also works with file://.
export async function loadStudio() {
  const loader = new T.TextureLoader()
  const [glb, rooms, sky, trees,plan,roomAO,coreAO] = await Promise.all([
    new GLTFLoader().loadAsync(moduleUrl),
    loader.loadAsync(suiteAtlas),loader.loadAsync(sunset),loader.loadAsync(canopies),
    new GLTFLoader().loadAsync(planUrl),loader.loadAsync(roomMap),loader.loadAsync(coreMap)
  ])
  const kit = new Map<string,T.BufferGeometry>()
  roomAO.flipY=coreAO.flipY=false
  for(const project of [glb,plan])project.scene.traverse(o=>{
    if(!(o instanceof T.Mesh))return
    const geo = o.geometry as T.BufferGeometry
    if(!geo.hasAttribute('uv1'))throw Error('GLB 缺少材质 ID：'+o.name)
    geo.setAttribute('surface',geo.getAttribute('uv1'))
    geo.deleteAttribute('uv1')
    if(geo.hasAttribute('uv2')){
      geo.setAttribute('lightUv',geo.getAttribute('uv2'))
      geo.deleteAttribute('uv2')
    }
    geo.computeBoundingBox()
    kit.set(o.name,geo)
    o.material.dispose()
  })
  for (const tex of [rooms,sky,trees]){
    tex.colorSpace=T.SRGBColorSpace
    tex.anisotropy=4
  }
  rooms.flipY=false
  sky.wrapS=T.RepeatWrapping
  const uniforms={
    footprint:{value:Array.from({length:6},()=>new T.Vector3())},
    atlas:{value:rooms},equirect:{value:sky},leaves:{value:trees},
    time:{value:0},dark:{value:1},fxPower:{value:1},distanceToCenter:{value:360},
    network:{value:1},inspection:{value:0}, district:{value:1},
  }
  function part(name:string){
    const geo=kit.get(name)
    if(!geo)throw Error('模型模块缺失：'+name)
    return geo
  }
  function dispose(){
    for(const g of kit.values())g.dispose()
    for(const tex of [rooms,sky,trees,roomAO,coreAO])tex.dispose()
  }
  return {uniforms,part,roomAO,coreAO,dispose}
}
export type Studio=Awaited<ReturnType<typeof loadStudio>>

// Everything below is in linear HDR space. One final optical pass does the display conversion.
export const atmosphere=`
uniform float dark,time,fxPower,distanceToCenter,network,inspection,district;
uniform sampler2D equirect;
const vec3 teal=vec3(.025,1.16,1.62);
const vec3 azure=vec3(.044,.40,1.74);
const vec3 honey=vec3(1.85,.82,.28);
const vec3 pearl=vec3(1.0,1.22,1.41);
const vec3 sunDir=vec3(-.611,.362,-.704);
float hash21(vec2 p){
  vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.103,.0973));
  p3+=dot(p3,p3.yzx+33.33);
  return fract((p3.x+p3.y)*p3.z);
}
float noise2(vec2 p){
  vec2 i=floor(p),f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(hash21(i),hash21(i+vec2(1.,0.)),f.x),
    mix(hash21(i+vec2(0.,1.)),hash21(i+1.),f.x),f.y);
}
float sq(float a){return a*a;}
float sat(float x){return clamp(x,0.,1.);}
vec3 panorama(vec3 d,float mip) {
  float u=fract(.685+atan(d.x,-d.z)*.15915494+.084);
  float v=clamp(.399+asin(clamp(d.y,-1.,1.))*.345,.012,.976);
  vec3 color=textureLod(equirect,vec2(u,v),mip).rgb;
  if(u<.045)color=mix(textureLod(equirect,vec2(1.-u,v),mip).rgb,color,smoothstep(0.,.045,u));
  return color;
}
vec3 skyColor(vec3 d){
  // Aerial perspective is continuous across the procedural and painted skylines.
  float altitude=max(d.y,0.);
  float horizon=mix(.052,.145,smoothstep(.0,.19,altitude));
  vec3 sampleRay=normalize(vec3(d.x,altitude+horizon,d.z));
  vec3 env=panorama(sampleRay,0.0);
  vec3 blue=mix(vec3(.63,.81,.97),vec3(.104,.358,.625),smoothstep(.0,.72,altitude));
  blue+=env.b*.36+vec3(1.,.89,.68)*pow(max(dot(d,sunDir),0.),180.)*3.;
  vec3 twilight=pow(max(env,vec3(0.)),vec3(1.19))*vec3(.72,.91,1.16);
  float west=pow(max(0.,dot(d,normalize(vec3(-.786,.035,-.618)))),9.);
  float sunset=exp(-abs(altitude-.061)*16.)*west;
  twilight+=vec3(.26,.066,.022)*sunset;
  vec3 zenith=vec3(.001,.004,.013);
  vec3 low=mix(vec3(.008,.029,.069),vec3(.087,.046,.047),west);
  twilight=mix(low,twilight+zenith,smoothstep(-.07,.135,d.y));
  return mix(blue,twilight,dark);
}
vec3 haze(vec3 p,vec3 c){
  float z=distance(p,cameraPosition), z0=max(distanceToCenter-126.,0.);
  float farZ=max(0.,z-z0);
  float a=sat((farZ-100.)*.00193);
  float h=exp(-max(p.y,0.)*.012);
  float mist=(a*a*.77+.24*a)*(.64+h*.36);
  vec3 ray=normalize(p-cameraPosition);
  float sun=pow(max(dot(ray,normalize(vec3(-.56,.02,-.79))),0.),6.);
  vec3 fog=mix(vec3(.58,.78,.95),vec3(.004,.018,.044)+vec3(.032,.009,.004)*sun,dark);
  return mix(c,fog,sat(mist));
}
`

export function makeSky(s:Studio) {
  const m=new T.ShaderMaterial({
    uniforms:s.uniforms,side:T.BackSide,depthWrite:false,depthTest:false,
    vertexShader:`varying vec3 dir;
      void main(){ dir=position;vec4 p=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.);
        gl_Position=p.xyww;}`,
    fragmentShader:atmosphere+`
      varying vec3 dir;
      void main(){gl_FragColor=vec4(skyColor(normalize(dir)),1.);}`
  })
  const sky=new T.Mesh(new T.SphereGeometry(1300,52,28),m)
  sky.frustumCulled=false
  sky.renderOrder=-100
  return sky
}
