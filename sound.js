const audio=new AudioContext()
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
 if(!silent)source.connect(audio.destination)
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
 let low=0,last=0
 const filter=1-Math.exp(-800/decoded.sampleRate)
 for(let i=0;i<pcm.length;){
  let bass=0,high=0,volume=0
  const end=Math.min(pcm.length,Math.round((levels.length+1)*step))
  for(;i<end;i++){
   const x=pcm[i]
   low+=filter*(x-low)
   bass+=low*low
   high+=(x-last)**2
   volume+=x*x
   last=x
  }
  levels.push([bass,volume,high].map((x,j)=>Math.min(1,Math.sqrt(x/step)*(j===2?9:3))))
 }
 return true
}
export function waveform(canvas){
 const c=canvas.getContext('2d')
 c.clearRect(0,0,1200,100)
 const x=1200*position()/length
 for(let i=0;i<200;i++){
  const h=silent?3:3+42*(levels[Math.floor(i*levels.length/200)]?.[1]||0)
  c.fillStyle=i*6<=x?'#ffd090':'#f08b35'
  c.fillRect(i*6,50-h,3,2*h)
 }
 c.fillStyle='#ffefca'
 c.fillRect(x,0,3,100)
}
