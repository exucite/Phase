import {registry} from './registry.js'
export const cache=new Map()
let texture,mapTexture,buffer
const programs=new Map()
export function release(p){
 const used=new Set(p.layers.map(l=>l.src))
 for(const src of cache.keys())if(!used.has(src))cache.delete(src)
 if(!gl)return
 const needed=new Set(p.layers.flatMap(l=>[l.code,registry.get(l.kind)?.code,...l.fx.map(f=>registry.get(f.name)?.code)]).filter(Boolean))
 for(const [code,item] of programs){
  if(needed.has(code))continue
  if(item===program){gl.useProgram(null);program=compiled=null}
  gl.deleteProgram(item)
  programs.delete(code)
 }
 if(texture&&!p.layers.some(l=>l.fx.some(f=>registry.get(f.name)?.code))){
  gl.deleteTexture(texture)
  texture=null
 }
 if(mapTexture&&!p.layers.some(l=>l.fx.some(f=>f.mapFrom))){
  gl.deleteTexture(mapTexture)
  mapTexture=null
 }
 const active=needed.size
 if(!active){
  gl.deleteTexture(texture)
  gl.useProgram(null)
  gl.deleteBuffer(buffer)
  mapTexture=texture=program=compiled=buffer=null
  gl.canvas.width=gl.canvas.height=1
 }
}
export async function prepare(project){
 for(const l of project.layers){
  if(l.kind==='image'&&!cache.has(l.src)){
   const img=new Image()
   img.src=l.src
   await img.decode()
   cache.set(l.src,img)
  }
  if(l.kind==='shader')compile(l.code)
 }
}
let gl,program,compiled
export function compile(code){
 if(compiled===code && program)return
 if(!gl){gl=document.createElement('canvas').getContext('webgl',{preserveDrawingBuffer:true,premultipliedAlpha:false})
 if(gl){
   gl.canvas.onwebglcontextlost=e=>{e.preventDefault();programs.clear();mapTexture=texture=program=compiled=buffer=null}
   gl.canvas.onwebglcontextrestored=()=>window.dispatchEvent(new Event('faza-restore'))
  }
 }
 if(!gl||gl.isContextLost())throw Error('WebGL недоступен в этом браузере')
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
 if(gl.canvas.width!==size||gl.canvas.height!==size)gl.canvas.width=gl.canvas.height=size
 gl.viewport(0,0,size,size)
 const uniform=name=>gl.getUniformLocation(program,name)
 gl.uniform2f(uniform('size'),size,size)
 gl.uniform1f(uniform('time'),t)
 gl.uniform1f(uniform('energy'),e)
 gl.uniform3fv(uniform('tint'),l.color.slice(1).match(/../g).map(v=>parseInt(v,16)/255))
 gl.drawArrays(gl.TRIANGLES,0,3)
 c.drawImage(gl.canvas,-500,-500,1000,1000)
}
export function shaderEffect(c,src,code,t,v,map){
 const {width:w,height:h}=src
  compile(code)
  if(gl.canvas.width!==w)gl.canvas.width=w
  if(gl.canvas.height!==h)gl.canvas.height=h
  gl.viewport(0,0,w,h)
  texture??=gl.createTexture()
  function upload(tex,image){
   gl.bindTexture(gl.TEXTURE_2D,tex)
   for(const axis of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,axis,gl.CLAMP_TO_EDGE)
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR)
   gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true)
   gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true)
   gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image)
  }
  gl.uniform1i(gl.getUniformLocation(program,'useMap'),map?1:0)
  gl.uniform1i(gl.getUniformLocation(program,'displacement'),map?1:0)
  if(map){
   mapTexture??=gl.createTexture()
   gl.activeTexture(gl.TEXTURE1)
   try{upload(mapTexture,map)}finally{gl.activeTexture(gl.TEXTURE0)}
  }
  upload(texture,src)
  gl.uniform2f(gl.getUniformLocation(program,'size'),w,h)
  gl.uniform1f(gl.getUniformLocation(program,'time'),t)
  gl.uniform1f(gl.getUniformLocation(program,'energy'),v)
  gl.drawArrays(gl.TRIANGLES,0,3)
  c.drawImage(gl.canvas,0,0)
}
