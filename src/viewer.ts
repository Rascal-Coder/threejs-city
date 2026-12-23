import * as T from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { energy } from './effects'
import { optics } from './optics'
import { makeSky, storey, gap, type Studio } from './studio'
import { surroundings } from './city'
import { STACK, timing, breakdown, blendPose, poseAt, cues, smooth, type Pose, type Breakdown } from './unfold'
import { createFloor, sections,type Unit } from './interior'
import { residence } from './architecture'
import { travel, type Travel } from './travel'
import { landscape } from './geometry'
import { sites, layers, grade, type Block, type Mode } from './estate'

export type View = 'home'|'top'|'tour'|'in'|'out'|'north'|'stop'
export type State = { blocks:Block[], mode:Mode, selected:string|null, floor:number, route:Travel, night:boolean, collapsed:boolean, flow?:boolean, context?:boolean, glow?:number, fx?:boolean, economy?:boolean, unit?:Unit|null, cutaway?:boolean, walls?:boolean }
type Props = {
  host:HTMLDivElement
  onSelect:(id:string|null)=>void
  onStop:()=>void
  onFloor:(n:number)=>void
  onUnit:(id:Unit|null)=>void
  onWarning:(message:string)=>void
}
type Surface = {mat:T.MeshLambertMaterial | T.MeshStandardMaterial | T.MeshBasicMaterial, base:T.Color}
type Building = {stack?:ReturnType<typeof residence>,node:T.Object3D, box:T.Box3, surfaces:Surface[]}

function disposeTree(root:T.Object3D) {
  const materials = new Set<T.Material>()
  const textures = new Set<T.Texture>()
  root.traverse(obj => {
    if (obj instanceof T.Mesh || obj instanceof T.Line || obj instanceof T.Points) {
      obj.geometry.dispose()
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
      mats.forEach(mat => materials.add(mat))
      if (obj instanceof T.InstancedMesh) obj.dispose()
    }
  })
  for(const mat of materials) {
    for (const item of Object.values(mat)) if(item instanceof T.Texture) textures.add(item)
    mat.dispose()
  }
  textures.forEach(tex=>tex.dispose())
}

export function createViewer({host,onSelect,onStop,onFloor,onUnit,onWarning}:Props, initial:State, studio:Studio, manual=false) {
  const canvas=document.createElement('canvas')
  const gl=canvas.getContext('webgl2',{antialias:false,alpha:false,powerPreference:'high-performance',preserveDrawingBuffer:manual})
  if (!gl) throw Error('无法启动 WebGL 2，请在支持硬件加速的浏览器中打开。')
  const renderer=new T.WebGLRenderer({canvas,context:gl,antialias:false})
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFSoftShadowMap
  renderer.shadowMap.autoUpdate=false
  renderer.shadowMap.needsUpdate=true
  host.prepend(canvas)
  const lens=optics(renderer)
  const floorplan=createFloor(studio)
  const scene=new T.Scene()
  scene.background=new T.Color('#e3edf3')
  const camera=new T.PerspectiveCamera(30,1,3,3000)
  const fog=new T.Fog(0xe3edf3,400,680)
  scene.fog=fog
  const controls=new OrbitControls(camera,canvas)
  controls.maxPolarAngle=Math.PI*.465
  controls.minPolarAngle=.002
  controls.minDistance=36
  controls.maxDistance=980
  controls.enablePan=false
  controls.rotateSpeed=.68
  controls.zoomSpeed=.83
  controls.autoRotateSpeed=.7

  const sun=new T.DirectionalLight(0xfff1d6,2.45)
  sun.position.set(-96,168,74)
  sun.castShadow=true
  sun.shadow.mapSize.set(2048,2048)
  Object.assign(sun.shadow.camera,{left:-150,right:150,bottom:-145,top:145,near:10,far:430})
  sun.shadow.normalBias=.13
  sun.shadow.bias=-.00022
  const terrain=landscape(studio)
  const district=surroundings(studio)
  const fx=energy(studio,initial.blocks)
  const art=studio.uniforms
  scene.add(terrain.group,district.city,fx.group,makeSky(studio))
  const motion=travel(camera,canvas)
  scene.add(sun,new T.HemisphereLight(0xecf6ff,0xe5ded6,2.02))

  const buildings=new Map<string,Building>()
  const markers=[...host.querySelectorAll<HTMLElement>('[data-marker]')]
  const compass=host.querySelector<HTMLElement>('[data-compass]')
  let state=initial, disposed=false, frame=0, hover:string|null=null, external:T.Object3D|null=null
  let explode=0
  function lighting(){
    art.dark.value=Number(state.night)
    art.fxPower.value=state.fx===false?0:1
    art.network.value=state.flow===false?0:1
    district.towers.visible=state.context!==false
    art.district.value=Number(district.towers.visible)
    renderer.shadowMap.enabled=!state.night
    renderer.shadowMap.needsUpdate=true
    fog.color.set(state.night?0x041127:0xe3edf3)
    scene.background=fog.color
  }
  lighting()
  function register(id:string,node:T.Object3D,clone=false){
    const surfaces:Surface[]=[]
    node.userData.estateId=id
    node.traverse(child=>{
      if(!(child instanceof T.Mesh))return
      child.receiveShadow=child.castShadow=true
      function capture(material:T.Material) {
        const mat=clone ? material.clone() : material
        if (mat instanceof T.MeshStandardMaterial || mat instanceof T.MeshLambertMaterial || mat instanceof T.MeshBasicMaterial)
          surfaces.push({mat,base:mat.color.clone()})
        return mat
      }
      child.material=Array.isArray(child.material)?child.material.map(capture):capture(child.material)
    })
    buildings.set(id,{node,box:new T.Box3().setFromObject(node),surfaces})
  }
  function buildTowers(){
    state.blocks.forEach((b,i)=>{
      const site=sites.find(p=>p.id===b.id)!
      art.footprint.value[i].set(site.x,b.floors*storey+.25,site.z)
      const stack=residence(studio,b.floors,i)
      const obj=stack.root
      obj.position.set(site.x,.25,site.z)
      scene.add(obj)
      register(b.id,obj)
      buildings.get(b.id)!.stack=stack
    })
    renderer.shadowMap.needsUpdate=true
  }
  function clearTowers(){
    buildings.forEach(({node})=>{scene.remove(node);disposeTree(node)})
    buildings.clear()
  }
  function highlight() {
    const {mode,selected,blocks}=state

    for(const b of blocks) {
      const entry=buildings.get(b.id)
      if(!entry)continue
      const active=b.id===selected
      const layer=mode==='overview' ? null : layers[mode].colors[grade(b,mode)]
      const tint=new T.Color(layer || '#25d8c5')
      entry.stack?.colorize(layer?tint:null,active ? .88:b.id===hover ? .45:0)
      for(const {mat,base} of entry.surfaces){
        mat.color.copy(base)
        if(layer || active || b.id===hover) mat.color.lerp(tint,layer ? .86:active ? .57:.25)
        if (!external && mat instanceof T.MeshLambertMaterial)
          mat.emissive.copy(tint).multiplyScalar(layer ? .14:active ? .07:0)
      }

    }
    request()
  }
  buildTowers()
  const glb=import.meta.env.VITE_ESTATE_GLB
  if(glb) {
    new GLTFLoader().loadAsync(glb).then(({scene:root})=>{
      if(disposed){disposeTree(root);return}
      const nodes=sites.map(site=>root.getObjectByName('B'+site.id))
      if(nodes.some(n=>!n || new T.Box3().setFromObject(n).isEmpty())){
        disposeTree(root)
        throw Error('楼栋节点缺失')
      }
      clearTowers()
      external=root
      scene.add(root)
      root.updateMatrixWorld(true)
      nodes.forEach((n,i)=>register(sites[i].id,n!,true))
      renderer.shadowMap.needsUpdate=true
      highlight()
      resize()
      if(!state.route){go('home');if(state.selected)flyTo(state.selected)}
    }).catch(()=>{if(!disposed)onWarning('GLB 加载失败，当前显示示例楼栋。请检查模型路径和节点名。')})
  }

  function sectionTarget(top=false,point=floorplan.scene.position):Pose{
    const section=sections.find(p=>p.id===state.unit)
    const compact=w<880
    const side=compact||state.collapsed?0:(w<1150?292:338)
    const control=compact||w<1110?0:202
    const availableWidth=Math.max(180,w-side-control)
    const availableHeight=Math.max(155,h-(compact?308:216))
    const zoomed=section&&section.id!=='core'
    const dims=zoomed?[18.8,12.5]:section?[14,22]:[40,24]
    const distance=1.866*Math.max(dims[0]*h/availableWidth,dims[1]*h/availableHeight)
    const target=zoomed?new T.Vector3(section.x*10.1,.62,section.z*4.12):new T.Vector3(0,.75,0)
    return {center:target.add(point),radius:distance,phi:top ? .002:zoomed ? .606:.548,theta:top?0:zoomed?section.x*section.z*.22:.21}
  }
  function sectionPose(immediate=false,top=false){
    stop()
    const p=sectionTarget(top)
    move(p.center,p.radius,p.phi,p.theta,immediate)
  }
  function configureControls(){
    controls.minDistance=state.cutaway||sequence?8:36
    controls.maxDistance=state.cutaway?Math.max(276,h*1.1):Math.max(900,homeDistance*1.6)
    camera.near=state.cutaway||sequence ? .56:3
    camera.updateProjectionMatrix()
  }
  const origin=new T.Vector3(0,19,0)
  const startAngle=.48, startPitch=1.053
  let w=0,h=0,homeDistance=400
  let tween: null | {
    from:T.Spherical, to:T.Spherical, start:number, center:T.Vector3, goal:T.Vector3
  }=null
  const offset=new T.Vector3()
  function request(){
    if(idleTimer){clearTimeout(idleTimer);idleTimer=0}
    if(!manual && !frame && !disposed)frame=requestAnimationFrame(render)
  }
  const orientation=()=>new T.Spherical().setFromVector3(offset.subVectors(camera.position,controls.target))
  function move(goal:T.Vector3,radius:number,phi:number,theta:number,instant=false) {
    const from=orientation()
    const angle=theta-from.theta
    const to=new T.Spherical(T.MathUtils.clamp(radius,controls.minDistance,controls.maxDistance),phi,from.theta+Math.atan2(Math.sin(angle),Math.cos(angle)))
    if(instant || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      tween=null
      camera.position.setFromSpherical(to).add(goal)
      controls.target.copy(goal)
      controls.update()
    } else tween={from,to,start:performance.now(),center:controls.target.clone(),goal}
    request()
  }
  function stop() {
    tween=null
    if(controls.autoRotate){controls.autoRotate=false;onStop()}
  }
  function flyTo(id:string){
    stop()
    const b=buildings.get(id)
    if(!b)return
    const size=b.box.getSize(new T.Vector3())
    const center=b.box.getCenter(new T.Vector3())
    if(state.floor){
      const floors=state.blocks.find(b=>b.id===id)!.floors
      const extra=(floors-1)*gap
      size.y+=extra
      center.y+=extra/2
    }
    const compact=w<880
    const ratio=(compact||state.collapsed?w:w-344)/h
    const distance=Math.max((size.y+32)*h/Math.max(100,h-(compact?180:55)),(Math.hypot(size.x,size.z)+16)/ratio)*2.08
    move(center,distance,state.floor?1.27:1.23,.44)
  }
  function go(view:View){
    if(animating&&view!=='home'&&view!=='stop')return
    if(view==='tour'){
      tween=null
      controls.autoRotate=true
      request()
      return
    }
    stop()
    const now=orientation()
    if(view==='home') move(origin,homeDistance,startPitch,startAngle)
    if(view==='north') move(controls.target.clone(),now.radius,now.phi,0)
    if(view==='top'&&state.cutaway){sectionPose(false,true);return}
    if(view==='top') move(state.floor?controls.target.clone():new T.Vector3(),Math.max(310,homeDistance*.94),.002,0)
    if(view==='in'||view==='out')move(controls.target.clone(),now.radius*(view==='in' ? .8:1.25),now.phi,now.theta)
  }
  function projectLayout(){
    const compact=w<880
    const left=compact||state.collapsed?0: (w<1150?282:320)
    const top=w<=660?90:h<=805?60:68, bottom=compact?163:74
    if(state.route){
      camera.zoom=1
      camera.setViewOffset(w,h,0,0,w,h)
      return
    }
    const p=sequence?.p??0
    const blend=smooth(.07,.49,p)
    const side=compact||state.collapsed?0: (w<1150?286:320)
    const right=compact||w<1110?0:195
    const legend=state.mode==='overview'?0:compact?39:65
    camera.zoom=1-legend/h*(1-blend)
    const x=state.collapsed?0:-(left-(compact?24:43))/2
    camera.setViewOffset(w,h,T.MathUtils.lerp(x,(right-side)/2,blend),
      T.MathUtils.lerp((bottom-top-legend)/2,compact?39:0,blend),w,h)
  }
  function resize(){
    const old=homeDistance
    const first=!w
    w=Math.max(1,host.clientWidth)
    h=Math.max(1,host.clientHeight)
    const compact=w<880
    const left=compact?0: (w<1150?282:320)
    const top=w<=660?90:h<=805?60:68, bottom=compact?163:74
    projectLayout()
    renderer.setPixelRatio(manual?1:Math.min(devicePixelRatio,1.65,Math.sqrt((state.economy?1360000:3680000)/(w*h))))
    renderer.setSize(w,h,false)
    lens.size(canvas.width,canvas.height,!!state.economy)
    const highest=Math.max(...Array.from(buildings.values(),b=>b.box.max.y))
    const extraHeight=Math.max(0,highest-88)
    origin.y=23+extraHeight*.5
    const worldHeight=Math.max((185+extraHeight)*h/Math.max(100,h-top-bottom),281*h/Math.max(100,w-left-(compact?38:74)))
    homeDistance=worldHeight/(2*Math.tan(Math.PI/12))
    if(animating){request();return}
    if(state.cutaway){
      configureControls();sectionPose(true);request();return
    }
    controls.maxDistance=Math.max(900,homeDistance*1.6)
    if(state.route){request();return}
    if(first || (!state.selected && Math.abs(orientation().radius-old)<1))
      move(origin,homeDistance,startPitch,startAngle,true)
    else if(state.selected) flyTo(state.selected)
    request()
  }

  const v=new T.Vector3()
  let last=0, idleTimer=0
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches
  // The extracted floor always moves in the same world space as the source shell.
  type Sequence = {id:string,floor:number,p:number,start:Pose,pose:Breakdown,
    correcting?:{from:Pose,at:number},switching:boolean}
  let sequence:Sequence|null=null
  let animating=false
  const here=():Pose=>{
    const p=orientation()
    return {center:controls.target.clone(),radius:p.radius,theta:p.theta,phi:p.phi}
  }
  function applyPose(p:Pose){
    controls.target.copy(p.center)
    camera.position.setFromSphericalCoords(p.radius,p.phi,p.theta).add(p.center)
    camera.lookAt(p.center)
  }
  function homePose():Pose{
    return {center:origin.clone(),radius:homeDistance,phi:startPitch,theta:startAngle}
  }
  function restoreTowers(){
    for(const b of buildings.values()){
      b.node.scale.y=1
      b.node.visible=true
      b.stack?.set(0,0)
    }
    sequence=null
    explode=0
    notify(false)
  }
  function notify(active:boolean,step=0,p=0,back=false){
    animating=active
    controls.enabled=!active&&!state.route
    if(active){
      host.dataset.sequence=back?'收拢归位':cues[step]
      host.style.setProperty('--progress',String(p))
    }else delete host.dataset.sequence
  }
  function begin(){
    if(!state.selected||!state.floor||state.route||!buildings.get(state.selected)?.stack)return
    stop()
    sequence={id:state.selected,floor:state.floor,p:0,start:here(),
      pose:breakdown(0,state.floor,1),switching:false}
    configureControls()
    notify(true)
  }
  function arrange(id:string,b:Breakdown){
    const main=buildings.get(id)!
    const retreat=smooth(.036,.254,b.progress)
    for(const [key,tower] of buildings){
      tower.node.visible=key===id||retreat<.996
      tower.node.scale.y=key===id?1:Math.max(.001,1-retreat)
    }
    main.stack!.arrange(b)
    const pos=main.node.position.clone()
    pos.y+=b.localY+.31
    pos.z+=b.shift
    floorplan.place(pos,b.reveal,b.veil)
    explode=b.spread
    return pos
  }
  function tickSequence(dt:number){
    if(!sequence)return
    const s=sequence
    const count=state.blocks.find(b=>b.id===s.id)!.floors
    const exit=!state.floor||s.id!==state.selected
    const change=s.floor!==state.floor&&!exit
    const target=exit?0:change||!state.cutaway?STACK:1
    if(s.p===target&&!change&&!exit){
      if(animating)notify(false)
      return
    }
    if(!animating){stop();s.correcting={from:here(),at:s.p}}
    const reverse=target<s.p
    const seconds=exit?timing.close:change||s.switching?timing.change:timing.open
    const step=reduced?1:dt/seconds
    s.p=reverse?Math.max(target,s.p-step):Math.min(target,s.p+step)
    if(change&&s.p===STACK){
      s.floor=state.floor
      s.switching=true
    }
    const b=breakdown(s.p,s.floor,count)
    s.pose=b
    const pos=arrange(s.id,b)
    const section=sectionTarget(false,pos)
    const heightFit=1.866*h/Math.max(130,h-(w<880?340:232))
    const widthFit=1.866*h/Math.max(130,w-(w<880?32:state.collapsed?181:488))
    const first=exit&&!state.selected?homePose():s.start
    let next=poseAt(b,first,section,buildings.get(s.id)!.node.position,heightFit,widthFit)
    if(s.correcting){
      const blend=smooth(0,.211,Math.abs(s.p-s.correcting.at))
      next=blendPose(s.correcting.from,next,blend)
      if(blend===1)s.correcting=undefined
    }
    applyPose(next)
    projectLayout()
    const finished=s.p===target&&!change
    notify(!finished,b.stage,b.progress,reverse)
    if(finished){
      s.switching=false
      renderer.shadowMap.needsUpdate=true
      if(target===0){
        restoreTowers()
        configureControls()
        if(state.floor&&state.selected)begin()
      }
    }
    request()
  }

  function drawWorld(t:number,cinematic:boolean,focus=controls.getDistance(),iris=2.4,fade=1){
    const distance=cinematic||state.route?Math.max(28,camera.position.length()):controls.getDistance()
    art.time.value=t
    art.distanceToCenter.value=distance
    art.inspection.value=explode
    const stage=sequence?.pose
    const inset=stage&&stage.reveal>0?{scene:floorplan.scene,veil:stage.veil}:undefined
    terrain.tick(t,!state.economy&&camera.position.length()<172&&camera.position.y>.56)
    fog.near=distance+48
    fog.far=distance+295
    lens.draw(scene,camera,state.night,t,cinematic,T.MathUtils.lerp(state.glow??1,.27,inset?.veil??0),inset,focus,iris,fade)
  }
  function render(now:number){
    frame=0
    const dt=Math.min(.16,Math.max(.001,(now-last)/1000))
    if(sequence)tickSequence(Math.min(dt,.08))
    if(tween) {
      const a=Math.min(1,Math.max(0,(now-tween.start)/640))
      const k=a*a*(3-2*a)
      const f=tween.from, t=tween.to
      controls.target.lerpVectors(tween.center,tween.goal,k)
      camera.position.setFromSphericalCoords(
        T.MathUtils.lerp(f.radius,t.radius,k),T.MathUtils.lerp(f.phi,t.phi,k),
        T.MathUtils.lerp(f.theta,t.theta,k)).add(controls.target)
      if(a===1)tween=null
    }
    if(state.route)motion.tick(dt,state.blocks.map(b=>b.floors))
    else if(!animating)controls.update(dt)
    last=now
    drawWorld(reduced?0:now/1000,!!state.route,state.route?27:controls.getDistance(),state.route?1.27:state.cutaway?1.12:2.45)
    if(state.route){
      if(state.route!=='paused'||state.night&&!reduced)request()
      return
    }
    if(animating){request();return}
    if(state.cutaway){
      const labels=host.querySelectorAll<HTMLElement>('[data-room]')
      for(const el of labels){
        v.set(Number(el.dataset.x),Number(el.dataset.y)||1.54,Number(el.dataset.z)).add(floorplan.scene.position).project(camera)
        const x=(v.x+1)*w/2,y=(1-v.y)*h/2
        el.style.visibility=(v.z<1&&y>72&&y<h-49&&x>25&&x<w-25)?'visible':'hidden'
        el.style.transform='translate3d('+x+'px,'+y+'px,0) translate(-50%,-50%)'
      }
      if(tween||controls.autoRotate)request()
      return
    }
    const placed:{x:number,y:number,r:number}[]=[]
    for(const el of markers) {
      const id=el.dataset.marker!
      const entry=buildings.get(id)
      if(!entry)continue
      entry.box.getCenter(v)
      v.y=entry.box.max.y+1+explode*gap*(state.blocks.find(b=>b.id===id)!.floors-1)
      v.project(camera)
      const x=(v.x+1)*w/2,y=(1-v.y)*h/2
      // During a close-up only annotate the selected tower. Cull offscreen and overlapping pins.
      const r=el.offsetWidth/2
      const crowded=placed.some(p=>Math.abs(p.x-x)<p.r+r+3 && Math.abs(p.y-y)<el.offsetHeight+4)
      const clipped=x<r||x>w-r||y< (w<=660?124:103)||y>h+12
      const hidden=v.z<-1||v.z>1||clipped||crowded||(state.selected&&id!==state.selected)
      el.style.visibility=hidden?'hidden':'visible'
      if(!hidden)placed.push({x,y,r})
      el.style.transform='translate3d('+x+'px,'+y+'px,0) translate(-50%,-100%)'
      el.style.zIndex=id===state.selected?'4':String(Math.round(2-v.z))
    }
    if(compass)compass.style.transform='rotate('+controls.getAzimuthalAngle()+'rad)'
    if(tween || controls.autoRotate)request()
    else if(state.night&&!reduced&&!frame)idleTimer=window.setTimeout(request,22)
  }
  const ray=new T.Raycaster()
  function pick(e:PointerEvent,click=false) {
    const rect=canvas.getBoundingClientRect()
    ray.setFromCamera(new T.Vector2((e.clientX-rect.left)/w*2-1,1-(e.clientY-rect.top)/h*2),camera)
    if(state.cutaway){
      const hit=floorplan.pick(ray)
      if(click)onUnit(hit===state.unit?null:hit)
      return hit
    }
    const nearby=[...buildings.values()].filter(b=>b.node.visible&&(explode>0||ray.ray.intersectsBox(b.box)))
    const hits=ray.intersectObjects(nearby.map(b=>b.node),true)
    let obj:T.Object3D|null=hits[0]?.object
    while(obj && !obj.userData.estateId) obj=obj.parent
    const id=(obj?.userData.estateId as string)??null
    if(id && click && state.floor && hits[0]){
      const n=buildings.get(id)?.stack?.locate(hits[0])
      if(n)onFloor(n)
    }
    return id
  }
  let down: [number,number,number]|null=null
  const pressed=new Set<number>()
  canvas.onpointerdown=e=>{
    if(state.route||animating)return
    pressed.add(e.pointerId)
    down=pressed.size===1 && e.button===0?[e.clientX,e.clientY,e.pointerId]:null
  }
  canvas.onpointermove=e=>{
    if(state.route||animating || e.buttons || e.pointerType!=='mouse'||tween||controls.autoRotate)return
    const id=pick(e)
    canvas.style.cursor=id?'pointer':''
    if(hover!==id){hover=id;if(state.cutaway)floorplan.set(state.unit??null,!state.walls,id as Unit|null);highlight()}
  }
  canvas.onpointerleave=()=>{hover=null;highlight()}
  canvas.onpointercancel=e=>{pressed.delete(e.pointerId);down=null}
  canvas.onpointerup=e=>{
    pressed.delete(e.pointerId)
    if(!state.route && !animating && down && down[2]===e.pointerId && Math.hypot(down[0]-e.clientX,down[1]-e.clientY)<5){
      const hit=pick(e,true)
      if(!state.cutaway)onSelect(hit)
    }
    down=null
  }
  const lost=(e:Event)=>{e.preventDefault();onWarning('三维上下文已断开，请刷新页面。')}
  canvas.addEventListener('webglcontextlost',lost)
  controls.addEventListener('start',stop)
  controls.addEventListener('change',request)
  const observer=new ResizeObserver(resize)
  observer.observe(host)
  resize()
  highlight()
  return {
    go,
    capture(frame:{t:number,eye:number[],target:number[],fov:number,night?:boolean,fx?:number,bloom?:number,network?:number,focus?:number,iris?:number}){
      if(!manual)throw Error('Manual capture is only for the offline exporter')
      camera.clearViewOffset()
      camera.zoom=1
      camera.fov=frame.fov
      camera.near=.22
      camera.position.fromArray(frame.eye)
      camera.lookAt(v.fromArray(frame.target))
      camera.updateProjectionMatrix()
      if(frame.night!==undefined&&frame.night!==state.night){
        state={...state,night:frame.night}
        lighting()
      }
      art.fxPower.value=frame.fx??1
      art.network.value=frame.network??1
      state.glow=frame.bloom??1
      drawWorld(frame.t,true,frame.focus??camera.position.distanceTo(v),frame.iris??4.15)
    },
    pad:motion.pad,
    update(next:State) {
      const prev=state
      state=next
      if(prev.night!==next.night||prev.context!==next.context||prev.fx!==next.fx||prev.flow!==next.flow)lighting()
      if(prev.economy!==next.economy)resize()

      if(prev.route!==next.route){
        if(sequence){restoreTowers();configureControls()}
        stop()
        controls.enabled=!next.route
        motion.set(next.route)
        if(!next.route)move(origin,homeDistance,startPitch,startAngle,true)
      }
      if(prev.mode!==next.mode||prev.route!==next.route||prev.collapsed!==next.collapsed)projectLayout()
      if(!external && next.blocks.some((b,i)=>b.floors!==prev.blocks[i]?.floors)){
        clearTowers()
        buildTowers()
        resize()
      }
      const height=(next.blocks.find(b=>b.id===next.selected)?.floors??1)*(storey+(next.floor?gap:0))+6
      fx.isolate(next.selected,!!next.floor,height)
      if(next.floor!==prev.floor||next.cutaway!==prev.cutaway)renderer.shadowMap.needsUpdate=true
      floorplan.set(next.unit??null,!next.walls)
      if(!next.route){
        if(next.floor&&!sequence)begin()
        else if(sequence){
          if(prev.cutaway!==next.cutaway||prev.floor!==next.floor||prev.selected!==next.selected){
            stop()
            configureControls()
          }else if(next.cutaway&&!animating&&(next.unit!==prev.unit||next.collapsed!==prev.collapsed))
            sectionPose()
        }else if(prev.selected!==next.selected){
          if(next.selected)flyTo(next.selected)
          else if(!prev.route)go('home')
        }
      }
      highlight()
    },
    destroy(){
      disposed=true
      clearTimeout(idleTimer)
      cancelAnimationFrame(frame)
      observer.disconnect()
      motion.destroy()
      controls.dispose()
      canvas.removeEventListener('webglcontextlost',lost)
      lens.dispose()
      terrain.dispose()
      disposeTree(floorplan.scene)
      disposeTree(scene)
      studio.dispose()
      sun.shadow.dispose()
      renderer.dispose()
      canvas.remove()
    }
  }
}
