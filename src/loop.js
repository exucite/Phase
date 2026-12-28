// Time-based looping is stateless: seeking, preview and export all evaluate
// the same cycle. The final blend approaches the first frame; it is not a
// claim of periodic particle/feedback simulation or audio continuity.
export function loopDuration(loop){
 if(!loop?.enabled||!Number.isFinite(loop.start)||!Number.isFinite(loop.end)||loop.start<0||loop.end<=loop.start)return 0
 return loop.end-loop.start
}
export function loopFrame(loop,time){
 const duration=loopDuration(loop)
 const unchanged={time,mapped:time,headTime:null,headFrame:null,weight:0,active:false}
 if(!duration||!Number.isFinite(time)||time<loop.start)return unchanged
 const delta=time-loop.start
 let offset=delta%duration
 // Avoid a rounding residue at an exact cycle boundary, without evaluating
 // the excluded endpoint when a frame is still before the boundary.
 if(offset<0)offset+=duration
 if(offset>=duration||loop.start+offset>=loop.end)offset=0
 const mapped=loop.start+offset
 const blend=Math.max(0,Math.min(duration/2,Number.isFinite(loop.blend)?loop.blend:0))
 let weight=0
 if(blend&&offset>duration-blend){
  const x=Math.min(1,(offset-(duration-blend))/blend)
  weight=x*x*(3-2*x)
 }
 return {time:mapped,mapped,headTime:loop.start,headFrame:loop.start,weight,active:true}
}

// Normalized mean/max absolute RGBA-channel difference. Accepts ImageData or
// byte buffers. Compare adjacent rendered frames at the actual export FPS.
export function seamDifference(last,first){
 const a=last?.data??last,b=first?.data??first
 if(!a?.length||a.length!==b?.length||a.length%4)throw RangeError('Seam images must have matching RGBA lengths')
 let sum=0,max=0
 for(let i=0;i<a.length;i++){const d=Math.abs(a[i]-b[i]);sum+=d;max=Math.max(max,d)}
 return {mean:sum/a.length/255,max:max/255,pixels:a.length/4}
}
