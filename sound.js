import {estimate} from './src/tempo.js'
export let tempo=null
const audio=new AudioContext()
const monitor=audio.createGain()
monitor.connect(audio.destination)
export function setVolume(level){
 monitor.gain.setTargetAtTime(level,audio.currentTime,.01)
}
let buffer,source,started,offset=0,levels=[],request=0
export let silent=false
export let length=15
export const hasAudio=()=>Boolean(buffer)
export const playing=()=>Boolean(source)
export const position=()=>source?Math.min(length,audio.currentTime-started):offset
export const track=()=>silent?null:buffer
export const spectrum=t=>silent?[]:levels[Math.floor(t*60)]||[]
export function pause(){
 offset=position()
 if(source){
  source.onended=null
  source.stop()
  source.disconnect()
  source=null
 }
}
export function seek(t){
 const resume=playing()
 pause()
 offset=Math.max(0,Math.min(t,length))
 if(resume)play()
}
export function play(){
 pause()
 audio.resume()
 if(offset>=length)offset=0
 source=audio.createBufferSource()
 source.buffer=buffer||audio.createBuffer(1,1,audio.sampleRate)
 source.loop=silent
 if(!silent)source.connect(monitor)
 started=audio.currentTime-offset
 source.onended=()=>{pause();offset=0}
 source.start(0,silent?0:offset,length-offset)
}
export function setSilent(value,duration=15){
 pause()
 offset=0
 silent=value
 length=value?duration:buffer.duration
}
export async function load(file){
 const id=++request
 const data=await (file||await fetch(new URL('./demo.wav',import.meta.url))).arrayBuffer()
 const decoded=await audio.decodeAudioData(data)
 if(id!==request)return false
 buffer=decoded
 setSilent(false)
 const pcm=decoded.getChannelData(0)
 const step=decoded.sampleRate/60
 levels=[]
 // Split into adjacent bands with cascaded low-pass stages. Keep the
 // filter state across windows and stop at the input Nyquist frequency.
 const edges=[20,60,250,500,2000,4000,6000,20000].map(f=>1-Math.exp(-2*Math.PI*Math.min(f,decoded.sampleRate/2)/decoded.sampleRate))
 const state=new Float64Array(edges.length)
 const order=[1,-1,6,0,2,3,4,5]
 for(let i=0;i<pcm.length;){
  const sums=new Float64Array(7)
  const start=i,end=Math.min(pcm.length,Math.round((levels.length+1)*step))
  let volume=0
  for(;i<end;i++){
   const x=pcm[i]
   volume+=x*x
   for(let j=0;j<edges.length;j++){
    state[j]+=edges[j]*(x-state[j])
    if(j)sums[j-1]+=(state[j]-state[j-1])**2
   }
  }
  levels.push(order.map(j=>Math.min(1,Math.sqrt((j===-1?volume:sums[j])/(end-start))*(j===-1?3:6))))
 }
 tempo=estimate(levels)
 return true
}
export function waveform(canvas,markers=[]){
 const c=canvas.getContext('2d')
 const {width,height}=canvas
 const mid=height/2
 c.clearRect(0,0,width,height)
 // Cache the envelope so playback only redraws the bars and markers.
 if(buffer && !silent && (waveform.source!==buffer || waveform.bars.length!==width)){
  const pcm=buffer.getChannelData(0)
  const bars=new Float32Array(width)
  let max=0
  for(let i=0;i<width;i++){
   const start=Math.floor(i*pcm.length/width)
   const end=Math.max(start+1,Math.floor((i+1)*pcm.length/width))
   let peak=0,sum=0
   for(let j=start;j<end;j++){
    peak=Math.max(peak,Math.abs(pcm[j]))
    sum+=pcm[j]*pcm[j]
   }
   bars[i]=peak+Math.sqrt(sum/(end-start))
   max=Math.max(max,bars[i])
  }
  waveform.source=buffer
  waveform.bars=bars
  waveform.max=max||1
 }
 const x=width*position()/length
 const bars=buffer && !silent ? waveform.bars : null
 c.fillStyle='#d3d4ff'
 for(let i=0;i<width;i++){
  if(i===Math.floor(x))c.fillStyle='#aaa8f8'
  const h=bars?1+(mid-3)*(bars[i]/waveform.max)**0.72:1
  c.fillRect(i,mid-h,1,2*h)
 }
 c.fillStyle='#ffbe63'
 for(const t of markers)c.fillRect(Math.min(width-2,Math.round(width*t/length)),0,2,height)
}
