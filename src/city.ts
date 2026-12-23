import * as T from 'three'
import { atmosphere,type Studio } from './studio'

const cityVS=`
varying vec3 wp,wn,localP,dim;
flat varying vec3 prop;
void main(){
  mat4 m=modelMatrix*instanceMatrix;
  vec4 p=m*vec4(position,1.);
  wp=p.xyz;
  dim=vec3(length(m[0].xyz),length(m[1].xyz),length(m[2].xyz));
  localP=position*dim;
  wn=normalize(mat3(m)*normal);
  prop=instanceColor;
  gl_Position=projectionMatrix*viewMatrix*p;
}`
const cityFS=atmosphere+`
varying vec3 wp,wn,localP,dim;
flat varying vec3 prop;
void main(){
  vec3 N=wn;
  vec3 V=normalize(cameraPosition-wp);
  float roof=step(.7,N.y);
  float a=prop.x;
  float h=prop.y;
  float r=prop.z;
  float dist=length(wp.xz);
  float side=abs(N.z);
  vec2 plane=vec2(mix(localP.z,localP.x,side),localP.y)+vec2(0.,dim.y*.5);
  float edge=mix(dim.z,dim.x,side)*.5-abs(plane.x);
  float top=dim.y*.5-localP.y;
  float lighting=.47+.5*max(0.,dot(N,sunDir));
  vec3 day=mix(vec3(.65,.73,.78),vec3(.26,.34,.42),r)*lighting;
  vec3 night=vec3(.004,.012,.032)*(.38+lighting+a*.51);
  vec3 structure=mix(day,night,dark);
  if(roof>.5||h<.08){
    vec2 u=abs(localP.xz)-dim.xz*.5;
    float band=1.-smoothstep(.05,.3,abs(max(u.x,u.y))-.22);
    structure+=mix(vec3(.01),vec3(.001,.005,.014),dark);
    structure+=dark*band*mix(azure,honey,step(.85,a))*(.015+.11*step(.68,r));
    if(h<.08)structure*=.51;
  } else {
    vec3 R=reflect(-V,N);
    float vert=smoothstep(0.,110.,wp.y);
    float hgt=sat(.5+localP.y/dim.y);
    vec3 ref=panorama(R,2.)*.24;
    vec3 glass=mix(vec3(.186,.252,.302),vec3(.0008,.0038,.0096)+ref*(.04+.29*vert),dark);
    vec2 grid=plane/vec2(1.02+a*.82,3.18+r*.61);
    vec2 cell=fract(grid);
    vec2 aa=max(fwidth(grid)*.46,.011);
    vec2 win=1.-smoothstep(vec2(.386,.299)-aa,vec2(.386,.299)+aa,abs(cell-.5));
    float random=hash21(floor(grid)+a*56.);
    float group=hash21(floor(grid/vec2(3.,1.))+a*43.);
    float bright=smoothstep(.73,.98,.38*random+.62*group);
    float blinds=step(.18,hash21(vec2(a*100.,floor(grid.y))));
    float frames=win.x*win.y*step(.72,edge);
    vec3 color=mix(vec3(.067,.394,.75),vec3(.57,.762,.72),step(.54,random*a+.13));
    color=mix(color,vec3(.99,.56,.235),step(.79,hash21(floor(grid/vec2(4.,1.))+a)));
    structure=mix(structure,glass,frames);
    float topFloor=smoothstep(.9,.935,hgt)*step(hgt,.979);
    float office=step(.67,a)*topFloor*.32;
    float lamps=frames*(bright*blinds+office)*(.15+.52*a)*dark;
    structure+=color*lamps;
    float frame=1.-smoothstep(.1,.34+fwidth(top),abs(top-.58));
    float bevel=1.-smoothstep(.09,.22+fwidth(edge),edge);
    vec3 neon=mix(vec3(.011,.21,.75),vec3(1.,.428,.166),step(.74,a));
    float line=smoothstep(.59,.8,r);
    structure+=neon*(frame*(.011+.23*line)+bevel*(.012+.14*line)) *dark;
    if(r>.87)structure+=teal*.052*step(.923,cell.y)*dark;
    structure+=dark*max(0.,hgt-.4)*ref*.13;
    structure*=mix(.42,1.,smoothstep(0.,9.,wp.y));
  }
  float far=smoothstep(147.,580.,dist);
  structure*=mix(1.,.53,dark);
  vec3 tinted=haze(wp,structure);
  float fog=smoothstep(145.,900.,length(wp.xz));
  vec3 air=mix(vec3(.62,.78,.97),vec3(.011,.033,.068),dark);
  vec3 mixC=mix(tinted,air,far*fog*.61);
  vec3 west=normalize(vec3(-.786,.09,-.618));
  float scattering=pow(max(0.,dot(-V,west)),7.)*exp(-abs(wp.y)*.006);
  mixC+=dark*vec3(.047,.017,.009)*scattering*smoothstep(240.,790.,dist);
  mixC+=dark*vec3(.004,.009,.014)*smoothstep(30.,210.,wp.y)*far;
  gl_FragColor=vec4(mix(mixC,skyColor(-V),smoothstep(480.,1010.,dist)),1.);
}`
const landFS=atmosphere+`
varying vec3 wp;
void main(){
  vec2 coords=wp.xz;
  vec2 g=coords/vec2(64.,48.);
  vec2 road=abs(fract(g+.5)-.5)*vec2(64.,48.);
  float crosswalk=min(road.x,road.y);
  vec3 c=mix(vec3(.33,.395,.44),vec3(.004,.014,.031),dark);
  c*=.71+.24*noise2(coords*.085);
  c*=mix(1.,.58,1.-smoothstep(3.3,4.,crosswalk));
  float rnd=hash21(floor(g));
  float axial=step(road.y,road.x);
  float dist=mix(road.x,road.y,axial);
  float along=mix(coords.y,coords.x,axial);
  float perpendicular=mix(coords.x,coords.y,axial);
  float signDir=sign(fract(perpendicular/mix(64.,48.,axial)+.5)-.5);
  float dashed=step(.65,fract(along*.33));
  float line=1.-smoothstep(.05,.22+fwidth(dist),abs(dist-.12));
  float shoulder=1.-smoothstep(.09,.46+fwidth(dist),abs(dist-3.65));
  float flash=pow(fract((along*signDir-time*7.)/27.+rnd),5.);
  c+=dark*azure*(line*.016*dashed + shoulder*.049);
  c+=mix(honey,teal,step(0.,signDir))*(.022+.21*flash)*exp(-abs(dist-1.8)*2.)*dark;
  c+=dark*vec3(.03,.075,.195)*exp(-abs(crosswalk-3.)*.21)*.16;
  if(district<.5){
    vec2 uv=abs(fract(coords/12.+.5)-.5);
    float l=1.-smoothstep(.003,.02,min(uv.x,uv.y));
    c=mix(vec3(.35,.43,.52),vec3(.001,.007,.019)+l*azure*.092,dark);
  }
  gl_FragColor=vec4(mix(haze(wp,c),skyColor(normalize(wp-cameraPosition)),smoothstep(440.,1040.,length(wp.xz))),1.);
}`

export function surroundings(studio:Studio){
  const city=new T.Group()
  const {uniforms}=studio
  const lots=new T.Mesh(new T.PlaneGeometry(3600,3600),new T.ShaderMaterial({
    uniforms,vertexShader:`varying vec3 wp;void main(){vec4 p=modelMatrix*vec4(position,1.);wp=p.xyz;
      gl_Position=projectionMatrix*viewMatrix*p;}`,fragmentShader:landFS
  }))
  lots.rotation.x=-Math.PI/2;lots.position.y=-.89
  city.add(lots)
  const towers=new T.InstancedMesh(new T.BoxGeometry(),
    new T.ShaderMaterial({uniforms,vertexShader:cityVS,fragmentShader:cityFS}),13500)
  let seed=621
  const rand=()=>((seed=seed*16807%2147483647)/2147483647)
  const m=new T.Matrix4()
  let n=0
  const add=(x:number,y:number,z:number,w:number,h:number,d:number,kind:number,value:number)=>{
    towers.setMatrixAt(n,m.makeScale(w,h,d).setPosition(x,y+h/2,z))
    towers.setColorAt(n++,new T.Color(value,kind,rand()))
  }
  for(let i=-19;i<19;i++)for(let j=-22;j<22;j++){
    const x=(i+.5)*64,z=(j+.5)*48
    const radius=Math.hypot(x,z)
    if((Math.abs(x)<137&&Math.abs(z)<97)||radius>1060)continue
    if(Math.abs(i)===6 && j%3!==1)continue
    if(radius>420 && rand()<.28)continue
    add(x,-.88,z,56,.59,40,0,rand())
    const urban=Math.max(.1,Math.min(1,(radius-146)/234))
    const scale=radius<180?.16:urban
    const cluster=.5+.24*Math.sin(x*.018+1.4)+.24*Math.cos(z*.015)
    for(const side of [-1,1]){
      const xx=x+side*(12+rand()*2), zz=z+rand()*5-2.5
      const w=10+13*rand(),d=13+19*rand()
      const h=(8+Math.pow(rand(),3.41)*(32+cluster*118))*scale+2.4
      const v=rand()
      add(xx,-.3,zz,w,h,d,1,v)
      if(h>58&&rand()>.41){
        add(xx,h-.33,zz,w*.83,h*.146,d*.84,1,v)
        add(xx,h*1.146-.33,zz,w*.58,4.1,d*.46,1,v)
      } else {
        add(xx,h-.31,zz,w*.41,1.55,d*.61,1,v)
        if(radius<270)add(xx+w*.34,h-.3,zz,d*.129,1.14,d*.67,1,v)
      }
    }
  }
  towers.count=n
  city.add(towers)
  return {city,towers}
}
