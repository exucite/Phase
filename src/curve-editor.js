import {curveValue} from './animation.js'

export const curveModes=['Linear','Ease In','Ease Out','Ease In Out','Cubic Bézier','Bounce','Elastic','Hold']
export const defaultBezier=[.25,.1,.25,1]
const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n))
export const normalizeBezier=value=>defaultBezier.map((fallback,i)=>clamp(Number.isFinite(value?.[i])?value[i]:fallback,i%2?-2:0,i%2?3:1))
export function curvePoints(ease,bezier,count=120){
 if(ease==='Hold')return [[0,0],[1,0],[1,1]]
 return Array.from({length:count+1},(_,i)=>[i/count,curveValue(ease,i/count,bezier)])
}
const ns='http://www.w3.org/2000/svg'
function svgEl(tag,attrs={},text){
 const element=document.createElementNS(ns,tag)
 for(const [name,value] of Object.entries(attrs))element.setAttribute(name,value)
 if(text!=null)element.textContent=text
 return element
}
function fmt(n){return Number.isFinite(n)?Number(n.toFixed(3)).toString():'—'}
const bounds={left:36,right:304,top:15,bottom:225}
const width=bounds.right-bounds.left,height=bounds.bottom-bounds.top
function domain(ease,handles){
 if(ease==='Cubic Bézier')return [-2,3]
 const ys=curvePoints(ease,handles).map(p=>p[1])
 return [Math.min(0,...ys),Math.max(1,...ys)]
}
export function mountCurveEditor(container,{key,next,onChange}={}){
 let current=key,nextKey=next,ease=curveModes.includes(key?.ease)?key.ease:'Linear',handles=normalizeBezier(key?.bezier),disposed=false,drag=null
 const root=document.createElement('section')
 root.className='curve-editor';root.setAttribute('aria-label','Редактор кривой ключа')
 const label=document.createElement('label')
 label.className='curve-editor__label';label.textContent='Интерполяция'
 const select=document.createElement('select')
 select.id='curveEase';select.setAttribute('aria-label','Интерполяция ключа')
 for(const name of curveModes)select.add(new Option(name,name))
 select.value=ease;label.append(select);root.append(label)
 const legend=document.createElement('p');legend.className='curve-editor__legend';root.append(legend)
 const svg=svgEl('svg',{viewBox:'0 0 320 248',class:'curve-editor__plot',role:'group','aria-label':'Нормализованная кривая времени и значения'})
 root.append(svg)
 const grid=svgEl('g',{class:'curve-editor__grid','aria-hidden':'true'});svg.append(grid)
 const controlLines=svgEl('g',{class:'curve-editor__controls','aria-hidden':'true'});svg.append(controlLines)
 const path=svgEl('path',{class:'curve-editor__line',fill:'none','aria-hidden':'true'});svg.append(path)
 const endpoints=svgEl('g',{'aria-hidden':'true'});svg.append(endpoints)
 const handlesGroup=svgEl('g');svg.append(handlesGroup)
 const controlInputs=document.createElement('div')
 controlInputs.className='curve-editor__numbers'
 const inputElements=[]
 for(const [i,name] of ['X1','Y1','X2','Y2'].entries()){
  const wrap=document.createElement('label');wrap.textContent=name
  const input=document.createElement('input')
  input.type='number';input.step='.01';input.min=i%2?'-2':'0';input.max=i%2?'3':'1';input.id='bezier'+name
  input.setAttribute('aria-label','Bézier '+name)
  wrap.append(input);controlInputs.append(wrap);inputElements.push(input)
  input.oninput=()=>{
   const value=input.valueAsNumber
   if(Number.isFinite(value)){handles[i]=clamp(value,+input.min,+input.max);paint(false)}
  }
  input.onchange=()=>{
   if(!Number.isFinite(input.valueAsNumber)){input.value=fmt(handles[i]);return}
   handles[i]=clamp(input.valueAsNumber,+input.min,+input.max);paint();commit()
  }
 }
 root.append(controlInputs)
 const help=document.createElement('p');help.className='curve-editor__help'
 root.append(help);container.append(root)
 const handleEls=[]
 for(let i=0;i<2;i++){
  const h=svgEl('circle',{r:9,tabindex:'0',role:'button','data-handle':i+1,class:'curve-editor__handle'})
  handlesGroup.append(h);handleEls.push(h)
  h.onpointerdown=e=>{
   if(e.button!==0||ease!=='Cubic Bézier')return
   e.preventDefault();h.focus({preventScroll:true})
   drag={index:i,pointer:e.pointerId,old:handles.slice()}
   svg.setPointerCapture?.(e.pointerId)
  }
  h.onkeydown=e=>{
   if(ease!=='Cubic Bézier'||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return
   e.preventDefault();e.stopPropagation()
   const vertical=e.key==='ArrowUp'||e.key==='ArrowDown'
   const n=i*2+(vertical?1:0),step=e.shiftKey?.1:.01
   const sign=e.key==='ArrowUp'||e.key==='ArrowRight'?1:-1
   handles[n]=clamp(handles[n]+sign*step,vertical?-2:0,vertical?3:1)
   paint();commit()
  }
 }
 function commit(){
  if(!disposed)onChange?.(ease==='Cubic Bézier'?{ease,bezier:handles.slice()}:{ease})
 }
 function transform(x,y){
  const [lo,hi]=domain(ease,handles)
  return [bounds.left+x*width,bounds.bottom-(y-lo)/(hi-lo)*height]
 }
 function paint(syncInputs=true){
  if(disposed)return
  const cubic=ease==='Cubic Bézier'
  const [lo,hi]=domain(ease,handles)
  const points=curvePoints(ease,handles).map(([x,y])=>transform(x,y))
  path.setAttribute('d',points.map(([x,y],i)=>(i?'L':'M')+x.toFixed(2)+' '+y.toFixed(2)).join(' '))
  legend.textContent=nextKey?`${fmt(current?.time)} с · ${fmt(current?.value)} → ${fmt(nextKey.time)} с · ${fmt(nextKey.value)}`:'Нет следующего ключа. Кривая будет использована при его добавлении.'
  help.textContent=cubic?'Перетащите точки. Стрелки меняют координату, Shift ускоряет шаг. X: 0–1, Y: −2–3.':'Горизонталь: время от ключа к следующему. Вертикаль: доля изменения значения.'
  grid.replaceChildren()
  const ticks=cubic?[-2,-1,0,1,2,3]:[0,.25,.5,.75,1,hi].filter((v,i,a)=>a.indexOf(v)===i)
  for(const y of ticks.filter(y=>y>=lo&&y<=hi)){
   const [,v]=transform(0,y)
   grid.append(svgEl('line',{x1:bounds.left,x2:bounds.right,y1:v,y2:v,class:y===0||y===1?'curve-editor__baseline':''}),
    svgEl('text',{x:bounds.left-7,y:v+3,'text-anchor':'end'},fmt(y)))
  }
  for(const x of [0,.25,.5,.75,1]){
   const [u]=transform(x,0)
   grid.append(svgEl('line',{x1:u,x2:u,y1:bounds.top,y2:bounds.bottom}),
    svgEl('text',{x:u,y:bounds.bottom+15,'text-anchor':'middle'},fmt(x)))
  }
  const start=transform(0,0),end=transform(1,1)
  endpoints.replaceChildren(svgEl('circle',{cx:start[0],cy:start[1],r:3,class:'curve-editor__endpoint'}),svgEl('circle',{cx:end[0],cy:end[1],r:3,class:'curve-editor__endpoint'}))
  controlLines.replaceChildren()
  handlesGroup.style.display=cubic?'':'none'
  controlInputs.hidden=!cubic
  if(cubic){
   const h1=transform(handles[0],handles[1]),h2=transform(handles[2],handles[3])
   controlLines.append(svgEl('line',{x1:start[0],y1:start[1],x2:h1[0],y2:h1[1]}),svgEl('line',{x1:end[0],y1:end[1],x2:h2[0],y2:h2[1]}))
   for(const [i,h] of handleEls.entries()){
    const pos=i?h2:h1
    h.setAttribute('cx',pos[0]);h.setAttribute('cy',pos[1])
    h.setAttribute('aria-label',`Точка Bézier ${i+1}, X ${fmt(handles[i*2])}, Y ${fmt(handles[i*2+1])}`)
   }
  }
  if(syncInputs)inputElements.forEach((input,i)=>input.value=fmt(handles[i]))
 }
 function move(e){
  if(!drag||e.pointerId!==drag.pointer)return
  const point=svg.createSVGPoint()
  point.x=e.clientX;point.y=e.clientY
  const m=svg.getScreenCTM()
  if(!m)return
  const p=point.matrixTransform(m.inverse())
  const i=drag.index*2
  handles[i]=clamp((p.x-bounds.left)/width,0,1)
  handles[i+1]=clamp(3-(p.y-bounds.top)/height*5,-2,3)
  paint()
 }
 svg.onpointermove=move
 svg.onpointerup=e=>{
  if(!drag||e.pointerId!==drag.pointer)return
  move(e);const old=drag.old;drag=null
  if(handles.some((v,i)=>Math.abs(v-old[i])>1e-7))commit()
 }
 svg.onpointercancel=()=>{
  if(drag){handles=drag.old;drag=null;paint()}
 }
 select.onchange=()=>{
  ease=select.value;paint();commit()
 }
 function update(key,next){
  if(disposed)return
  current=key;nextKey=next
  ease=curveModes.includes(key?.ease)?key.ease:'Linear'
  handles=normalizeBezier(key?.bezier);select.value=ease;paint()
 }
 paint()
 return {update,dispose(){disposed=true;drag=null;root.remove()}}
}
