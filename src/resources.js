import {registry} from './registry.js'
import {GPU_BUDGET,estimateGpuBytes,checkGpuBudget} from './gpu-budget.js'
import {prepareThree,releaseThree,trimThree,disposeThree,threeStats} from './three-renderer.js'
export const cache=new Map()
let gl,program,compiled,buffer
let texture,mapTexture,limits
let peakBytes=0
let generation=0
const programs=new Map()

function forgetGpuResources(){
 programs.clear()
 texture=mapTexture=program=compiled=buffer=limits=null
}
function contextLost(event){
 event.preventDefault()
 forgetGpuResources()
}
function contextRestored(){
 limits=null
 window.dispatchEvent(new Event('faza-restore'))
}
function readLimits(){
 return limits??={texture:gl.getParameter(gl.MAX_TEXTURE_SIZE),renderbuffer:gl.getParameter(gl.MAX_RENDERBUFFER_SIZE),viewport:Array.from(gl.getParameter(gl.MAX_VIEWPORT_DIMS))}
}
function surface(width,height){return {width,height}}
export function resourceStats(){
 const active=!!gl&&!gl.isContextLost()
 const drawing=active?surface(gl.drawingBufferWidth,gl.drawingBufferHeight):null
 return {estimatedBytes:estimateGpuBytes(drawing,texture,mapTexture),peakBytes,budgetBytes:GPU_BUDGET,
  textures:Number(!!texture)+Number(!!mapTexture),programs:programs.size,buffers:Number(!!buffer),
  drawing,limits:active?structuredClone(readLimits()):null,three:threeStats()}
}
function plan(drawing,source,map){
 return checkGpuBudget({drawing,source,map,limits:readLimits()})
}
function recordPeak(){
 peakBytes=Math.max(peakBytes,estimateGpuBytes(surface(gl.drawingBufferWidth,gl.drawingBufferHeight),texture,mapTexture))
}
function resizeDrawingBuffer(w,h){
 // Shrink first to avoid transient allocation of a larger cross-product.
 if(gl.canvas.width>w)gl.canvas.width=w
 if(gl.canvas.height>h)gl.canvas.height=h
 if(gl.canvas.width!==w)gl.canvas.width=w
 if(gl.canvas.height!==h)gl.canvas.height=h
 if(gl.drawingBufferWidth!==w||gl.drawingBufferHeight!==h)throw Error('WebGL не смог выделить буфер кадра. Уменьшите разрешение.')
}
function deleteTexture(slot,unit){
 if(!slot)return
 gl.activeTexture(unit)
 gl.bindTexture(gl.TEXTURE_2D,null)
 gl.deleteTexture(slot.handle)
 gl.activeTexture(gl.TEXTURE0)
}
function shrinkDrawingBuffer(){
 if(gl.canvas.width!==1)gl.canvas.width=1
 if(gl.canvas.height!==1)gl.canvas.height=1
}
export function trimTextures(){
 trimThree()
 if(!gl||gl.isContextLost())return
 deleteTexture(texture,gl.TEXTURE0)
 deleteTexture(mapTexture,gl.TEXTURE1)
 texture=mapTexture=null
 shrinkDrawingBuffer()
}
export function release(project){
 releaseThree(project)
 const images=new Set()
 const needed=new Set()
 let needsTexture=false,needsMap=false
 for(const layer of project.layers){
  if(layer.kind==='image')images.add(layer.src)
  const code=layer.kind==='shader'?layer.code:registry.get(layer.kind)?.code
  if(code)needed.add(code)
  for(const fx of layer.fx??[]){
   const effectCode=registry.get(fx.name)?.code
   if(!effectCode)continue
   needed.add(effectCode)
   needsTexture=true
   if(fx.mapFrom)needsMap=true
  }
 }
 for(const src of cache.keys())if(!images.has(src))cache.delete(src)
 if(!gl||gl.isContextLost())return
 for(const [code,item] of programs){
  if(needed.has(code))continue
  if(item===program){gl.useProgram(null);program=compiled=null}
  gl.deleteProgram(item)
  programs.delete(code)
 }
 if(!needsTexture){deleteTexture(texture,gl.TEXTURE0);texture=null}
 if(!needsMap){deleteTexture(mapTexture,gl.TEXTURE1);mapTexture=null}
 if(!programs.size){
  if(buffer){
   gl.disableVertexAttribArray(0)
   gl.bindBuffer(gl.ARRAY_BUFFER,null)
   gl.deleteBuffer(buffer)
   buffer=null
  }
  shrinkDrawingBuffer()
 }
}
export function disposeResources(){
 generation++
 release({layers:[]})
 disposeThree()
 if(gl){
  gl.canvas.removeEventListener('webglcontextlost',contextLost)
  gl.canvas.removeEventListener('webglcontextrestored',contextRestored)
  gl=null
 }
 forgetGpuResources()
 peakBytes=0
}
export async function prepare(project){
 const current=generation
 for(const l of project.layers){
  if(l.kind==='image'&&!cache.has(l.src)){
   const img=new Image()
   img.src=l.src
   await img.decode()
   if(current!==generation)return
   cache.set(l.src,img)
  }
  if(l.kind==='shader')compile(l.code)
 }
 if(current===generation)await prepareThree(project)
}
export function compile(code){
 if(!gl){gl=document.createElement('canvas').getContext('webgl',{preserveDrawingBuffer:true,premultipliedAlpha:false,depth:false,stencil:false,antialias:false})
 if(gl){
   gl.canvas.addEventListener('webglcontextlost',contextLost)
   gl.canvas.addEventListener('webglcontextrestored',contextRestored)
  }
 }
 if(!gl||gl.isContextLost())throw Error('WebGL недоступен в этом браузере')
 if(compiled===code && program)return
 if(programs.has(code)){
  compiled=code
  program=programs.get(code)
  gl.useProgram(program)
  return
 }
 const next=gl.createProgram()
 for(const [type,src] of [[gl.VERTEX_SHADER,'attribute vec2 p; void main(){gl_Position=vec4(p,0.,1.);}'],[gl.FRAGMENT_SHADER,code]]){
  const shader=gl.createShader(type)
  gl.shaderSource(shader,src)
  gl.compileShader(shader)
  if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)){const msg=gl.getShaderInfoLog(shader);gl.deleteShader(shader);gl.deleteProgram(next);throw Error(msg)}
  gl.attachShader(next,shader)
  gl.deleteShader(shader)
 }
 gl.bindAttribLocation(next,0,'p')
 gl.linkProgram(next)
 if(!gl.getProgramParameter(next,gl.LINK_STATUS)){const msg=gl.getProgramInfoLog(next);gl.deleteProgram(next);throw Error(msg)}
 programs.set(code,next)
 if(!buffer){
  buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer)
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0)
 }
 program=next
 compiled=code
 gl.useProgram(program)
}
export function shaderLayer(c,l,t,e){
 compile(l.code)
 const size=Math.max(c.canvas.width,c.canvas.height)
 const drawing=surface(size,size)
 try{plan(drawing,texture,mapTexture)}catch{
  // Generator passes sample no textures. Evict cached slots only if the
  // generator itself fits; otherwise leave the current frame intact.
  plan(drawing,null,null)
  trimTextures()
 }
 resizeDrawingBuffer(size,size)
 recordPeak()
 gl.viewport(0,0,size,size)
 const uniform=name=>gl.getUniformLocation(program,name)
 gl.uniform2f(uniform('size'),size,size)
 gl.uniform1f(uniform('time'),t)
 gl.uniform1f(uniform('energy'),e)
 gl.uniform3fv(uniform('tint'),l.color.slice(1).match(/../g).map(v=>parseInt(v,16)/255))
 gl.drawArrays(gl.TRIANGLES,0,3)
 c.drawImage(gl.canvas,-500,-500,1000,1000)
}
function uploadTexture(slot,unit,image){
 const target=gl.TEXTURE_2D
 gl.activeTexture(unit)
 if(!slot){
  slot={handle:gl.createTexture(),width:-1,height:-1}
  gl.bindTexture(target,slot.handle)
  gl.texParameteri(target,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE)
  gl.texParameteri(target,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE)
  gl.texParameteri(target,gl.TEXTURE_MIN_FILTER,gl.LINEAR)
 }else gl.bindTexture(target,slot.handle)
 const {width,height}=image
 try{
  if(slot.width===width&&slot.height===height){
   gl.texSubImage2D(target,0,0,0,gl.RGBA,gl.UNSIGNED_BYTE,image)
  }else{
   gl.texImage2D(target,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image)
   const error=gl.getError()
   if(error!==gl.NO_ERROR)throw Error(`WebGL не смог выделить текстуру (${error}). Уменьшите разрешение.`)
   slot.width=width
   slot.height=height
  }
 }catch(error){
  if(slot.width===-1)gl.deleteTexture(slot.handle)
  throw error
 }
 return slot
}
export function shaderEffect(c,src,code,t,v,map){
 const {width:w,height:h}=src
 compile(code)
 const drawing=surface(w,h)
 try{plan(drawing,src,map||mapTexture)}catch(error){
  if(map||!mapTexture)throw error
  // A disconnected map is only a cache; it must not prevent a valid pass.
  plan(drawing,src,null)
  deleteTexture(mapTexture,gl.TEXTURE1)
  mapTexture=null
 }
 resizeDrawingBuffer(w,h)
 gl.viewport(0,0,w,h)
 gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true)
 gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true)
 gl.uniform1i(gl.getUniformLocation(program,'image'),0)
 gl.uniform1i(gl.getUniformLocation(program,'useMap'),map?1:0)
 gl.uniform1i(gl.getUniformLocation(program,'displacement'),map?1:0)
 if(map){
  try{mapTexture=uploadTexture(mapTexture,gl.TEXTURE1,map)}
  finally{gl.activeTexture(gl.TEXTURE0)}
 }
 texture=uploadTexture(texture,gl.TEXTURE0,src)
 recordPeak()
 gl.uniform2f(gl.getUniformLocation(program,'size'),w,h)
 gl.uniform1f(gl.getUniformLocation(program,'time'),t)
 gl.uniform1f(gl.getUniformLocation(program,'energy'),v)
 gl.drawArrays(gl.TRIANGLES,0,3)
 c.drawImage(gl.canvas,0,0)
}
