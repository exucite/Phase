import {analyzeRhythm,rhythmAt} from './src/tempo.js'
import {analyzeAudioAsync} from './src/audio-analysis.js'
export let tempo=null
const audio=new AudioContext()
const monitor=audio.createGain()
monitor.connect(audio.destination)
export function setVolume(level){
 monitor.gain.setTargetAtTime(level,audio.currentTime,.01)
}
let buffer,source,started,offset=0,analysis,request=0,loadAbort
export let rhythm=null
export let silent=false
export let length=15
export const hasAudio=()=>Boolean(buffer)
export const playing=()=>Boolean(source)
export const position=()=>source?Math.min(length,audio.currentTime-started):offset
export const track=()=>silent?null:buffer
export function spectrum(t,bpmOverride){
 const active=!silent&&analysis
 const levels=active?Array.from(analysis.levelsAt(t)):[]
 const beatInfo=rhythmAt(silent?null:rhythm,t,bpmOverride)
 const features={...beatInfo,beatIndex:beatInfo.beat,beat:beatInfo.pulse,
  sampleRate:active?analysis.sampleRate:0,binHz:active?analysis.binHz:0,
  bandAt:(lo,hi)=>active?analysis.bandAt(t,lo,hi):0,
  get bins(){return active?analysis.binsAt(t):null},
  get waveform(){return active?analysis.waveformAt(t):null}}
 // Keep legacy array shape and JSON comparisons. New modulation/visual tools
 // lazily obtain detailed analysis only if they need it for this frame.
 Object.defineProperty(levels,'features',{value:features})
 return levels
}
export function audioInfo(){return {sampleRate:!silent&&analysis?analysis.sampleRate:0,binHz:!silent&&analysis?analysis.binHz:0,frames:!silent&&analysis?analysis.frames:0}}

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
 loadAbort?.abort()
 const controller=loadAbort=new AbortController()
 try{
  const data=await (file||await fetch(new URL('./demo.wav',import.meta.url),{signal:controller.signal})).arrayBuffer()
  const decoded=await audio.decodeAudioData(data)
  if(id!==request)return false
  const channels=Array.from({length:decoded.numberOfChannels},(_,i)=>decoded.getChannelData(i))
  const next=await analyzeAudioAsync(channels,decoded.sampleRate,{signal:controller.signal})
  if(id!==request)return false
  const frames=Array.from({length:next.frames},(_,i)=>next.levels.subarray(i*8,i*8+8))
  const nextRhythm=analyzeRhythm(frames,60)
  if(id!==request)return false
  // Commit an entire track atomically only after successful analysis.
  pause();buffer=decoded;analysis=next;rhythm=nextRhythm;tempo=nextRhythm.bpm==null?null:Math.round(nextRhythm.bpm)
  setSilent(false)
  return true
 }catch(error){if(controller.signal.aborted||id!==request)return false;throw error}
}
export function waveform(canvas,markers=[]){
 const c=canvas.getContext('2d')
 const {width,height}=canvas
 const mid=height/2
 c.clearRect(0,0,width,height)
 // Cache the envelope so playback only redraws the bars and markers.
 if(buffer && !silent && (waveform.source!==buffer || waveform.bars.length!==width)){
  const channelData=Array.from({length:buffer.numberOfChannels},(_,i)=>buffer.getChannelData(i))
  const pcm=channelData[0]
  const bars=new Float32Array(width)
  let max=0
  for(let i=0;i<width;i++){
   const start=Math.floor(i*pcm.length/width)
   const end=Math.min(pcm.length,Math.max(start+1,Math.floor((i+1)*pcm.length/width)))
   let peak=0,sum=0
   for(let j=start;j<end;j++){
    for(const channel of channelData){peak=Math.max(peak,Math.abs(channel[j]||0));sum+=(channel[j]||0)**2/channelData.length}
   }
   bars[i]=peak+Math.sqrt(sum/Math.max(1,end-start))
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
