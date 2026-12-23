import * as T from 'three'
import { atmosphere, storey, type Studio } from './studio'
import { sites,type Block } from './estate'

// GPU effects share one simulation clock; no geometry is rebuilt during an animation.
export function energy(studio:Studio,blocks:Block[]){
  const group=new T.Group(),paths=new T.Group(),selection=new T.Group()
  group.add(paths,selection)
  const common={uniforms:studio.uniforms,transparent:true,depthWrite:false,
    side:T.DoubleSide,blending:T.AdditiveBlending}
  const vs=`
    varying vec2 st;varying vec3 pos;
    void main(){
      vec4 w=modelMatrix*vec4(position,1.);
      pos=w.xyz;
      st=uv;
      gl_Position=projectionMatrix*viewMatrix*w;
    }`
  function light(geo:T.BufferGeometry,fragment:string){
    return new T.Mesh(geo,new T.ShaderMaterial({
      ...common,vertexShader:vs,fragmentShader:atmosphere+`
      varying vec2 st;varying vec3 pos;
      void main(){${fragment}}`
    }))
  }

  // Survey reticle and compass engraved in the ground outside the parcel.
  const annulus=light(new T.PlaneGeometry(330,330),`
    vec2 p=st-.5;
    float a=atan(p.y,p.x)*.15915494;
    float r=length(p);
    if(r<.361||r>.491)discard;
    float tick=fract((a+time*.0018)*360.);
    float major=step(.91,fract((a+time*.0018)*36.));
    float ruler=step(.7,tick)*step(abs(r-.433),.003+.008*major);
    float clockA=1.-smoothstep(.00045,.0011,abs(r-.427));
    float clockB=(1.-smoothstep(.00028,.00091,abs(r-.449)))*step(.35,fract(a*18.-time*.12));
    float head=pow(fract(a*4.-time*.17),7.);
    float trace=exp(-abs(r-.411)*211.)*head;
    float band=max(0.,1.-abs(r-.429)*32.);
    vec3 c=teal*(ruler*.29+.19*clockA+clockB*.095)+azure*(trace*1.3+band*.019);
    gl_FragColor=vec4(c,dark*fxPower*smoothstep(74.,186.,distanceToCenter));
  `)
  annulus.rotation.x=-Math.PI/2;annulus.position.y=.26
  group.add(annulus)

  for(const side of [-1,1]){
    for(const axis of [0,1]){
      const beam=light(new T.PlaneGeometry(axis?142:210,4),`
        float p=fract(st.x*3.-time*.37);
        float profile=abs(st.y-.5);
        float ray=exp(-profile*39.)+.23*exp(-profile*9.);
        vec3 c=mix(azure,teal,p)*ray*(.46+2.21*pow(p,5.));
        gl_FragColor=vec4(c,fxPower*dark);
      `)
      beam.rotation.x=-Math.PI/2
      beam.rotation.z=axis?Math.PI/2:0
      beam.position.set(axis?105*side:0,.08,axis?0:71*side)
      group.add(beam)
    }
  }
  function floorRing(scale:number,primary=false){
    const mesh=light(new T.PlaneGeometry(scale,scale),`
      vec2 q=st-.5;
      float r=length(q);
      float a=atan(q.y,q.x);
      float sweep=pow(fract(a*.15915-time*.25),5.)*step(r,.4);
      float dash=step(.4,fract(a*16.55+time*.6));
      float h=exp(-abs(r-.41)*272.)+dash*exp(-abs(r-.445)*185.)*.76;
      float p=fract(time*.38);
      float pulse=exp(-abs(r-.46*p)*118.)*(1.-p);
      gl_FragColor=vec4(teal,${primary?'(.8+dark*.32)':'dark*.38'}*(h+pulse+sweep*.44)*fxPower);
    `)
    mesh.rotation.x=-Math.PI/2
    return mesh
  }
  const ping=floorRing(72)
  ping.position.y=.56
  group.add(ping)
  const lock=floorRing(63,true)
  lock.position.y=.61
  selection.add(lock)
  selection.visible=false

  function marker(x:number,z:number){
    const base=light(new T.PlaneGeometry(55,36),`
      vec2 p=abs(st-.5);
      float d=max(p.x,p.y);
      float a=exp(-abs(d-.391)*128.);
      float b=exp(-abs(d-.391)*23.);
      float chase=pow(fract((st.x+st.y)*1.4-time*.36),8.);
      gl_FragColor=vec4(mix(azure,teal,.26+chase*.74),dark*fxPower*(.59*a+.12*b)*(1.+chase*2.9));
    `)
    base.rotation.x=-Math.PI/2
    base.position.set(x,.36,z)
    group.add(base)
    return base
  }

  const bases:T.Mesh[]=[]
  const arcs:T.Mesh[]=[]
  for(let i=0;i<sites.length;i++){
    const {x,z}=sites[i]
    bases.push(marker(x,z))
    const h=blocks[i].floors*storey+(i===1?11:7)
    const arc=new T.QuadraticBezierCurve3(new T.Vector3(-5,8,0),
      new T.Vector3(x*.45-7,h*1.37+6,z*.65),new T.Vector3(x,h,z))
    const curve=light(new T.TubeGeometry(arc,86,.119,5,false),`
      float u=st.x;
      float d=fract(u*.93-time*.36+${(i*.317).toFixed(3)});
      float courier=pow(d,11.);
      float dash=.56+.44*step(.35,fract(u*48.+time*.6));
      float alpha=.11*dash+1.8*courier;
      vec3 color=mix(azure,teal,smoothstep(.33,.95,d));
      gl_FragColor=vec4(color,alpha*network*fxPower*dark*smoothstep(47.,184.,distanceToCenter));
    `)
    paths.add(curve);arcs.push(curve)
  }

  // Pixel-size particles and light packets moving along the transmission arcs.
  const data=new Float32Array(1560*3)
  for(let i=0;i<data.length;i+=3){
    data[i]=116*Math.sin(i**2*.021+3.2)
    data[i+1]=(i*.724)%90
    data[i+2]=Math.cos(i*.39)*81
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.BufferAttribute(data,3))
  const dust=new T.Points(g,new T.ShaderMaterial({
    ...common,
    vertexShader:`
      uniform float time;
      varying float fade,seed;
      void main(){
        vec3 p=position;
        p.y=mod(p.y+time*.97,90.);
        p.x+=1.6*sin(time*.38+position.y);
        seed=fract(position.y);
        vec4 mv=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*mv;
        gl_PointSize=clamp((420.+900.*seed)/-mv.z,1.3,13.);
        fade=(.47+.43*cos(time*.98+position.x))*sin(p.y*.0349);
      }`,
    fragmentShader:`
      uniform float dark,fxPower;
      varying float fade,seed;
      void main(){
        float d=length(gl_PointCoord-.5);
        vec3 c=mix(vec3(.06,.78,1.36),vec3(1.5,.78,.36),step(.85,seed));
        gl_FragColor=vec4(c,fxPower*dark*fade*(exp(-12.*d)*1.43+.11*exp(-4.*d)));
      }`
  }))
  dust.frustumCulled=false
  group.add(dust)
  const wall=light(new T.CylinderGeometry(25,25,1,96,1,true),`
    float q=fract(1.-st.y+time*.32);
    float strip=exp(-q*26.)*exp(-abs(st.y-.5)*2.5);
    float grid=step(.95,fract(st.x*100.))*step(.95,fract(st.y*58.));
    float fall=pow(1.-st.y,3.);
    gl_FragColor=vec4(teal,(strip*.087+grid*.173+fall*.056)*fxPower);
  `)
  selection.add(wall)
  function isolate(id:string|null,exploded:boolean,height:number) {
    paths.visible=!id
    selection.visible=!!id
    for(let i=0;i<sites.length;i++){
      bases[i].visible=!exploded||id===sites[i].id
      if(id!==sites[i].id)continue
      selection.position.set(sites[i].x,0,sites[i].z)
      wall.scale.y=height
      wall.position.y=height*.5
    }
  }
  return {group,isolate}
}
