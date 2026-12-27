import {evaluate} from './src/animation.js'
import {registry,generators,effects} from './src/registry.js'
export {generators,effects}
const shaderCode=`precision highp float;
uniform vec2 size;
uniform float time, energy;
uniform vec3 tint;
void main(){
 vec2 p=(gl_FragCoord.xy-size*.5)/min(size.x,size.y);
 float r=length(p);
 float a=atan(p.y,p.x);
 float k=sin(40.*r-4.*time+4.*sin(6.*a+time));
 float v=smoothstep(.75,1.,k)*exp(-6.*abs(r-.3-energy*.1));
 gl_FragColor=vec4(tint,v);
}`
export function layer(kind,color='#ff6422',extra={}){
 return {kind,color,power:62,speed:44,response:60,x:50,y:50,scale:100,angle:0,opacity:100,blend:'source-over',band:1,target:'power',fx:[],text:'ФАЗА',...kind==='shader'?{code:shaderCode}:{},...extra}
}
const specs=[
 ['Перигей','knot','#ff5e19','Свечение','dust'],
 ['Амплитуда','wave','#ff2849','Эхо','rings'],
 ['Полярис','dust','#72d9ff','Свечение','grid'],
 ['Глубина','rings','#bd8bff','Калейдоскоп','dust'],
 ['Дюны','grid','#ffbc66','Свечение','dust'],
 ['Лагуна','fluid','#30eac0','Эхо','wave'],
 ['Сигнал','bars','#deff4c','Растр','dust'],
 ['Призма','knot','#65aaff','Зеркало','rings'],
 ['Мираж','vortex','#ff4abc','Калейдоскоп','dust'],
 ['Радиус','rings','#ff8137','Волна','bars'],
 ['Разряд','wave','#b29aff','Сдвиг','grid'],
 ['Пульсар','bars','#f3faeb','Эхо','wave']
]
export const templates=specs.map(([name,kind,color,fx,back])=>({
 name,width:1080,height:1350,layers:[
 layer(back,color,{opacity:back==='dust'?55:18,scale:130}),
 layer(kind,color,{fx:[{name:fx,value:34}]}),
 layer('type','#fff7eb',{text:name,y:86,scale:87,band:0}),
 layer('type','#fff7eb',{text:'Л И Н И Я',y:10,scale:21,band:0})
 ]}))
for(const [name,kind,color,back,...chain] of [
 ['Liquid Mercury','flow','#accbe7','fluid','Displacement Map','Bloom'],
 ['Broken Television','bars','#b6edda','grid','VHS','CRT'],
 ['Particle Universe','dust','#82baff','rings','Feedback','Bloom'],
 ['Organic Matter','metaballs','#c2fc61','voronoi','Bloom'],
 ['Neon Frequency','wave','#ff3687','bars','RGB Shift','Bloom'],
 ['Digital Distortion','voronoi','#ff7731','flow','Displacement Map','Film Grain']
])templates.push({name,width:1080,height:1350,layers:[
 layer(back,color,{opacity:22}),layer(kind,color,{fx:chain.map(name=>({name,value:55}))}),
 layer('type','#fff7eb',{text:name,y:86,scale:78,band:0})
]})
const cache=new Map()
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
function shaderLayer(c,l,t,e){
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
const {sin,cos,PI}=Math
const tau=2*PI
function hash(i){
 const n=sin(i*137.57)*48931
 return n-Math.floor(n)
}
// Integrate dye streaks in a divergence-free field of moving point vortices.
// Reconstruct each path from time so seeking and export match.
function vortex(c,t,p){
 const sources=Array.from({length:5},(_,i)=>{
  const a=i*tau/5+t*.32
  return {x:cos(a)*235,y:sin(a)*235,k:(i%2?1:-1)*(320+460*p)}
 })
 c.globalCompositeOperation='lighter'
 for(let i=0;i<420;i++){
  const a=i*tau/420
  let x=cos(a)*375,y=sin(a)*375
  c.beginPath()
  c.moveTo(x,y)
  for(let n=0;n<115;n++){
   let vx=-x*.008,vy=-y*.008
   for(const s of sources){
    const dx=x-s.x,dy=y-s.y,spin=s.k/(dx*dx+dy*dy+2200)
    vx-=dy*spin
    vy+=dx*spin
   }
   x+=vx
   y+=vy
   c.lineTo(x,y)
  }
  c.globalAlpha=.12+.48*hash(i)
  c.stroke()
 }
}
function draw(c,l,t,p,e){
 c.strokeStyle=c.fillStyle=l.color
 c.lineWidth=1.6
 if(registry.get(l.kind)?.code){
  shaderLayer(c,{...l,code:registry.get(l.kind).code},t,p)
 }else if(l.kind==='type'){
  c.font='bold 142px Arial'
  c.textAlign='center'
  c.textBaseline='middle'
  c.fillText(l.text,0,0,1020)
 }else if(l.kind==='image'){
  const img=cache.get(l.src)
  if(img){
   const h=1000*img.height/img.width
   c.drawImage(img,-500,-h/2,1000,h)
  }
 }else if(l.kind==='shader')shaderLayer(c,l,t,e)
 else if(l.kind==='vortex')vortex(c,t,p)
 else if(l.kind==='dust'){
  for(let i=1;i<=1150;i++){
   const age=(hash(i)+t*.11)%1
   const a=hash(i+33)*tau+age*p*2
   const r=age*(310+hash(i+97)*460)
   const size=hash(i+31)**4*6+1.6
   c.globalAlpha=sin(age*PI)
   c.fillRect(cos(a)*r,sin(a)*r+age*age*140-60,size,size)
  }
 }else if(l.kind==='bars'){
  for(let i=0;i<100;i++){
   const h=20+(1+sin(i*.28+t*3))*130*p+hash(i)*120
   c.fillRect(i*10-500,-h/2,6,h)
  }
 }else if(l.kind==='rings'){
  for(let i=0;i<72;i++){
   const r=((i+t*4)%72)/72
   c.globalAlpha=sin(PI*r)
   c.beginPath()
   c.arc(87*cos(r*5+t)*p,95*sin(r*6+t)*p,25+r*r*720,0,tau)
   c.stroke()
  }
 }else{
  const knot=l.kind==='knot'
  const lines=knot?84:62
  const steps=knot?260:120
  c.globalCompositeOperation='lighter'
  for(let i=0;i<lines;i++){
   c.beginPath()
   const s=i/lines
   c.globalAlpha=.38+.52*sin(s*PI)
   for(let j=0;j<=steps;j++){
    const u=j/steps,a=u*tau
    let x,y
    if(knot){
     const b=3*a+t*.55
     const r=272+(62+90*p)*cos(b)+100*(s-.5)
     const X=r*cos(2*a),Y=r*sin(2*a),Z=142*sin(b)+60*sin(s*4+a)
     const tilt=.62+.35*sin(t*.4)
     const z=Y*sin(tilt)+Z*cos(tilt)
     const k=1200/(1370-z)
     x=X*k
     y=(Y*cos(tilt)-Z*sin(tilt))*k
    }else if(l.kind==='grid'){
     x=(u-.5)*(1000+s*800)
     y=630*s-220-p*180*sin(a*1.6+t+s*3)*cos(s*5+t*.35+a)
    }else if(l.kind==='wave'){
     x=355*cos(a+t-s*1.6)*(.62+p*.65)+90*(s-.5)
     y=(u-.5)*1400
    }else{
     const r=160+190*s+76*sin(3*a+t+s*4)*p+47*sin(a*5-t*1.3+s*3)
     x=r*cos(a)
     y=r*sin(a)
    }
    c.lineTo(x,y)
   }
   c.stroke()
  }
 }
}
const filters={
 'Размытие':(v,k)=>'blur('+v*24*k+'px)',
 'Инверсия':v=>'invert('+v+')',
 'Оттенок':v=>'hue-rotate('+v*360+'deg)',
 'Контраст':v=>'contrast('+(1+v*3)+')',
 'Насыщенность':v=>'saturate('+(1+v*4)+')',
 'Монохром':v=>'grayscale('+v+')',
 'Сепия':v=>'sepia('+v+')'
}
function effect(c,src,fx,t,map){
 const {width:w,height:h}=src
 const v=fx.value/100,k=Math.min(w,h)/1000
 const copy=()=>c.drawImage(src,0,0)
 c.save()
 c.clearRect(0,0,w,h)
 const code=registry.get(fx.name)?.code
 if(code){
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
 }else if(filters[fx.name]){
  c.filter=filters[fx.name](v,k)
  copy()
 }else if(fx.name==='Свечение'){
  c.filter='blur('+Math.max(1,20*v*k)+'px)'
  c.globalAlpha=v
  copy()
  c.filter='none'
  c.globalCompositeOperation='lighter'
  c.globalAlpha=1
  copy()
 }else if(fx.name==='Эхо'){
  copy()
  for(let i=1;i<=4;i++){
   c.globalAlpha=.5/i
   c.drawImage(src,i*v*w*.1,i*v*h*.05)
  }
 }else if(fx.name==='Растр'){
  copy()
  c.globalCompositeOperation='destination-out'
  c.globalAlpha=v
  for(let y=0;y<h;y+=6*k)c.fillRect(0,y,w,2*k)
 }else if(fx.name==='Пиксели'){
  const d=Math.max(2,Math.round(1+v*40*k))
  c.imageSmoothingEnabled=false
  for(let y=0;y<h;y+=d)for(let x=0;x<w;x+=d)c.drawImage(src,x,y,1,1,x,y,d,d)
 }else if(fx.name==='Сдвиг'||fx.name==='Волна'){
  const glitch=fx.name==='Сдвиг'
  const dy=glitch?Math.ceil(28*k):1
  for(let y=0;y<h;y+=dy){
   const dx=glitch?hash(y+Math.floor(t*8))**8:sin(y/h*19+t*3)
   c.drawImage(src,0,y,w,dy,w*v*.15*dx,y,w,dy)
  }
 }else if(fx.name==='Зеркало'){
  copy()
  c.translate(w,0)
  c.scale(-1,1)
  c.drawImage(src,0,0,w*v,h,0,0,w*v,h)
 }else if(fx.name==='Калейдоскоп'){
  const n=3+Math.round(v*10)
  c.translate(w/2,h/2)
  for(let i=0;i<n;i++){
   c.save()
   c.beginPath()
   c.moveTo(0,0)
   c.arc(0,0,w+h,0,tau/n+.002)
   c.clip()
   c.drawImage(src,-w/2,-h/2)
   c.restore()
   c.rotate(tau/n)
  }
 }else{
  c.translate(w/2,h/2)
  c.rotate(v*t)
  c.drawImage(src,-w/2,-h/2)
 }
 c.restore()
}
export function renderer(canvas){
 const target=canvas.getContext('2d',{alpha:false})
 const buffers=[0,1].map(()=>document.createElement('canvas').getContext('2d'))
 return (project,time,levels=[],spectrum=()=>levels)=>{
  const {width:w,height:h}=canvas
  const unit=Math.min(w,h)/1000
  target.fillStyle=project.bg||'#070708'
  target.fillRect(0,0,w,h)
  const layers=evaluate(project,time)
  let used=0
  function renderLayer(l,depth=0,at=time,stop=null){
   used=Math.max(used,depth*2+2)
   const index=depth*2
   for(let i=index;i<index+2;i++){
    const b=buffers[i]??=document.createElement('canvas').getContext('2d')
    if(b.canvas.width!==w)b.canvas.width=w
    if(b.canvas.height!==h)b.canvas.height=h
   }
   let c=buffers[index],next=buffers[index+1]
   function source(at){
    const signal=stop?spectrum(at):levels
    const e=(signal[l.band-1]||0)*l.response/100
    const mod=key=>l.target===key?e:0
    c.clearRect(0,0,w,h)
    c.save()
    try{
     c.translate(w*l.x/100,h*l.y/100)
     c.rotate(l.angle*PI/180+mod('angle'))
     const scale=unit*(l.scale/100+mod('scale')*.5+(l.kind==='type'?mod('power')*.3:0))
     c.scale(scale,scale)
     draw(c,l,at*l.speed/50,l.power/100+mod('power'),e)
    }finally{c.restore()}
   }
   source(at)
   for(const fx of l.fx){
    if(stop===fx)return c.canvas
    if(fx.off)continue
    if(fx.name==='Feedback'){
     // Reconstruct a bounded delay line so scrubbing, dropping preview
     // frames and starting a fresh export at t all produce the same result.
     if(stop||!fx.value)continue
     const index=layers.indexOf(l)
     c.save()
     c.globalCompositeOperation='destination-over'
     for(let step=1;step<=4;step++){
      const earlier=at-step/60
      if(earlier<0)break
      const past=evaluate(project,earlier)[index]
      const prev=renderLayer(past,depth+1,earlier,fx)
      c.globalAlpha=(fx.value*.0098)**step
      const pad=(1.016**step-1)/2
      c.drawImage(prev,-w*pad,-h*pad,w*(1+pad*2),h*(1+pad*2))
     }
     c.restore()
     continue
    }
    const sourceLayer=fx.mapFrom&&layers.find(x=>x.id===fx.mapFrom)
    // The map port taps the generator before effects or masks.
    const map=sourceLayer&&renderLayer({...sourceLayer,fx:[],mask:null},depth+1,at)
    effect(next,c.canvas,fx,at,map)
    ;[c,next]=[next,c]
   }
   if(l.mask){
    const mask=layers.find(x=>x.id===l.mask)
    if(mask){
     c.save()
     c.globalCompositeOperation='destination-in'
     c.drawImage(renderLayer(mask,depth+1),0,0)
     c.restore()
    }
   }
   return c.canvas
  }
  for(const l of layers){
   if(l.hidden)continue
   const image=renderLayer(l)
   const extra=l.target==='opacity'?(levels[l.band-1]||0)*l.response/100:0
   target.globalAlpha=Math.min(1,l.opacity/100+extra)
   target.globalCompositeOperation=l.blend
   target.drawImage(image,0,0)
   target.globalAlpha=1
   target.globalCompositeOperation='source-over'
  }
  while(buffers.length>used)buffers.pop().canvas.width=0
 }
}
