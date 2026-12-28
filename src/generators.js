import {registry} from './registry.js'
import {cache,shaderLayer} from './resources.js'
import {drawAudioGenerator} from './audio-visuals.js'
import {isThreeKind} from './three-model.js'
import {drawThree} from './three-renderer.js'
const {sin,cos,PI}=Math
const tau=2*PI
export function hash(i){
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
export function draw(c,l,t,p,e,features=null){
 c.strokeStyle=c.fillStyle=l.color
 c.lineWidth=1.6
 if(isThreeKind(l.kind)){drawThree(c,l,t,p,e);return}
 if(drawAudioGenerator(c,l,p,features))return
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
  const fine=knot&&l.filaments
  const lines=knot?84:62
  const steps=knot?260:120
  c.globalCompositeOperation='lighter'
  for(let i=0;i<lines;i++){
   c.beginPath()
   const s=i/lines
   c.globalAlpha=fine ? .09+.77*hash(i+8)**3 : .38+.52*sin(s*PI)
   if(fine)c.lineWidth=.85+1.1*hash(i+19)
   for(let j=0;j<=steps;j++){
    const u=j/steps,a=u*tau
    let x,y
    if(knot){
     const b=3*a+t*.55+(fine?(s-.5)*.8+.06*sin(i):0)
     const r=272+(62+90*p)*cos(b)+(fine?150:100)*(s-.5)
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
