// RGBA8 estimates for the resources this renderer owns; not device VRAM.
export const GPU_BUDGET=256*1024*1024
export const rgbaBytes=(surface,copies=1)=>surface?surface.width*surface.height*4*copies:0
export function estimateGpuBytes(drawing,source,map){
 // Conservatively allow for the preserved color buffer and its presentation copy.
 return rgbaBytes(drawing,2)+rgbaBytes(source)+rgbaBytes(map)
}
export function checkGpuBudget({drawing,source,map,limits,budget=GPU_BUDGET}){
 const check=(surface,maxW,maxH)=>{
  if(!surface)return
  const {width:w,height:h}=surface
  if(!Number.isSafeInteger(w)||!Number.isSafeInteger(h)||w<1||h<1||w>maxW||h>maxH){
   throw Error('Размер GPU-поверхности превышает возможности WebGL. Уменьшите разрешение.')
  }
 }
 check(drawing,Math.min(limits.viewport[0],limits.renderbuffer),Math.min(limits.viewport[1],limits.renderbuffer))
 check(source,limits.texture,limits.texture)
 check(map,limits.texture,limits.texture)
 const bytes=estimateGpuBytes(drawing,source,map)
 if(bytes>budget)throw Error('Превышен бюджет GPU-поверхностей. Уменьшите разрешение кадра.')
 return bytes
}
