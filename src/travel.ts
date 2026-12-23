import * as T from 'three'
import { sites } from './estate'

export type Travel='walk'|'cruise'|'paused'|null

// Continuous closed path: south gate -> garden -> eastern towers -> skyline -> south gate.
const path=new T.CatmullRomCurve3([
  [7,5,66],[29,9,49],[32,6,13],[11,5,3],[-21,8,-6],[-33,16,-37],
  [-51,63,-94],[65,90,-110],[130,62,-23],[106,45,85],[18,24,105]
].map(v=>new T.Vector3(...v)),true)
const keys=['KeyW','KeyS','KeyA','KeyD','KeyQ','KeyE','ArrowUp','ArrowDown','ArrowRight','ArrowLeft','ShiftLeft','ShiftRight']

export function travel(camera:T.PerspectiveCamera,canvas:HTMLCanvasElement) {
  let mode:Travel=null
  let yaw=0,pitch=0,progress=0,drag:number|null=null,px=0,py=0
  const pressed=new Set<string>()
  const up=new T.Vector3(0,1,0), forward=new T.Vector3(),right=new T.Vector3(),step=new T.Vector3()
  function key(e:KeyboardEvent) {
    if(mode!=='walk'||!keys.includes(e.code))return
    e.preventDefault()
    if(e.type==='keydown')pressed.add(e.code)
    else pressed.delete(e.code)
  }
  const clear=()=>{pressed.clear();drag=null}
  const down=(e:PointerEvent)=>{
    if(mode!=='walk')return
    canvas.setPointerCapture(e.pointerId)
    drag=e.pointerId;px=e.clientX;py=e.clientY
  }
  const move=(e:PointerEvent)=>{
    if(mode!=='walk'||drag!==e.pointerId)return
    yaw-=(e.clientX-px)*.004
    pitch=T.MathUtils.clamp(pitch-(e.clientY-py)*.004,-1.4,1.4)
    px=e.clientX;py=e.clientY
  }
  const release=()=>{drag=null}
  window.addEventListener('keydown',key)
  window.addEventListener('keyup',key)
  window.addEventListener('blur',clear)
  canvas.addEventListener('pointerdown',down)
  canvas.addEventListener('pointermove',move)
  canvas.addEventListener('pointerup',release)
  canvas.addEventListener('pointercancel',release)
  function set(next:Travel){
    clear()
    if(next==='walk'){
      camera.position.set(7,2.8,16)
      yaw=0;pitch=.22
    }
    if(next==='cruise' && mode!=='paused')progress=0
    mode=next
    camera.fov=mode?65:30
    camera.near=mode ? .12:3
    camera.updateProjectionMatrix()
  }
  function tick(dt:number,floors:number[]) {
    if(mode==='cruise'){
      progress=(progress+dt/75)%1
      camera.position.copy(path.getPointAt(progress))
      camera.lookAt(path.getPointAt((progress+.025)%1))
    }
    if(mode!=='walk')return
    camera.rotation.set(pitch,yaw,0,'YXZ')
    const held=(...codes:string[])=>Number(codes.some(k=>pressed.has(k)))
    forward.set(-Math.sin(yaw),0,-Math.cos(yaw))
    right.crossVectors(forward,up)
    step.copy(forward).multiplyScalar(held('KeyW','ArrowUp')-held('KeyS','ArrowDown'))
      .addScaledVector(right,held('KeyD','ArrowRight')-held('KeyA','ArrowLeft'))
      .addScaledVector(up,held('KeyE')-held('KeyQ'))
      .normalize().multiplyScalar(dt*(held('ShiftLeft','ShiftRight')?22:8))
    const pos=camera.position
    for(const axis of ['x','y','z'] as const){
      const prev=pos[axis]
      const limit=axis==='x'?113:axis==='z'?79:150
      pos[axis]=T.MathUtils.clamp(prev+step[axis],axis==='y'?1.9:-limit,limit)
      if(sites.some((site,i)=>Math.abs(pos.x-site.x)<19.2&&Math.abs(pos.z-site.z)<10.5&&pos.y<floors[i]*3.2+5))
        pos[axis]=prev
    }
  }
  return {
    set,tick,
    pad(code:string,down:boolean){if(down)pressed.add(code);else pressed.delete(code)},
    destroy(){
      window.removeEventListener('keydown',key)
      window.removeEventListener('keyup',key)
      window.removeEventListener('blur',clear)
      canvas.removeEventListener('pointerdown',down)
      canvas.removeEventListener('pointermove',move)
      canvas.removeEventListener('pointerup',release)
      canvas.removeEventListener('pointercancel',release)
    }
  }
}
