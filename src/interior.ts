import * as T from 'three'
import { atmosphere,type Studio } from './studio'

export type Unit='A'|'B'|'C'|'D'|'core'
export const sections:{id:Unit,x:number,z:number}[]=[
  {id:'A',x:1,z:-1},{id:'B',x:-1,z:-1},
  {id:'C',x:-1,z:1},{id:'D',x:1,z:1},{id:'core',x:0,z:0}
]
export const unitNames={A:'A 户',B:'B 户',C:'C 户',D:'D 户',core:'公共核心筒'}
export const anchors=[
  {label:'客厅',x:5.43,z:4.7},{label:'餐厨',x:6.52,z:1.96},
  {label:'主卧',x:14.57,z:4.57},{label:'次卧',x:11.65,z:5.47},
  {label:'卫浴',x:10.84,z:1.16},{label:'阳台',x:8.13,z:7.8}
]

const colors=['dedad2','3e4856','bf8856','744635','f5efe6','3c7773','b7763e','e5b670',
  '9c9b96','e2dfd7','344b63','a5adaf','f4eee2','317070','c59977','82b6ce','ffe5ab','30dbff',
  'cb9a5c','768791','467960','85a069','95a3b5','394964','945e45','0d1622','b4a17f','f8f7f4',
  'ffffff','536d7e','d4c8b6','367279'].map(hex=>new T.Color('#'+hex))

const ivs=`
attribute vec2 surface,lightUv;
uniform float cut,isCore;
uniform vec3 origin;
varying vec3 wp,wn;
varying vec2 ab,metric;
flat varying float code;
void main(){
  vec3 point=position;
  code=floor(surface.x*32.);
  // Compress only the tall walls in dollhouse mode; keep door locations and furniture.
  if(point.y>1.24&&isCore<.5){
    point.y=mix(point.y,1.24+(point.y-1.24)*.075,cut);
  }
  wp=(modelMatrix*vec4(point,1.)).xyz;
  wn=normalize(mat3(modelMatrix)*normal);
  ab=lightUv;
  metric=uv;
  gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
}`

const ifs=atmosphere+`
uniform sampler2D baked;
uniform vec3 paint[32];
uniform float accent,muted,cut,isCore,variation;
uniform vec3 origin;
varying vec3 wp,wn;
varying vec2 ab,metric;
flat varying float code;
float brick(vec2 u){
  vec2 g=abs(fract(u+.5)-.5);
  vec2 f=fwidth(u);
  return max(1.-smoothstep(.012,.012+f.x,g.x),1.-smoothstep(.012,.012+f.y,g.y));
}
void main(){
  int k=int(code+.5);
  if(cut>.5&&k==1&&wp.y-origin.y>1.29&&isCore<.5)discard;
  vec3 N=gl_FrontFacing?wn:-wn;
  vec3 V=normalize(cameraPosition-wp);
  vec3 P=abs(wp-origin);
  vec3 color=paint[k];
  float occlusion=texture2D(baked,ab).r;
  occlusion=pow(max(.015,occlusion),.87);
  if(k==5||k==31){
    if(variation==1.) color=vec3(.214,.137,.079);
    else if(variation==2.)color=vec3(.089,.17,.32);
    else if(variation==3.)color=vec3(.165,.193,.124);
  }
  if(k==14||k==24||k==2||k==3){
    vec2 floorUV=(wp-origin).xz*vec2(.62,5.2);
    floorUV.x+=hash21(vec2(floor(floorUV.y),45.2))*1.49;
    vec2 basis=k==14||k==24?floorUV:metric*vec2(1.,4.);
    float grain=noise2(basis*vec2(4.3,46.)+noise2(basis*.63)*4.);
    color*=.91+.16*grain;
    if(k==14||k==24)color*=(.94+hash21(floor(floorUV))*.13)*(1.-.19*brick(floorUV));
  }
  if(k==8||k==22||k==9)color*=1.-.17*brick((wp-origin).xz*1.43);
  if(k==4||k==5||k==6||k==29||k==30||k==31)color*=.94+.1*noise2(metric*88.);
  float lambert=max(dot(N,normalize(vec3(-.450,.82,-.36))),.0);
  vec3 base=color*(vec3(.47,.59,.76)*.51+vec3(1.,.89,.77)*(.34+.56*lambert));
  vec3 ref=panorama(reflect(-V,N),1.6);
  if(k==15||k==25||k==11||k==19||k==18)base=base*.65+ref*.62;
  float daylight=smoothstep(1.97,7.77,P.z)+.44*smoothstep(11.,16.6,P.x);
  float spot=exp(-.78*length(P.xz-vec2(15.46,6.211)))
    +exp(-.78*length(P.xz-vec2(15.46,3.27)))+.73*exp(-.73*length(P.xz-vec2(6.9,2.19)));
  base*=vec3(.79,.85,.97)+vec3(.24,.19,.13)*daylight;
  base+=vec3(.87,.46,.22)*spot*color;
  base*=.107+1.13*occlusion;
  base+=.18*pow(max(0.,1.-dot(N,V)),5.)*color;
  if(k==16)base=honey*1.34;
  if(k==17)base=teal*1.38;
  if(k==28)base=mix(vec3(.58,.81,.94),vec3(.96,.98,1.),.7);
  if(isCore>.5&&k==23)base+=azure*.027;
  base+=accent*teal*.026;
  base=mix(base,base*vec3(.105,.19,.24)+vec3(.002,.01,.021),muted*.96);
  gl_FragColor=vec4(base,1.);
}`

function platform(studio:Studio){
  const geometry=new T.PlaneGeometry(400,400)
  const mat=new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{...studio.uniforms,fadeIn:{value:0}},vertexShader:`
      varying vec3 wp;
      void main(){wp=vec3(position.x,0.,-position.y);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:atmosphere+`
      varying vec3 wp;
      uniform float fadeIn;
      float grid(vec2 p){
        vec2 x=abs(fract(p+.5)-.5)/max(fwidth(p),.0001);
        return 1.-min(1.,min(x.x,x.y));
      }
      void main(){
        vec2 p=wp.xz;
        float r=length(p);
        vec2 d=abs(p)-vec2(17.2,8.57);
        float sdf=max(d.x,d.y);
        float shadeStrength=exp(-abs(sdf)*.57);
        float g=grid(p)*.14+grid(p*.2)*.33;
        vec3 ink=vec3(.004,.016,.035)+vec3(.016,.064,.084)*g;
        ink*=1.-smoothstep(18.,52.,r)*.91;
        float rim=exp(-abs(sdf-.37)*15.);
        float ticks=step(.75,fract(atan(p.y,p.x)*57.296))*step(abs(r-25.),.21);
        float orbit=exp(-abs(r-24.36)*22.)*.083+ticks*.058;
        vec3 c=mix(ink*1.43,ink,dark)*(1.-.65*shadeStrength)+teal*(.28*rim+.032*shadeStrength+orbit);
        gl_FragColor=vec4(c,fadeIn);
      }`
  })
  const mesh=new T.Mesh(geometry,mat)
  mesh.rotation.x=-Math.PI/2
  mesh.position.y=-1.34
  return mesh
}

export function createFloor(studio:Studio){
  const scene=new T.Scene()
  const slab=platform(studio)
  scene.add(slab)
  const units=sections.map(({id,x,z},i)=>{
    const core=id==='core'
    const mat=new T.ShaderMaterial({
      uniforms:{...studio.uniforms,baked:{value:core?studio.coreAO:studio.roomAO},
        origin:{value:scene.position},paint:{value:colors},accent:{value:0},muted:{value:0},
        cut:{value:1},isCore:{value:Number(core)},variation:{value:i}},
      side:T.DoubleSide,vertexShader:ivs,fragmentShader:ifs
    })
    const obj=new T.Mesh(studio.part(core?'Circulation':'Apartment'),mat)
    obj.userData.unit=id
    if(!core){
      obj.position.x=3.1*x
      obj.scale.set(x,1,-z)
    }
    scene.add(obj)
    return obj
  })
  function set(active:Unit|null,cut:boolean,hover:Unit|null=null){
    for(const obj of units){
      const {unit}=obj.userData
      const u=obj.material.uniforms
      u.muted.value=Number(!!active&&active!==unit)
      u.accent.value=Number(active===unit||hover===unit)
      u.cut.value=Number(cut)
    }
  }
  function pick(ray:T.Raycaster):Unit|null{
    const hits=ray.intersectObjects(units,false)
    return hits[0]?.object.userData.unit??null
  }
  function place(position:T.Vector3,scale:number,veil:number){
    scene.position.copy(position)
    for(const obj of units)obj.scale.y=Math.max(.001,scale)
    slab.visible=veil>0
    slab.material.uniforms.fadeIn.value=veil
  }
  return {scene,set,pick,place}
}
