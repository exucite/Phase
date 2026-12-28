import {registry} from './registry.js'
import {shaderEffect} from './resources.js'
import {hash} from './generators.js'
const {sin,PI}=Math
const tau=2*PI
const filters={
 'Размытие':(v,k)=>'blur('+v*24*k+'px)',
 'Инверсия':v=>'invert('+v+')',
 'Оттенок':v=>'hue-rotate('+v*360+'deg)',
 'Контраст':v=>'contrast('+(1+v*3)+')',
 'Насыщенность':v=>'saturate('+(1+v*4)+')',
 'Монохром':v=>'grayscale('+v+')',
 'Сепия':v=>'sepia('+v+')'
}
export function effect(c,src,fx,t,map){
 const {width:w,height:h}=src
 const v=fx.value/100,k=Math.min(w,h)/1000
 const copy=()=>c.drawImage(src,0,0)
 c.save()
 c.clearRect(0,0,w,h)
 const code=registry.get(fx.name)?.code
 if(code){
  try{shaderEffect(c,src,code,t,v,map)}finally{c.restore()}
  return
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

export const effectBlends=['source-over','multiply','screen','overlay','darken','lighten','color-dodge','color-burn','hard-light','soft-light','difference','exclusion','hue','saturation','color','luminosity','lighter']
export const hasEffectControls=f=>f.mix!=null||f.blend!=null||f.maskFrom!=null||f.band!=null||f.response!=null||f.keys!=null||f.parameterKeys!=null
export function effectNeedsMix(f){return (f.mix??100)!==100||!!f.maskFrom||!!(f.blend&&f.blend!=='source-over')}
// Compute blend candidate over original without changing original or processed.
export function blendEffect(target,original,processed,blend){
 const c=target.getContext('2d')
 c.save()
 try{
  c.globalAlpha=1;c.globalCompositeOperation='source-over';c.clearRect(0,0,target.width,target.height)
  c.drawImage(original,0,0);c.globalCompositeOperation=blend;c.drawImage(processed,0,0)
 }finally{c.restore()}
}
// Premultiplied crossfade: original*(1-mask*mix)+processed*(mask*mix).
// This also preserves unaffected source pixels when an effect erases alpha.
// Both inputs are private scratch surfaces and may be changed in place.
export function mixEffect(original,processed,mix,mask){
 const a=original.getContext('2d'),b=processed.getContext('2d')
 function weight(c,operation){
  c.globalAlpha=mix;c.globalCompositeOperation=operation
  if(mask)c.drawImage(mask,0,0)
  else{c.fillStyle='#fff';c.fillRect(0,0,original.width,original.height)}
 }
 a.save();b.save()
 try{
  weight(a,'destination-out');weight(b,'destination-in')
  a.globalAlpha=1;a.globalCompositeOperation='lighter';a.drawImage(processed,0,0)
 }finally{b.restore();a.restore()}
}
