import * as T from 'three'
import { cladding } from './architecture'
import { atmosphere, type Studio } from './studio'

// Parallel lane paths are shared by vehicles and their time-aligned exposure trails.
export function traffic(studio:Studio){
  const group=new T.Group()
  const m=new T.Matrix4(),pos=new T.Vector3(),dir=new T.Vector3()
  const cars=new T.InstancedMesh(studio.part('Sedan'),cladding(studio),24)
  cars.frustumCulled=false
  group.add(cars)
  function lane(index:number){
    const delta=index*4.25
    const path=new T.Path()
    const r=10+delta
    path.moveTo(-100,66+r)
    path.lineTo(100,66+r)
    path.absarc(100,66,r,Math.PI/2,0,true)
    path.lineTo(100+r,-66)
    path.absarc(100,-66,r,0,-Math.PI/2,true)
    path.lineTo(-100,-66-r)
    path.absarc(-100,-66,r,-Math.PI/2,-Math.PI,true)
    path.lineTo(-100-r,66)
    path.absarc(-100,66,r,Math.PI,Math.PI/2,true)
    const curve=new T.CatmullRomCurve3(path.getSpacedPoints(192).slice(0,-1).map(v=>new T.Vector3(v.x,-.34,v.y)),true)
    curve.arcLengthDivisions=1100
    const speed=(index===0 ? .018:-.014)
    const geometry=new T.BufferGeometry(),points:number[]=[],uv:number[]=[],indices:number[]=[]
    for(let j=0;j<=512;j++){
      const u=j/512
      curve.getPointAt(u,pos);curve.getTangentAt(u,dir)
      for(const side of [-1,1]){
        points.push(pos.x+dir.z*side*2.16,-.238,pos.z-dir.x*side*2.16)
        uv.push(u,side)
      }
      const k=j*2
      if(j>0)indices.push(k-2,k-1,k,k,k-1,k+1)
    }
    geometry.setAttribute('position',new T.Float32BufferAttribute(points,3))
    geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
    geometry.setIndex(indices)
    group.add(new T.Mesh(geometry,new T.ShaderMaterial({
      uniforms:{...studio.uniforms,speed:{value:speed}},
      transparent:true,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide,
      vertexShader:`varying vec2 st;void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:atmosphere+`
        uniform float speed;varying vec2 st;
        void main(){
          float phase=(st.x-time*speed)*12.*sign(speed);
          float behind=fract(-phase-.036);
          float ahead=fract(phase-.035);
          float line=abs(abs(st.y)-.28);
          float tail=exp(-behind*12.);
          float lane=exp(-line*19.);
          float longShot=smoothstep(42.,168.,distanceToCenter);
          vec3 rear=mix(vec3(1.88,.06,.011),vec3(1.98,.43,.083),step(0.,speed));
          vec3 glint=mix(vec3(.16,1.08,2.28),vec3(.47,.9,1.84),step(0.,speed));
          vec3 c=rear*(tail*(lane*3.6+.12*exp(-line*4.)))+glint*exp(-ahead*19.)*(.65*exp(-line*3.)+lane);
          c+=(lane+.08*exp(-line*4.))*mix(rear,glint,step(.0,speed))*.195;
          gl_FragColor=vec4(c,dark*mix(.24,1.19,longShot));
        }`
    })))
    return (t:number)=>{
      for(let i=0;i<12;i++){
        const u=T.MathUtils.euclideanModulo(i/12+t*speed,1)
        curve.getPointAt(u,pos);curve.getTangentAt(u,dir).multiplyScalar(Math.sign(speed))
        m.makeRotationY(-Math.atan2(dir.z,dir.x)).setPosition(pos)
        cars.setMatrixAt(index*12+i,m)
      }
    }
  }
  const a=lane(0),b=lane(1)
  return {group,tick(time:number){a(time);b(time);cars.instanceMatrix.needsUpdate=true}}
}
