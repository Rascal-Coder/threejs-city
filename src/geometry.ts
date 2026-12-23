import * as T from 'three'
import { sites } from './estate'
import { atmosphere, type Studio } from './studio'
import { cladding } from './architecture'
import { lake } from './water'
import { traffic } from './traffic'

type Item = { matrix:T.Matrix4; color:T.Color }
type Kind = 'box'|'disc'
export const poolH=.41

// A site-space light field. It costs one filtered sample regardless of tree/light count.
function localLight(){
  const c=document.createElement('canvas')
  c.width=1536;c.height=1152
  const ctx=c.getContext('2d')!
  ctx.setTransform(6,0,0,6,768,576)
  ctx.fillStyle='rgb(0,0,0)'
  ctx.fillRect(-128,-96,256,192)
  function spot(x:number,z:number,r:number,h:number,color:string){
    ctx.save()
    ctx.globalCompositeOperation='lighter'
    ctx.translate(x,z);ctx.scale(r,h)
    const g=ctx.createRadialGradient(0,0,0,0,0,1)
    g.addColorStop(0,color);g.addColorStop(1,'rgba(0,0,0,0)')
    ctx.fillStyle=g;ctx.fillRect(-1,-1,2,2)
    ctx.restore()
  }
  const field=new T.CanvasTexture(c)
  field.flipY=false
  return {field,spot}
}

const treeVS=`
varying vec2 uvTree;
varying vec3 point;flat varying vec3 tag;
varying vec2 center;
uniform float time;
void main(){
  tag=instanceColor;
  vec4 p=instanceMatrix*vec4(position,1.);
  p.x+=.055*sin(time*1.48+p.x)*uv.y*uv.y;
  center=instanceMatrix[3].xz;
  point=p.xyz;
  uvTree=uv;
  gl_Position=projectionMatrix*viewMatrix*p;
}`
const treeFS=atmosphere+`
uniform sampler2D leaves,field;
varying vec2 uvTree;
varying vec3 point;flat varying vec3 tag;
varying vec2 center;
void main(){
  vec2 cell=vec2(mod(floor(tag.x+.5),2.),1.-floor((tag.x+.5)*.5));
  vec2 st=clamp(uvTree,.022,.984);
  vec4 leaf=texture2D(leaves,(cell+st)*.5);
  if(leaf.a<.38)discard;
  vec3 irradiance=texture2D(field,vec2(.5)+center/vec2(256.,192.)).rgb;
  float crown=sin(st.y*2.82);
  float ambient=.46+.68*smoothstep(.02,.86,st.y);
  vec3 albedo=pow(leaf.rgb,vec3(.87))*(.77+.32*tag.y);
  albedo=mix(albedo,vec3(dot(albedo,vec3(.26,.63,.11))),.29);
  vec3 night=albedo*vec3(.047,.143,.21)*ambient;
  night+=albedo*vec3(.71,.39,.15)*(irradiance.r+tag.z*.26)*crown;
  night+=albedo*vec3(.04,.38,.59)*irradiance.g*crown;
  night+=teal*.004*crown;
  vec3 col=mix(albedo*ambient,night,dark);
  gl_FragColor=vec4(haze(point,col),1.);
}`

function canopy(studio:Studio,trees:number[][],field:T.Texture) {
  const verts:number[]=[],indices:number[]=[],tex:number[]=[]
  for(let i=0;i<3;i++){
    const angle=i*Math.PI/3
    const x=Math.cos(angle)*.5,z=Math.sin(angle)*.5
    const j=i*4
    // The upper ends spread apart, keeping the crown volumetric in aerial shots.
    verts.push(-x,0,-z,x,0,z,x-z*.33,1,z+x*.33,-x-z*.33,1,-z+x*.33)
    tex.push(0,0,1,0,1,1,0,1)
    indices.push(j,j+1,j+2,j,j+2,j+3)
  }
  verts.push(-.39,.52,.39,.39,.52,.39,.39,.74,-.39,-.39,.74,-.39)
  tex.push(.09,.32,.91,.32,.91,.94,.09,.94)
  indices.push(12,13,14,12,14,15)
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(verts,3))
  geo.setAttribute('uv',new T.Float32BufferAttribute(tex,2))
  geo.setIndex(indices)
  const mat=new T.ShaderMaterial({
    uniforms:{...studio.uniforms,field:{value:field}},vertexShader:treeVS,fragmentShader:treeFS,
    side:T.DoubleSide
  })
  const cluster=new T.InstancedMesh(geo,mat,trees.length)
  const obj=new T.Object3D()
  trees.forEach(([x,z,h,i,rand],j)=>{
    obj.position.set(x,-.07,z)
    obj.scale.set(h*(i===2?.91:1),h,h)
    obj.rotation.y=rand*Math.PI*2
    obj.updateMatrix()
    cluster.setMatrixAt(j,obj.matrix)
    cluster.setColorAt(j,new T.Color(i,rand,Number(j%5===0)))
  })
  return cluster
}

function siteMaterial(studio:Studio,field:T.Texture) {
  const mat=new T.MeshLambertMaterial()
  mat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,studio.uniforms,{field:{value:field}})
    shader.vertexShader='varying vec3 locationWS,paint,sideWS;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      locationWS=(modelMatrix*instanceMatrix*vec4(position,1.)).xyz;
      paint=instanceColor;
      sideWS=normalize(mat3(instanceMatrix)*normal);
    `)
    shader.fragmentShader=atmosphere+'uniform sampler2D field; varying vec3 locationWS,paint,sideWS;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec2 xz=locationWS.xz;
      vec3 flux=texture2D(field,.5+xz/vec2(256.,192.)).rgb;
      float street=1.-step(-.355,locationWS.y);
      float grass=step(paint.r*1.25,paint.g)*step(paint.b*1.3,paint.g);
      float k=noise2(xz*4.)+.5*noise2(xz*27.);
      float detail=1.-abs(k-.47)*.18;
      vec2 tile=abs(fract(xz*vec2(1.,.5)+.5)-.5);
      float grooves=1.-smoothstep(.004,.012+length(fwidth(xz)),min(tile.x,tile.y));
      float stone=float(paint.r>.435&&paint.b<.75);
      float textureTerm=detail*(1.-grooves*stone*.22);
      vec3 skyLight=outgoingLight*vec3(.043,.095,.162);
      vec3 art=skyLight+vec3(.001,.009,.024);
      art=mix(art,vec3(.0015,.025,.024)*(.37+k*.9),grass*.89);
      art+=honey*flux.r*(.16+.16*k)+teal*flux.g*.52;
      art*=1.-.81*flux.b;
      art+=pow(max(dot(reflect(normalize(locationWS-cameraPosition),sideWS),vec3(-.34,.42,-.836)),0.),26.)*vec3(.012,.028,.058);
      if(street>.5)art=art*.48+vec3(.001,.004,.012);
      if(paint.r>.78&&locationWS.y<0.)art+=vec3(.09,.18,.31);
      if(paint.r>.91&&locationWS.y>.34)art+=teal*.69;
      if(paint.r>.75&&paint.g<.59)art+=honey*.28;
      outgoingLight=mix(outgoingLight*(1.-flux.b*.56),art,dark)*textureTerm;
      #include <opaque_fragment>
    `)
  }
  return mat
}

class Batch {
  
  private items = new Map<Kind,Item[]>()
  private temp = new T.Object3D()
  add(kind:Kind, x:number,y:number,z:number, w:number,h:number,d:number, color:string, angle=0) {
    const obj = this.temp
    obj.position.set(x,y+h/2,z)
    obj.rotation.y = angle
    obj.scale.set(w,h,d)
    obj.updateMatrix()
    if(!this.items.has(kind)) this.items.set(kind,[])
    this.items.get(kind)!.push({matrix:obj.matrix.clone(),color:new T.Color(color)})
  }
  box = (x:number,y:number,z:number,w:number,h:number,d:number,color:string,angle=0) =>
    this.add('box',x,y,z,w,h,d,color,angle)

  build(material:T.Material) {
    const group = new T.Group()
    for (const [kind,rows] of this.items) {
      const geo = kind==='box' ? new T.BoxGeometry() :
        new T.CylinderGeometry(.5,.5,1,96)
      const mesh = new T.InstancedMesh(geo,material,rows.length)
      rows.forEach(({matrix,color},i) => {
        mesh.setMatrixAt(i,matrix)
        mesh.setColorAt(i,color)
      })
      mesh.castShadow = false
      mesh.receiveShadow = true
      group.add(mesh)
    }
    return group
  }
}


export function landscape(studio:Studio) {
  const group = new T.Group()
  const park = new Batch()
  const box=park.box
  const trees:number[][]=[]
  const {field,spot}=localLight()
  const lightLocations:T.Vector3[]=[]
  let seed=468
  const rand=() => ((seed=seed*16807%2147483647)/2147483647)
  box(0,-.88,0,240,.52,172,'#687887')
  box(0,-.36,0,211,.36,143,'#cad1cf')
  box(0,0,0,203,.09,135,'#97b76e')
  const path='#ded9ca', edge='#f6f1e3'
  for(const s of [-1,1]){
    // Four lanes and zebra crossings around the site.
    for(const d of [-4,0,4]){
      for(let i=-102;i<=102;i+=6) box(i,-.35, s*78.7+d,3.3,.03,.16,'#ecf1ed')
      for(let i=-66;i<=66;i+=6) box(s*112.7+d,-.35,i,.16,.03,3.3,'#ecf1ed')
    }
    for(let i=0;i<13;i++)for(const r of [-1,1]){
      box(r*99,-.35,s*(72.7+i),4,.035,.52,edge)
      box(s*(106.7+i),-.35,r*65,.52,.035,4,edge)
    }
    box(0,.09,s*58,195,.06,5,path)
    box(s*95,.09,0,4.6,.06,120,path)
    box(s*33,.09,0,5,.07,116,path)
    box(0,.09,s*18.5,190,.08,3.6,path)
    for(let j=-8;j<=8;j++){
      const x=j*12
      if(Math.abs(x)>6){
        box(x,.09,s*65,10.8,1.2,2,'#466f43')
        box(x,.09,s*66,11,.47,.4,edge)
      }
      if(x===0&&s===1)continue
      spot(x,s*69,8,11,'#790600')
      lightLocations.push(new T.Vector3(x,.12,s*69))
    }
  }
  function tree(x:number,z:number,h:number,pine=false) {
    const type=pine?2:[0,1,0,1,3][Math.floor(rand()*5)]
    trees.push([x,z,h,type,rand()])
    spot(x,z,h*.62,h*.53,'#0000b1')
    if(rand()<.33)spot(x+.4,z+.46,3.9,3.9,rand()<.66?'#690000':'#003200')
  }
  for(const s of [-1,1]){
    for(let x=-97;x<=97;x+=5.5)if(Math.abs(x)>8)tree(x,.6*rand()+s*63,4+rand()*3)
    for(let z=-62;z<=62;z+=5.7) tree(s*100,z,5+rand()*4,true)
    for(let z=-54;z<55;z+=6.5) tree(37*s,z,4.6+rand()*3,true)
    for(let x=-90;x<=90;x+=6) if(Math.abs(x)>18 && Math.abs(Math.abs(x)-33)>5)tree(x,14*s,3+rand()*3)
  }
  for(const {x,z} of sites) {
    for(const s of [-1,1]){
      spot(x,z+11.6*s,11,6,'#cc0200')
      for(let k=-2;k<=2;k++)spot(x+k*7,z+s*10.2,6,3.75,'#004500')
      spot(x+18.6*s,z,4.8,12,'#003200')
      for(const a of [-1,1])lightLocations.push(new T.Vector3(x+s*20.5,.2,z+a*10.6))
    }
    box(x,.09,z,43,.17,23,'#b4b6ad')
    box(x,.12,z,5,.08,39,path)
    for(const a of [-1,1]) {
      box(x+a*22,.12,z,2,.07,38,path)
      for(const s of [-1,1]){
        box(x+s*12,.1,z+a*13,16,.95,1.35,'#4b8243')
        for(let j=0;j<3;j++) tree(x+s*(6+j*6+rand()),z+a*15.8,3+rand()*3)
        for(let j=0;j<4;j++) tree(x+s*(24+rand()*3),z+a*(3+j*4),4+rand()*4,j%3===0)
      }
    }
  }
  // Water garden, island and pedestrian bridge.
  park.add('disc',0,.09,0,57,.18,30,path)
  park.add('disc',0,.09,0,53.7,.246,26.7,edge)
  park.add('disc',0,.09,0,52,.28,25,'#195761')
  for(const s of [-1,1])spot(s*13,0,25,20,'#006000')
  for(let i=-25;i<=25;i++) box(7,.42,i*.53,4.4,.28,.49,'#b28053')
  for(const x of [4.96,9.04]){
    box(x,1.44,0,.11,.13,25,'#735238')
    box(x,1.382,0,.104,.057,25,'#fccea2')
    for(let i=-12;i<=12;i+=2)box(x,.69,i,.12,.8,.12,'#735238')
  }
  // Sports court and open-air pergola.
  box(63,.1,0,35,.16,22,'#388f83')
  box(63,.26,0,27,.08,14,'#608da9')
  box(63,.35,0,.15,.04,14,edge)
  for(const s of [-1,1]){
    box(63,.35,6.95*s,27,.04,.13,edge)
    box(63+13.5*s,.35,0,.15,.04,14,edge)
    box(63+s*11,.36,0,4.93,.04,5,'#e39c72')
    box(63+s*14,0,0,.16,3.6,.16,'#355569')
    box(63+s*13.4,3.3,0,.17,1.1,1.9,edge)
    for(let i=0;i<7;i++)tree(s*5*rand()-87,i*3-9,4+4*rand())
  }
  box(-64,.1,0,31,.18,16,path)
  for(let j=0;j<4;j++)for(const s of [-1,1]) box(-73+j*6,.27,s*4,.44,3.4,.44,'#805638')
  for(let j=0;j<20;j++)box(-74+j,3.67,0,.6,.45,10,'#c08953')
  for(const x of [-77,-51,86,91]) for(const z of [-8,0,8])tree(x,z,4+rand()*4)
  // Residential gate, access paving and small vehicles.
  box(0,.1,64,13,.18,14,path)

  spot(0,64,15,10,'#dd3000')
  for(const s of [-1,1]){
    for(let j=-4;j<=4;j++){
      spot(j*21,18.5*s,6.4,3.8,'#5f1500')
      lightLocations.push(new T.Vector3(j*21,.16,s*20.2))
    }
    for(let i=-5;i<=5;i++){
      spot(s*98,12*i,6,6,'#480300')
      lightLocations.push(new T.Vector3(s*98,.13,12*i))
    }
    for(let i=-3;i<=3;i++){
      spot(s*33,13*i,4,5,'#4b0a00')
    }
  }
  const gate=new T.Mesh(studio.part('Gate'),cladding(studio))
  gate.position.set(0,.11,65)
  // Put the entrance inscription in the world, not in a screen-space title.
  const sign=document.createElement('canvas')
  sign.width=2048
  sign.height=256
  const font=sign.getContext('2d')!
  font.textAlign='center'
  font.textBaseline='middle'
  font.fillStyle='#ffe2b9'
  font.font='600 159px SimSun,"Noto Serif SC",serif'
  ;[...'云栖里'].forEach((char,i)=>font.fillText(char,1024+286*(i-1),126))
  for(const x of [328,1720]){
    font.fillRect(x-170,124,340,3)
    font.beginPath()
    font.moveTo(x,118);font.lineTo(x-8,126);font.lineTo(x,134);font.lineTo(x+8,126)
    font.fill()
  }
  const signTex=new T.CanvasTexture(sign)
  signTex.anisotropy=8
  const inscription=new T.Mesh(new T.PlaneGeometry(9.28,1.16),
    new T.MeshBasicMaterial({color:new T.Color(2.45,1.91,1.34),map:signTex,transparent:true,depthWrite:false}))
  inscription.position.set(0,5.56,69.147)
  group.add(inscription)
  const sculpture=new T.Mesh(studio.part('Orbit'),cladding(studio))
  sculpture.position.set(-5,.57,0)
  const lamps=new T.InstancedMesh(studio.part('Lantern'),cladding(studio),lightLocations.length)
  const matrix=new T.Matrix4()
  lightLocations.forEach((v,i)=>{
    lamps.setMatrixAt(i,matrix.makeRotationY(v.z>0?0:Math.PI).setPosition(v))
  })
  group.add(gate,sculpture,lamps)
  const pond=lake(studio)
  const cars=traffic(studio)
  group.add(park.build(siteMaterial(studio,field)),canopy(studio,trees,field),pond.group,cars.group)
  return {group,tick(t:number,near:boolean){
    pond.tick(near)
    cars.tick(t)
  },dispose(){field.dispose();pond.dispose()}}
}
