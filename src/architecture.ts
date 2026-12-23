import * as T from 'three'
import { breakdown, type Breakdown } from './unfold'
import { atmosphere, storey, type Studio } from './studio'

// UV0 stores metric cladding coordinates or the suite atlas island. UV1 encodes
// a 24-way material ID + a stable face seed, authored by build_estate.py.
const vertex=`
attribute vec2 surface;
uniform float first;
varying vec2 uv0;
varying vec3 wp,nrm;
flat varying vec3 tag;
void main(){
  uv0=uv;
  mat4 m=modelMatrix;
  float floorID=first;
  #ifdef USE_INSTANCING
    m=m*instanceMatrix;
    floorID+=float(gl_InstanceID);
  #endif
  vec4 w=m*vec4(position,1.);
  wp=w.xyz;
  nrm=normalize(mat3(m)*normal);
  tag=vec3(floor(surface.x*32.),surface.y,floorID);
  gl_Position=projectionMatrix*viewMatrix*w;
}`
const fragment=atmosphere+`
uniform sampler2D atlas;
uniform vec3 footprint[6];
uniform vec3 tint;
uniform float layer,focus,level,seed,cap;
varying vec3 wp,nrm;
flat varying vec3 tag;
varying vec2 uv0;
float seam(vec2 uv,float thickness){
  vec2 w=fwidth(uv);
  vec2 f=abs(fract(uv+.5)-.5);
  vec2 g=1.-smoothstep(vec2(thickness),vec2(thickness)+w,f);
  return max(g.x,g.y);
}

// Local parallax reflections. Trace against the other wings' actual bounding prisms,
// then add the last few percent of horizon light on the outer faces of the glazing.
vec3 glassProbe(vec3 p,vec3 r,vec3 env){
  float sunset=pow(max(dot(r,normalize(vec3(-.706,.13,-.691))),0.),10.);
  float d=1400.;
  vec2 dir=r.xz+vec2(.00001);
  vec2 reach=vec2(17.75,8.89)/abs(dir);
  vec3 sampleColor=env;
  for(int i=0;i<6;i++){
    vec3 ref=footprint[i];
    vec2 dt=(ref.xz-p.xz)/dir;
    vec2 low=dt-reach;
    vec2 high=dt+reach;
    float t=max(low.x,low.y);
    if(t>2.&&t<d&&t<min(high.x,high.y)){
      vec3 hit=p+r*t;
      if(hit.y<-.5||hit.y>ref.y+2.6)continue;
      vec2 local=hit.xz-ref.xz;
      float dx=low.x>low.y?local.y:local.x;
      float level=fract((hit.y-.25)/3.6);
      float cove=exp(-abs(level-.075)*26.);
      float trim=exp(-abs(abs(dx)-(low.x>low.y?6.4:14.6))*6.);
      float profile=exp(-abs(hit.y-ref.y)*2.1);
      vec3 glass=vec3(.005,.022,.046)+env*.093;
      glass+=teal*(.076*trim+.21*profile+.027*cove);
      glass+=vec3(.064,.035,.016)*smoothstep(.76,.984,hash21(vec2(floor(hit.y/3.6),ref.x)))*level;
      sampleColor=mix(env,glass,1.-smoothstep(45.,147.,t));
      d=t;
    }
  }
  float edge=exp(-abs(r.y-.055)*8.);
  return sampleColor+step(1000.,d)*sunset*edge*vec3(.267,.093,.017);
}
void main(){
  vec3 N=normalize(nrm)*(gl_FrontFacing?1.:-1.);
  vec3 V=normalize(cameraPosition-wp);
  vec3 R=reflect(-V,N);
  float fr=pow(1.-abs(dot(V,N)),3.);
  float normalLight=.48+max(0.,dot(N,sunDir))*.85+.12*N.y;
  float kind=tag.x;
  int mat=int(kind+.5);
  float f=tag.z;
  
  float glow=fract((time*9.-wp.y)/86.+seed*.13);
  float sweep=exp(-glow*27.)*fxPower*dark;
  float occ=1.-.42*smoothstep(.71,1.,fract((wp.y-.26)/3.6))*(1.-abs(N.y));
  vec3 sky=panorama(R,1.15);
  vec3 reflection=mix(vec3(.19,.32,.47)+sky*.43,sky*vec3(1.,1.5,2.)+vec3(.007,.016,.035),dark);
  if(dark>.5&&(mat==4||mat==5||mat==14||mat==17)&&seed>.5){
    reflection=glassProbe(wp,R,reflection);
  }
  vec3 moon=mix(vec3(.97,.99,1.),vec3(.069,.116,.191)*(.73+.16*N.x+.084*N.z),dark);
  vec3 lit=moon*normalLight*occ;
  vec3 rim=reflection*(.18+.65*fr);
  vec3 warm=mix(vec3(.92,.63,.36),honey,dark);
  // Recessed windows and the luminous ground-floor lobby.
  vec3 c=vec3(0.);
  if(mat==4||mat==17){
    float lobby=mat==17?1.:0.;
    float closeUp=1.-smoothstep(30.,116.,length(cameraPosition-wp));
    // Projected room detail vanishes at tower scale. Randomness is constant
    // across a whole apartment, independent of camera or interpolated UV noise.
    float axis=step(abs(N.x),abs(N.z));
    float horizontal=mix(wp.z,wp.x,axis);
    float rightHalf=step(0.,sin((horizontal+0.01)*.0951998));
    float unit=rightHalf+2.*step(0.,N.z+N.x)+4.*axis;
    float state=hash21(vec2(floor(f+.5)+seed*31.,unit+seed*7.));
    float on=mix(smoothstep(.805,.92,state),1.,lobby);
    vec2 p=fract(uv0*4.);
    vec2 tileID=mod(floor(uv0*4.)+floor(vec2(f*1.4+seed*2.,f*.7+seed)),4.);
    vec2 drift=vec2(dot(V,vec3(N.z,0.,-N.x)),-V.y)*.046;
    vec3 room=texture2D(atlas,(tileID+clamp(p+drift,.037,.963))*.25).rgb;
    float profile=pow(sat(1.-p.y),2.);
    float border=(1.-smoothstep(.415,.491,max(abs(p.x-.5),abs(p.y-.5))));
    vec3 glazing=reflection*(.34+.67*fr)+vec3(.0015,.007,.019);
    float ambient=.016+.031*profile;
    vec3 shade=vec3(.075,.365,.722)*ambient;
    vec3 wash=vec3(.84,.392,.126)*(.158+.3*profile)*on;
    vec3 nightRoom=mix(shade+wash,room*(.127+1.34*on+.61*lobby)*border+shade*.42,closeUp);
    c=glazing*(1.-on*.34)+nightRoom*(.24+dark*.76)*(1.-fr*.72);
    vec2 lamp=vec2((p.x-.5)*2.7,p.y*1.9);
    c+=exp(-dot(lamp,lamp)*6.)*vec3(.66,.32,.094)*(.07+.49*on)*dark;
    c+=teal*.011*exp(-abs(p.y-.96)*9.);
  }else if(mat==5||mat==14){
    float rail=float(mat==14);
    c=reflection*(.53+.72*fr)+vec3(.002,.013,.029)+lit*.032;
    c+=rail*(.012+.031*fr)*teal;
    if(mat==14)c+=teal*.015*seam(uv0*vec2(.66,.02),.01);
  }else if(mat==6||mat==8||mat==13||mat==16){
    float lineLight=mat==6?.24:mat==8?.82:mat==13?.88:1.62;
    vec3 lineTint=mat==6?mix(azure,teal,.19+.25*sin(seed)):mat==8?pearl:teal;
    float path=exp(-fract(-wp.y/33.+time*.54+seed*.3)*9.);
    lineLight*=mat==13?(1.+2.5*path*fxPower):1.;
    if(mat==6 && mod(f,5.)>.5)lineLight*=.19;
    c=lineTint*mix(.19,lineLight,dark)+rim*.16;
    c+=sweep*vec3(.09,.47,.82);
  }else if(mat==7) {
    float lum=seed<.5||f<1.5||wp.y>=cap?1.29:.11+.086*step(.81,hash21(vec2(seed,floor(f+.5))));
    c=warm*mix(.36,lum,dark);
  }
  else if(mat==9){
    c=reflection*.61+lit*vec3(.008,.045,.116);
    c+=seam(uv0*vec2(3.,3.),.016)*lit*.22;
  }else if(mat==10) c=vec3(.128,.27,.08)*lit+vec3(.004,.018,.003);
  else if(mat==11||mat==18){
    c=lit*(mat==18?.89:.62)*(.99-.22*seam(uv0*vec2(.42,.7),.007))+rim*.32;
  }else if(mat==12){
    c=vec3(.52,.25,.087)*lit*(.94-.32*seam(uv0*vec2(.31,4.),.017))+rim*.38;
  }else if(mat==15)c=vec3(6.,.157,.03)*(.16+smoothstep(.74,1.,sin(time*4.5+seed*.7))*1.2);
  else if(mat==19)c=reflection*1.31+teal*(.24+.034*sin(wp.x*9.+time));
  else if(mat==21){
    c=reflection*1.56+vec3(.055,.18,.32)*(.48+fr);
    c+=honey*pow(max(0.,dot(R,normalize(vec3(-.46,.42,.85)))),22.);
    c+=teal*(.15+1.88*pow(max(0.,cos(8.*R.y+R.x*1.6+time*.34)),32.));
  }
  else if(mat==22)c=vec3(5.,6.,8.);
  else if(mat==23)c=vec3(6.,.085,.012);
  else{
    vec3 pigment=mat==0?vec3(.68,.75,.82):mat==1?vec3(.048,.074,.118):
      mat==2?vec3(1.,.51,.18):mat==3?vec3(.23,.29,.34):vec3(.017,.025,.054);
    if(mat==2)lit=mix(lit,vec3(.3,.27,.21)*normalLight, .67*dark);
    c=lit*pigment+rim*(mat==2?.56:.27);
    c+=vec3(1.,.71,.45)*pow(max(0.,dot(R,sunDir)),66.)*(1.-.62*dark);
  }
  float top=clamp(wp.y/max(1.,cap),0.,1.);
  if(seed>0.){
    c*=mix(.64+.38*top,1.,smoothstep(.25,.85,dot(c,vec3(.3,.6,.1))));
    c+=azure*dark*(.002+.006*top);
    vec3 golden=vec3(.071,.032,.011)*smoothstep(.48,1.,top)*max(0.,dot(N,vec3(.52,0.,.83)));
    c+=golden*dark*.51;
    c+=sweep*(teal*.201+azure*.105);
    if(layer>.001){
      float value=dot(c,vec3(.23,.65,.12));
      c=mix(c,tint*(.18+.95*value)+pearl*pow(sat(value-.38),2.)*.4,layer);
    }
    c+=teal*focus*(.018+.14*fr);
    if(level>.5){
      if(abs(f-level)<.3){
        c=vec3(1.,.363,.055)*(.21+c.g*.83)+c*.55;
      }else c*=.74;
    }
  }
  gl_FragColor=vec4(haze(wp,c),1.);
}`
export function cladding(studio:Studio,seed=0,first=0,cap=1) {
  return new T.ShaderMaterial({
    name:'YQ / anodized glass',
    uniforms:{...studio.uniforms,tint:{value:new T.Color(0xffffff)},layer:{value:0},focus:{value:0},
      level:{value:0},seed:{value:seed},first:{value:first},cap:{value:cap}},
    vertexShader:vertex,fragmentShader:fragment,side:T.DoubleSide
  })
}

export function residence(studio:Studio,floors:number,index:number){
  const variant=[0,1,2,2,0,1][index]
  const root=new T.Group()
  const base=new T.Mesh(studio.part('Lobby'+variant),cladding(studio,index+1,1,floors*storey))
  const levels=new T.InstancedMesh(studio.part('Suite'+variant),cladding(studio,index+1,2,floors*storey),Math.max(1,floors-1))
  levels.count=floors-1
  levels.instanceMatrix.setUsage(T.DynamicDrawUsage)
  const roof=new T.Mesh(studio.part('Crown'+variant),cladding(studio,index+1,floors,floors*storey))
  root.add(base,levels,roof)
  const matrix=new T.Matrix4()
  let cache=''
  function arrange(b:Breakdown){
    const key=b.progress+':'+b.floor
    if(cache===key)return
    cache=key
    for(const obj of [base,levels,roof]){
      obj.material.uniforms.level.value=b.progress>.12?b.floor:0
    }
    const moveBase=b.floor===1
    base.position.set(0,moveBase?b.localY:0,moveBase?b.shift:0)
    base.scale.y=moveBase?Math.max(.001,1-b.peel):1
    base.visible=!moveBase||b.peel<.99
    for(let i=0;i<floors-1;i++){
      const active=i+2===b.floor
      const size=active?Math.max(.00001,1-b.peel):1
      matrix.makeScale(size<.001 ? .00001:1,size,size<.001 ? .00001:1)
      matrix.setPosition(0,active?b.localY:b.y(i+2),active?b.shift:0)
      levels.setMatrixAt(i,matrix)
    }
    levels.instanceMatrix.needsUpdate=true
    levels.computeBoundingBox()
    levels.computeBoundingSphere()
    roof.position.y=b.y(floors)+storey+(b.floor===floors?b.pull*5:0)
    roof.material.uniforms.level.value=0
  }
  function set(amount:number,selected:number){
    arrange(breakdown(.455*amount,selected||1,floors))
  }
  set(0,0)
  function locate(hit:T.Intersection){
    if(hit.object===roof)return floors
    if(hit.object===levels)return 2+(hit.instanceId??0)
    return 1
  }
  function colorize(tint:T.Color|null,focus:number){
    for(const mesh of [base,levels,roof]){
      const u=mesh.material.uniforms
      if(tint)u.tint.value.copy(tint)
      u.layer.value=tint ? .9:0
      u.focus.value=focus
    }
  }
  return {root,set,arrange,locate,colorize}
}
