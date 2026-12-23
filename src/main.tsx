import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowDownWideNarrow, Layers3, Sun, Moon, Footprints, Route, Play, PanelLeft, ArrowUp, ArrowDown, ArrowLeft, ArrowRight, ArrowUpDown, Box, Building2, Check, ChevronDown,
  ChevronRight, CircleHelp, Eye, EyeOff, House, LayoutGrid, Maximize,
  Minus, Minimize, Move3D, Orbit, Pause, Plus, RotateCcw, X, Zap
} from 'lucide-react'
import { loadStudio, storey } from './studio'
import { anchors, sections, type Unit, unitNames } from './interior'
import { useSnapshot } from './useSnapshot'
import { grade, layers, metrics, format, type Block, type Mode } from './estate'
import { createViewer, type View } from './viewer'
import type { Travel } from './travel'
import './style.css'
import './hud.css'

type Viewer = ReturnType<typeof createViewer>
const tabs = [
  {id:'overview', icon:Box, text:'三维总览'},
  {id:'occupancy', icon:House, text:'入住分析'},
  {id:'power', icon:Zap, text:'能耗分析'},
] as const

function Clock() {
  const [now,setNow]=useState(new Date())
  useEffect(()=>{
    const timer=setInterval(()=>setNow(new Date()),1000)
    return ()=>clearInterval(timer)
  },[])
  return <time>{now.toTimeString().slice(0,8)}</time>
}

function Trend({data}:{data:number[]}) {
  const [pos,setPos]=useState<number|null>(null)
  const min=Math.min(...data), span=Math.max(1,Math.max(...data)-min)
  const pts=data.map((n,i)=>[i*40+5,43-(n-min)/span*35])
  const line=pts.map(([x,y],i)=>i?'C '+(x-19)+' '+pts[i-1][1]+' '+(x-21)+' '+y+' '+x+' '+y:'M '+x+' '+y).join(' ')
  return <div className="trend" onPointerLeave={()=>setPos(null)} onPointerMove={e=>{
    const r=e.currentTarget.getBoundingClientRect()
    setPos(Math.max(0,Math.min(6,Math.round((e.clientX-r.left)*6/r.width))))
  }}>
    <svg viewBox="0 0 250 55" preserveAspectRatio="none" aria-label="近七日用电趋势">
      <defs><linearGradient id="fill" x2="0" y2="1"><stop stopColor="#16b3a1" stopOpacity=".26"/><stop offset="1" stopColor="#16b3a1" stopOpacity=".01"/></linearGradient></defs>
      <path d="M 5 10 H245 M5 30 H245 M5 50 H245" stroke="#dce7e9" strokeDasharray="3 4"/>
      <path d={line+' L245 55 H5Z'} fill="url(#fill)" />
      <path d={line} fill="none" stroke="#0aa692" strokeWidth="2.3"/>
      {pts.map(([x,y],i)=><circle key={i} cx={x} cy={y} r={i===(pos??6)?3.8:2} fill="white" stroke="#0aa692" strokeWidth="1.8"/>)}
    </svg>
    {pos!==null && <output style={{left:(20+10*pos)+'%'}}>{pos===6?'今日':(6-pos)+' 天前'} · {format(data[pos])} kWh</output>}
  </div>
}

type PanelProps = { blocks:Block[], mode:Mode, selected:string|null, select:(id:string|null)=>void }
function Panel({blocks,mode,selected,select}:PanelProps) {
  const [sort,setSort]=useState(false)
  const [open,setOpen]=useState(false)
  const current=blocks.find(b=>b.id===selected)
  const m=metrics(current?[current]:blocks)
  const power=mode==='power'
  const peak=Math.max(1,...blocks.map(b=>b.kwh[6]))
  const rows=blocks.map(b=>({b,...metrics([b])}))
  if(sort)rows.sort((a,b)=>power?b.power-a.power:b.rate-a.rate)
  return <aside className={'panel '+(open?'open':'')}>
    <div className="summary">
      <div className="row heading">
        <span className="badge"><Building2 size={19}/></span>
        <h2>{current?current.id+' 号楼':'园区概况'}</h2>
        <small>{current?current.floors+' 层':blocks.length+' 栋住宅'}</small>
        {current&&<button className="clear" onClick={()=>select(null)} title="返回园区"><X size={17}/></button>}
        <button className="more" onClick={()=>setOpen(!open)}>{open?'收起':'详情'}<ChevronDown size={16}/></button>
      </div>
      <div className="stats">
        <div className="donut" style={{'--rate':m.rate+'%'} as CSSProperties}>
          <div><strong>{m.rate.toFixed(1)}<em>%</em></strong><small>入住率</small></div>
        </div>
        <div className="facts">
          <div><span>总户数</span><b>{m.units}</b></div>
          <div><span><i/>已入住</span><b>{m.occupied}</b></div>
          <div><span><i/>空置</span><b>{m.vacant}</b></div>
        </div>
      </div>
      <div className="electric">
        <div className="row"><Zap size={16}/><h3>今日用电</h3><small>近 7 日趋势</small></div>
        <strong>{format(m.power)}</strong> <em>kWh</em>
        <Trend data={m.trend}/>
      </div>
    </div>
    <div className="list">
      <div className="row list-head"><h3>楼栋明细</h3><button onClick={()=>setSort(!sort)} title={sort?'按楼号排序':'按指标降序'}>{power?'用电量 (kWh)':'入住率'}{sort?<ArrowDownWideNarrow size={14}/>:<ArrowUpDown size={14}/>}</button></div>
      <div className="rows">
        {rows.map(({b,rate,power:use})=><button key={b.id} className={'building '+(selected===b.id?'active':'')}
          aria-pressed={selected===b.id}
          onClick={()=>{select(b.id);setOpen(false)}}>
          <span>{b.id} 号楼</span><span className="bar"><i style={{
            width:(power?use/peak*100:rate)+'%',
            background:mode==='overview'?undefined:layers[mode].colors[grade(b,mode)]
          }}/></span>
          <b>{power?format(use):rate.toFixed(1)+'%'}</b>{b.id===selected?<Check size={14}/>:<ChevronRight size={14}/>}
        </button>)}
      </div>
    </div>
  </aside>
}

function WalkPad({viewer}:{viewer:Viewer|null}) {
  return <div className="walk-pad">
    {([['KeyQ',ArrowDown,'下降'],['KeyW',ArrowUp,'向前'],['KeyE',ArrowUp,'上升'],['KeyA',ArrowLeft,'向左'],['KeyS',ArrowDown,'后退'],['KeyD',ArrowRight,'向右']] as const).map(([code,Icon,title])=>
      <button key={code} title={title} onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);viewer?.pad(code,true)}}
       onLostPointerCapture={()=>viewer?.pad(code,false)}>{code==='KeyQ'||code==='KeyE'?title:<Icon size={18}/>}</button>)}
  </div>
}
function InteriorLabels({unit,onUnit}:{unit:Unit|null,onUnit:(unit:Unit|null)=>void}){
  const area=sections.find(s=>s.id===unit)
  if(!area)return <>{sections.map(({id,x,z})=>
    <button className="home-pin" key={id} data-room data-x={x*10} data-z={z*8.8} data-y={id==='core'?2.2:1}
      onClick={()=>onUnit(id)}>{unitNames[id]}<ChevronRight size={13}/></button>)}</>
  const tags=unit==='core'?[{x:-1.42,z:-4.5,label:'电梯 01'},{x:1.42,z:-4.5,label:'电梯 02'},{x:0,z:.1,label:'电梯厅'},{x:0,z:4.7,label:'疏散楼梯'}]
    :anchors.map(a=>({...a,x:a.x*area.x,z:a.z*area.z}))
  return <>{tags.map(tag=><span key={tag.label} className="home-pin room" data-room data-x={tag.x} data-z={tag.z}>{tag.label}</span>)}</>
}

function App(){
  const {blocks,status}=useSnapshot()
  const [mode,setMode]=useState<Mode>('overview')
  const [selected,setSelected]=useState<string|null>(null)
  const [night,setNight]=useState(true)
  const [collapsed,collapse]=useState(false)
  const [route,setRoute]=useState<Travel>(null)
  const [unit,setUnit]=useState<Unit|null>(null)
  const [plan,setPlan]=useState(true)
  const [walls,setWalls]=useState(false)
  const [level,setLevel]=useState(0)
  const current=blocks.find(b=>b.id===selected)
  const floor=Math.min(level,current?.floors??0)
  const cutaway=!!floor&&plan
  const select=(id:string|null)=>{
    if(!id)setUnit(null)
    setSelected(id)
    setLevel(n=>id&&n?n:0)
  }
  function toggleStack(){
    if(floor){setLevel(0);return}
    const target=current??blocks[1]
    setPlan(true);setUnit(null)
    setSelected(target.id)
    setLevel(Math.ceil(target.floors/2))
    setHelp(false)
  }
  function start(next:Travel){
    setHelp(false)
    setTour(false)
    select(null)
    setRoute(next)
  }
  const [tour,setTour]=useState(false)
  const [labels,showLabels]=useState(true)
  const [help,setHelp]=useState(false)
  const [full,setFull]=useState(false)
  const [warning,setWarning]=useState('')
  const [loaded,setLoaded]=useState(false)
  const [fatal,setFatal]=useState(false)
  const host=useRef<HTMLDivElement>(null)
  const viewer=useRef<Viewer|null>(null)
  const ready=blocks.length>0

  useEffect(()=>{
    const sync=()=>setFull(!!document.fullscreenElement)
    const key=(e:KeyboardEvent)=>{
      if(e.key==='Escape'){start(null);viewer.current?.go('stop')}
    }
    document.addEventListener('fullscreenchange',sync)
    window.addEventListener('keydown',key)
    return ()=>{document.removeEventListener('fullscreenchange',sync);window.removeEventListener('keydown',key)}
  },[])
  // Keep GPU resources and the user's viewpoint alive across snapshot updates.
  useEffect(()=>{
    if(!host.current||!ready)return
    let disposed=false
    const hostEl=host.current
    loadStudio().then(studio=>{
      if(disposed){studio.dispose();return}
      viewer.current=createViewer({host:hostEl,onSelect:select,onFloor:setLevel,onUnit:setUnit,onStop:()=>setTour(false),onWarning:setWarning},
        {blocks,mode,selected,floor,route,night,collapsed,unit,cutaway,walls},studio)
      setLoaded(true)
    }).catch(e=>{
      console.error(e)
      setFatal(true)
      setWarning(e instanceof Error?e.message:'三维场景创建失败')
    })
    return ()=>{disposed=true;viewer.current?.destroy(); viewer.current=null}
  },[ready])
  useEffect(()=>{viewer.current?.update({blocks,mode,selected,floor,route,night,collapsed,unit,cutaway,walls})},[blocks,mode,selected,floor,route,night,collapsed,unit,cutaway,walls,loaded])

  function action(kind:View){
    if(kind==='home')select(null)
    setTour(kind==='tour')
    viewer.current?.go(kind)
  }
  async function fullscreen(){
    try{
      if(document.fullscreenElement)await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    } catch {setWarning('此窗口不支持全屏，请尝试浏览器全屏模式。')}
  }
  return <main className={[(night?'night':''),(collapsed?'collapsed':''),(route?'travel':''),floor?'exploded':'',cutaway?'cutaway':''].join(' ')}>
    <div ref={host} className="scene" aria-label="园区三维场景">
      <div className="vignette"/><div className="scan-lines"/>
      <div className="compass" data-compass><span>N</span><i/></div>
      <div className="markers" hidden={!labels||fatal||!!route||cutaway}>
        {blocks.map(b=>{
          const m=metrics([b])
          return <button data-marker={b.id} key={b.id} onClick={()=>select(b.id)}
            style={{'--dot':mode==='overview'?'#56f2ce':layers[mode].colors[grade(b,mode)]} as CSSProperties}
            className={'marker '+(selected===b.id?'picked':'')}>
            <i/>{b.id} 号楼{mode!=='overview'&&<b>{mode==='occupancy'?m.rate.toFixed(1)+'%':format(m.power)+' kWh'}</b>}
          </button>
        })}
      </div>
      {cutaway&&labels&&<InteriorLabels unit={unit} onUnit={setUnit}/>}
    </div>
    <header>
      <div className="brand">
        <svg width="35" height="36" viewBox="0 0 36 37" aria-hidden="true">
          <path fill="#008d81" d="M2 29V10L15 3V34Z"/>
          <path fill="#18bfaa" d="M18 2L33 10V19L18 11Z"/>
          <path fill="#123e4c" d="M18 14L33 22V29L18 35Z"/>
        </svg>
        <h1>云栖里</h1><span>数字孪生平台</span>
      </div>
      <nav>{tabs.map(({id,icon:Icon,text})=>
        <button key={id} className={mode===id?'active':''} onClick={()=>{setMode(id);if(route)start(null)}} aria-pressed={mode===id}>
          <Icon size={17}/>{text}
        </button>)}</nav>
      <div className="system">
        <span className={status==='同步失败'?'error':''}>{status}</span>
        <Clock/>
        <button title={full?'退出全屏':'全屏'} onClick={fullscreen}>{full?<Minimize size={18}/>:<Maximize size={18}/>}</button>
      </div>
    </header>
    {ready ? <>
      {!route && <>
      <button className="collapse" title={collapsed?'展开面板':'收起面板'} onClick={()=>collapse(!collapsed)}><PanelLeft size={18}/></button>
      {!collapsed&&<Panel {...{blocks,mode,selected,select}}/>}
      {mode!=='overview'&&!cutaway&&<div className="legend">
        <b>{mode==='power'?'今日用电 (kWh)':'入住率'}</b>
        {layers[mode].labels.map((text,i)=><span key={text}><i style={{background:layers[mode].colors[i]}}/>{text}</span>)}
      </div>}
      <div className="tools">
        <button title="指向正北" aria-label="指向正北" className="north" onClick={()=>action('north')}/>
        <div>
          <button onClick={()=>action('in')} title="放大"><Plus/></button>
          <button onClick={()=>action('out')} title="缩小"><Minus/></button>
        </div>
        <div>
          <button onClick={()=>setNight(!night)} title={night?'日间模式':'流光夜景'}>{night?<Sun/>:<Moon/>}</button>
          <button onClick={()=>showLabels(!labels)} title={labels?'隐藏标注':'显示标注'}>{labels?<Eye/>:<EyeOff/>}</button>
          <button onClick={()=>setHelp(!help)} title="操作说明"><CircleHelp/></button>
        </div>
      </div>
      {help&&<section className="help">
        <div className="row"><Move3D size={17}/><h3>三维操作</h3><button onClick={()=>setHelp(false)} title="关闭"><X size={16}/></button></div>
        <p>拖动旋转，滚轮或双指缩放</p><p>点选楼栋或列表，聚焦查看详情</p><p>点击空地或按 Esc 返回全区</p>
      </section>}
      {!!floor&&current&&<section className="levels">
        <div className="row"><Layers3 size={16}/><h3>{selected} 号楼 · 分层</h3><button title="收拢" onClick={()=>setLevel(0)}><X size={16}/></button></div>
        <div className="dial">
          <button title="下一层" disabled={floor===1} onClick={()=>setLevel(floor-1)}><Minus size={15}/></button>
          <strong>{String(floor).padStart(2,'0')}F</strong>
          <button title="上一层" disabled={floor===current.floors} onClick={()=>setLevel(floor+1)}><Plus size={15}/></button>
        </div>
        <input aria-label="选取楼层" type="range" min={1} max={current.floors} value={floor} onChange={e=>setLevel(Number(e.target.value))}/>
        <small>层高 {storey} m　共 {current.floors} 层</small>
        <div className="switcher"><button className={!plan?'is-on':''} onClick={()=>setPlan(false)}>整栋分层</button><button className={plan?'is-on':''} onClick={()=>setPlan(true)}>内部构造</button></div>
        {cutaway&&<div className="inside-menu">
          <h3>{unit?unitNames[unit]:'标准层'}<small>示例户型</small></h3>
          <div className="suite-list">
            {sections.slice(0,4).map(s=><button key={s.id} className={s.id===unit?'is-on':''} onClick={()=>setUnit(s.id)}>{unitNames[s.id]}</button>)}
          </div>
          <button onClick={()=>setUnit(unit==='core'?null:'core')}>{unit==='core'?'返回整层':'电梯与楼梯'}</button>
          {!!unit&&unit!=='core'&&<button onClick={()=>setUnit(null)}>返回整层</button>}
          <button onClick={()=>setWalls(!walls)}>{walls?'降低墙体':'完整墙体'}</button>
          <button onClick={()=>showLabels(!labels)}>{labels?'关闭标注':'显示标注'}</button>
        </div>}
      </section>}
      <footer>
        <button onClick={()=>action('home')} title="还原初始相机"><RotateCcw/>复位</button>
        <button onClick={()=>action('top')}><LayoutGrid/>俯视</button>
        <button onClick={()=>action(tour?'stop':'tour')} className={tour?'playing':''}>{tour?<Pause/>:<Orbit/>}{tour?'暂停':'环视'}</button>
        {!import.meta.env.VITE_ESTATE_GLB&&<button className={floor?'playing':''} onClick={toggleStack}><Layers3/>{floor?'收拢楼层':'楼层展开'}</button>}
        <button onClick={()=>start('walk')}><Footprints/>自由漫游</button>
        <button onClick={()=>start('cruise')}><Route/>自动巡航</button>
      </footer>
      </>}
      {route&&<>
        <div className="route-tip">{route==='walk'?'WASD 移动 · 拖动转向 · Q / E 升降 · Shift 加速':route==='paused'?'巡航已暂停':'自动巡航 · 中庭 / 水景 / 天际线'}</div>
        {route==='walk'&&<WalkPad viewer={viewer.current}/>}
        <footer>
          {route!=='walk'&&<button className="playing" onClick={()=>start(route==='paused'?'cruise':'paused')}>{route==='paused'?<Play/>:<Pause/>}{route==='paused'?'继续':'暂停'}</button>}
          <button onClick={()=>start(route==='walk'?'cruise':'walk')}>{route==='walk'?<Route/>:<Footprints/>}{route==='walk'?'自动巡航':'自由漫游'}</button>
          <button onClick={()=>start(null)}><X/>退出{route==='walk'?'漫游':'巡航'}</button>
        </footer>
      </>}
    </>:<div className="notice">{status==='同步失败'?'获取楼栋数据失败，请检查接口。30 秒后重试。':'正在加载园区…'}</div>}
    {!loaded&&!fatal&&ready&&<div className="notice">正在载入三维场景…</div>}
    {warning&&<div role="alert" className="notice">{warning}{!fatal&&<button title="关闭提示" onClick={()=>setWarning('')}><X size={16}/></button>}</div>}
  </main>
}
createRoot(document.getElementById('root')!).render(<App/>)
