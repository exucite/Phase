// Audio visualizations consume the exact feature frame used by the renderer.
// Frequency mapping is logarithmic, including DC, with no synthetic spectral data.
const clamp=(x,min,max)=>Math.max(min,Math.min(max,x))
const finite=(x,fallback)=>Number.isFinite(x)?x:fallback
const clean=x=>clamp(finite(x,0),-1,1)
export function nyquist(features){
 const rate=features?.sampleRate
 const binHz=features?.binHz
 return Number.isFinite(rate)&&rate>0?rate*.5:Number.isFinite(binHz)&&binHz>0&&features?.bins?.length?binHz*features.bins.length:22050
}
export function frequencyAt(ratio,max){
 return 20*Math.expm1(clamp(finite(ratio,0),0,1)*Math.log1p(Math.max(0,max)/20))
}
export function frequencyRatio(hz,max){
 return max>0?Math.log1p(clamp(finite(hz,0),0,max)/20)/Math.log1p(max/20):0
}
export function spectrumBars(features,count=96){
 const bins=features?.bins
 const max=nyquist(features)
 const result=new Float32Array(count)
 if(!bins?.length)return result
 const binHz=finite(features.binHz,max/bins.length)
 if(!(binHz>0))return result
 for(let i=0;i<count;i++){
  const first=clamp(Math.round(frequencyAt(i/count,max)/binHz),0,bins.length-1)
  const last=clamp(Math.round(frequencyAt((i+1)/count,max)/binHz),first,bins.length-1)
  let peak=0
  for(let j=first;j<=last;j++)peak=Math.max(peak,finite(bins[j],0))
  result[i]=clamp(peak/255,0,1)
 }
 return result
}
export function waveformEnvelope(samples,count=320){
 const result=[]
 if(!samples?.length||count<1)return result
 const size=Math.min(samples.length,count)
 for(let i=0;i<size;i++){
  const start=Math.floor(i*samples.length/size),end=Math.floor((i+1)*samples.length/size)
  let min=1,max=-1
  for(let j=start;j<end;j++){
   const x=clean(samples[j]);min=Math.min(min,x);max=Math.max(max,x)
  }
  result.push([min,max])
 }
 return result
}
export function drawAudioGenerator(c,l,p,features){
 const gain=clamp(finite(p,1),0,2)
 if((l.kind==='spectrum'||l.kind==='bars')&&features?.bins?.length){
  const count=96,bar=1000/count
  const values=spectrumBars(features,count)
  for(let i=0;i<count;i++){
   const h=Math.min(900,values[i]*Math.max(1,gain*420))
   if(h>0)c.fillRect(i*bar-500,-h*.5,bar*.75,h)
  }
  return true
 }
 const samples=features?.waveform
 if(!samples?.length)return false
 if(l.kind==='waveform'){
  const points=waveformEnvelope(samples)
  const amp=400*gain
  c.lineWidth=3
  c.beginPath()
  for(let i=0;i<points.length;i++){
   const x=points.length>1?i/(points.length-1)*1000-500:0
   const [min,max]=points[i]
   // Peak envelope retains narrow transients even for long sample windows.
   c.moveTo(x,-max*amp);c.lineTo(x,-min*amp)
  }
  c.stroke()
  c.beginPath()
  for(let i=0;i<points.length;i++){
   const x=points.length>1?i/(points.length-1)*1000-500:0
   const y=-(points[i][0]+points[i][1])*.5*amp
   if(i)c.lineTo(x,y);else c.moveTo(x,y)
  }
  c.stroke()
  return true
 }
 if(l.kind==='oscilloscope'){
  const amp=400*gain,delay=Math.max(1,Math.floor(samples.length/16))
  const count=Math.min(700,Math.max(0,samples.length-delay))
  const step=Math.max(1,Math.ceil((samples.length-delay)/Math.max(1,count)))
  c.lineWidth=3;c.beginPath()
  for(let i=0;i<samples.length-delay;i+=step){
   const x=clean(samples[i])*amp,y=-clean(samples[i+delay])*amp
   if(i)c.lineTo(x,y);else c.moveTo(x,y)
  }
  c.stroke()
  return true
 }
 return false
}
const hzLabel=hz=>hz>=1000?(hz/1000).toFixed(hz%1000?1:0)+' кГц':Math.round(hz)+' Гц'
const getFeatures=(featuresAt,t)=>{
 const value=featuresAt?.(Math.max(0,t))
 return value?.features??value
}
const normalizedRange=(low,high,max)=>{
 const lo=clamp(finite(+low,0),0,max)
 const hi=clamp(finite(+high,max),0,max)
 return [Math.min(lo,hi),Math.max(lo,hi)]
}
function heat(value){
 // Black / indigo / cyan / pale yellow. Keep low bins dark, not opaque.
 const v=clamp(value,0,1)
 return v<.5?`rgb(${Math.round(20+v*45)},${Math.round(22+v*150)},${Math.round(36+v*360)})`:`rgb(${Math.round(42+(v-.5)*410)},${Math.round(97+(v-.5)*300)},${Math.round(216+(v-.5)*70)})`
}
export function mountFrequencyPicker(container,{featuresAt,position,low=20,high=20000,onChange}={}){
 const canvas=document.createElement('canvas')
 canvas.width=384;canvas.height=144
 canvas.className='frequency-picker'
 canvas.tabIndex=0
 canvas.setAttribute('role','group')
 canvas.setAttribute('aria-label','Спектрограмма. Выберите полосу перетаскиванием. Стрелки изменяют нижнюю частоту, Shift и стрелки — верхнюю.')
 const status=document.createElement('div')
 status.className='frequency-status'
 const legend=document.createElement('div')
 legend.className='frequency-legend'
 legend.textContent='Частота → · Новые кадры снизу'
 container.append(canvas,status,legend)
 const c=canvas.getContext('2d')
 const rows=[]
 const columns=96,maxRows=24
 let previous=null,current=null,limit=22050,range=normalizedRange(low,high,limit),anchor=null,disposed=false,lastRefresh=-Infinity,lastPosition=null
 function feature(){
  const time=typeof position==='function'?position():+position||0
  const next=getFeatures(featuresAt,time)
  const max=nyquist(next)
  if(limit!==max){limit=max;rows.length=0;range=normalizedRange(...range,limit)}
  const hasBins=!!next?.bins?.length
  if(!hasBins){rows.length=0;previous=null;current=null;return}
  current=spectrumBars(next,columns)
  if(previous==null||time<previous-.03||time-previous>.8)rows.length=0
  if(previous==null||Math.abs(time-previous)>=.09||!rows.length){rows.push(current);if(rows.length>maxRows)rows.shift();previous=time}
 }
 function paint(){
  if(!c||disposed)return
  const w=canvas.width,h=canvas.height,axis=24,chart=h-axis
  c.clearRect(0,0,w,h);c.fillStyle='#141720';c.fillRect(0,0,w,h)
  const rowHeight=chart/maxRows,cellWidth=w/columns
  for(let y=0;y<rows.length;y++)for(let i=0;i<columns;i++){
   c.fillStyle=heat(rows[y][i])
   c.fillRect(i*cellWidth,chart-(rows.length-y)*rowHeight,cellWidth+1,rowHeight+1)
  }
  if(current){
   c.strokeStyle='#e2ecff';c.lineWidth=1.5;c.beginPath()
   for(let i=0;i<columns;i++){
    const x=(i+.5)*cellWidth,y=chart-current[i]*chart*.85
    if(i)c.lineTo(x,y);else c.moveTo(x,y)
   }
   c.stroke()
  }else{
   c.fillStyle='#aeb8cb';c.font='12px sans-serif';c.textAlign='center'
   c.fillText('Нет спектральных данных',w/2,chart/2)
  }
  const [a,b]=range.map(hz=>frequencyRatio(hz,limit)*w)
  c.fillStyle='#9fb5fb26';c.fillRect(a,0,Math.max(1,b-a),chart)
  c.strokeStyle='#a9c1ff';c.lineWidth=1;c.strokeRect(a+.5,.5,Math.max(1,b-a-1),chart-1)
  c.fillStyle='#aeb8cb';c.font='10px sans-serif'
  const ticks=[0,100,1000,10000,limit].filter((hz,i,arr)=>hz<=limit&&hz>=0&&arr.indexOf(hz)===i)
  let last=-28
  for(const hz of ticks){
   const x=frequencyRatio(hz,limit)*w
   if(x-last<38&&hz!==limit)continue
   c.fillRect(x,chart,1,5)
   c.textAlign=hz===0?'left':hz===limit?'right':'center'
   c.fillText(hzLabel(hz),clamp(x,1,w-1),h-5);last=x
  }
  status.textContent=hzLabel(range[0])+' — '+hzLabel(range[1])
 }
 function selectAt(e){
  const r=canvas.getBoundingClientRect()
  return Math.round(clamp(frequencyAt((e.clientX-r.left)/Math.max(1,r.width),limit),0,limit))
 }
 function commit(){
  onChange?.(range[0],range[1])
 }
 canvas.onpointerdown=e=>{
  if(e.button!==0)return
  e.preventDefault();canvas.focus({preventScroll:true})
  const point=selectAt(e)
  anchor={point,x:e.clientX,previous:range.slice()}
  canvas.setPointerCapture?.(e.pointerId)
 }
 canvas.onpointermove=e=>{
  if(!anchor||!canvas.hasPointerCapture?.(e.pointerId))return
  range=normalizedRange(anchor.point,selectAt(e),limit);paint()
 }
 canvas.onpointerup=e=>{
  if(!anchor)return
  if(Math.abs(e.clientX-anchor.x)<3){
   const point=selectAt(e),[lo,hi]=anchor.previous
   range=Math.abs(point-lo)<Math.abs(point-hi)?normalizedRange(point,hi,limit):normalizedRange(lo,point,limit)
  }else range=normalizedRange(anchor.point,selectAt(e),limit)
  anchor=null;paint();commit()
 }
 canvas.onpointercancel=()=>{if(anchor){range=anchor.previous;anchor=null;paint()}}
 canvas.onkeydown=e=>{
  if(!['ArrowLeft','ArrowRight','ArrowDown','ArrowUp'].includes(e.key))return
  e.preventDefault()
  const i=e.shiftKey?1:0,sign=['ArrowRight','ArrowUp'].includes(e.key)?1:-1
  const hz=frequencyAt(frequencyRatio(range[i],limit)+sign*.025,limit)
  range[i]=Math.round(i?clamp(hz,range[0],limit):clamp(hz,0,range[1]))
  paint();commit()
 }
 function update(value,upper){
  if(disposed)return
  if(value&&typeof value==='object')range=normalizedRange(value.low??range[0],value.high??range[1],limit)
  else if(Number.isFinite(value)||Number.isFinite(upper))range=normalizedRange(value??range[0],upper??range[1],limit)
  const now=performance.now(),at=typeof position==='function'?position():+position||0
  const changed=Number.isFinite(value)||Number.isFinite(upper)||value&&typeof value==='object'
  if(now-lastRefresh>=100||lastPosition==null||Math.abs(at-lastPosition)>.2){
   lastRefresh=now;lastPosition=at;feature();paint()
  }else if(changed)paint()
 }
 update()
 return {update,dispose(){disposed=true;canvas.remove();status.remove();legend.remove()}}
}
