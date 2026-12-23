import * as T from 'three'
import { gap,storey } from './studio'

export const STACK=.455
export const timing={open:4.6,close:3.18,change:2.1}
export const cues=['锁定楼栋','逐层展开','抽出目标层','收起幕墙','展开室内'] as const
export const smooth=(a:number,b:number,x:number)=>T.MathUtils.smootherstep(x,a,b)

// One reversible timeline. The web app and the offline camera rig sample this same pose.
export function breakdown(progress:number, floor:number, count:number) {
  const spread=smooth(.125,STACK,progress)
  const pull=smooth(.46,.752,progress)
  const peel=smooth(.655,.822,progress)
  const reveal=smooth(.68,.888,progress)
  const veil=smooth(.764,.965,progress)
  const stage=progress<.135?0:progress<STACK?1:progress<.666?2:progress<.802?3:4
  // Upper storeys lift first. Floor zero is the fixed datum.
  function stagger(i:number) {
    const delay=(1-i/Math.max(1,count-1))*.37
    return smooth(delay,delay+.63,spread)
  }
  function y(n:number) {
    return (n-1)*(storey+gap*stagger(n-1))+(n>floor?pull*6.5:0)
  }
  const shift=36*pull
  const rise=pull*2.55
  const localY=y(floor)+rise
  const total=y(count)+storey+7
  return {progress,spread,pull,peel,reveal,veil,stage,shift,rise,total,y,localY,floor}
}
export type Breakdown=ReturnType<typeof breakdown>

export type Pose={center:T.Vector3,radius:number,phi:number,theta:number}

export function blendPose(p:Pose,q:Pose,k:number):Pose {
  const arc=q.theta-p.theta
  return {
    center:p.center.clone().lerp(q.center,k),
    radius:T.MathUtils.lerp(p.radius,q.radius,k),
    phi:T.MathUtils.lerp(p.phi,q.phi,k),
    theta:p.theta+k*Math.atan2(Math.sin(arc),Math.cos(arc))
  }
}
export function poseAt(
  b:Breakdown, start:Pose, end:Pose, base:T.Vector3,
  heightFit:number, widthFit:number
){
  const p=b.progress
  const target=new T.Vector3(base.x,base.y+b.total*.49,base.z)
  const first:Pose={center:target,radius:Math.max((b.total+13)*heightFit,66*widthFit),
    phi:1.217+smooth(.17,.45,p)*.068,theta:.68-.21*smooth(.1,.47,p)}
  const lock=blendPose(start,first,smooth(0,.238,p))
  const middle:Pose={
    center:new T.Vector3(base.x,base.y+b.localY+2,base.z+b.shift),
    radius:Math.max(52*widthFit,48*heightFit),phi:1.016,theta:.61
  }
  const focus=blendPose(lock,middle,smooth(.45,.79,p))
  return blendPose(focus,end,smooth(.705,1,p))
}
