// Fixed-rate PCM/STFT analysis. Analysed magnitudes are deterministic and
// independent of playback, script timers and the device's AudioContext.
export const FREQUENCY_BANDS=Object.freeze([
 [20,60],[60,250],[250,500],[500,2000],[2000,4000],[4000,6000],[6000,20000]
].map(Object.freeze))
export const LEGACY_ORDER=Object.freeze([1,-1,6,0,2,3,4,5])
const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v))
const normalized=v=>clamp(v,0,1)
const SPECTRAL_GAIN=6
const RMS_GAIN=3
function failIfAborted(signal){
 if(signal?.aborted)throw signal.reason??Object.assign(Error('Audio analysis cancelled'),{name:'AbortError'})
}
function fftPlan(size){
 const bits=Math.log2(size),reverse=new Uint32Array(size)
 for(let i=1;i<size;i++)reverse[i]=(reverse[i>>1]>>1)|((i&1)<<(bits-1))
 const cosine=new Float64Array(size/2),sine=new Float64Array(size/2)
 for(let k=0;k<size/2;k++){
  const angle=-2*Math.PI*k/size
  cosine[k]=Math.cos(angle)
  sine[k]=Math.sin(angle)
 }
 // Symmetric Hann window with its mean-square correction for Parseval.
 const window=new Float64Array(size)
 let windowEnergy=0
 for(let i=0;i<size;i++){window[i]=.5-.5*Math.cos(2*Math.PI*i/(size-1));windowEnergy+=window[i]**2}
 return {reverse,cosine,sine,window,windowEnergy}
}
function transform(real,imag,{cosine,sine}){
 const size=real.length
 for(let len=2;len<=size;len*=2){
  const half=len/2,stride=size/len
  for(let base=0;base<size;base+=len)for(let k=0;k<half;k++){
   const j=base+k,l=j+half,w=k*stride
   const x=real[l]*cosine[w]-imag[l]*sine[w]
   const y=real[l]*sine[w]+imag[l]*cosine[w]
   real[l]=real[j]-x
   imag[l]=imag[j]-y
   real[j]+=x
   imag[j]+=y
  }
 }
}
function setup(channels,sampleRate,options={}){
 const {fps=60,fftSize=2048,signal,maxBytes=256*1024*1024}=options
 if(!Array.isArray(channels)||!channels.length||channels.some(c=>!(c instanceof Float32Array)&&!(c instanceof Float64Array)))throw TypeError('Expected PCM channels as float arrays')
 if(!Number.isFinite(sampleRate)||sampleRate<=0||!Number.isFinite(fps)||fps<=0||fps>sampleRate)throw RangeError('Invalid sample rate or frame rate')
 if(!Number.isInteger(fftSize)||fftSize<256||fftSize>8192||(fftSize&(fftSize-1)))throw RangeError('FFT size must be a power of two from 256 to 8192')
 if(!Number.isFinite(maxBytes)||maxBytes<0)throw RangeError('Invalid analysis memory budget')
 const samples=channels[0].length
 if(channels.some(c=>c.length!==samples))throw RangeError('PCM channel lengths must match')
 failIfAborted(signal)
 const duration=samples/sampleRate
 const frames=Math.ceil(duration*fps)
 const binCount=fftSize/2+1,binHz=sampleRate/fftSize,nyquist=sampleRate/2
 const outputBytes=frames*(8*Float32Array.BYTES_PER_ELEMENT+binCount)
 if(!Number.isSafeInteger(outputBytes)||outputBytes>maxBytes)throw RangeError('Audio analysis exceeds memory budget; choose a smaller FFT size or a shorter track')
 const levels=new Float32Array(frames*8)
 const bins=new Uint8Array(frames*binCount)
 const fft=fftPlan(fftSize),real=new Float64Array(fftSize),imag=new Float64Array(fftSize)
 const powers=new Float64Array(binCount)
 const count=channels.length
 // The fractional frequency overlap of each bin with a band makes arbitrary
 // limits continuous, including the DC and Nyquist half-width endpoint bins.
 function range(lo,hi){
  if(!Number.isFinite(lo)||!Number.isFinite(hi)||lo>=hi)return null
  lo=clamp(lo,0,nyquist);hi=clamp(hi,0,nyquist)
  if(lo>=hi)return null
  return {lo,hi,first:Math.max(0,Math.floor(lo/binHz+.5)),last:Math.min(binCount-1,Math.floor(hi/binHz+.5))}
 }
 function overlap(index,lo,hi){
  const left=Math.max(0,(index-.5)*binHz),right=Math.min(nyquist,(index+.5)*binHz)
  return Math.max(0,Math.min(right,hi)-Math.max(left,lo))/(right-left)
 }
 const fixed=FREQUENCY_BANDS.map(([lo,hi])=>range(lo,hi))
 function sumBand(r,values){
  if(!r)return 0
  let sum=0
  for(let i=r.first;i<=r.last;i++)sum+=values[i]*overlap(i,r.lo,r.hi)
  return sum
 }
 function process(frame){
  failIfAborted(signal)
  // Bin centred on the frame's midpoint; padded with zero at track edges.
  const start=Math.min(samples,Math.round(frame*sampleRate/fps))
  const end=Math.min(samples,Math.max(start+1,Math.round((frame+1)*sampleRate/fps)))
  const center=Math.round((start+end)/2),offset=center-fftSize/2
  powers.fill(0)
  let rms=0
  for(const pcm of channels){
   for(let i=start;i<end;i++)rms+=pcm[i]**2
   imag.fill(0)
   for(let i=0;i<fftSize;i++){
    const j=offset+i
    real[fft.reverse[i]]=j>=0&&j<samples?pcm[j]*fft.window[i]:0
   }
   transform(real,imag,fft)
   // One-sided FFT power, averaged over channels rather than averaging PCM,
   // so opposite-phase stereo signals retain their true spectral energy.
   const scale=1/(count*fftSize*fft.windowEnergy)
   for(let k=0;k<binCount;k++){
    const factor=k===0||k===binCount-1?1:2
    powers[k]+=factor*scale*(real[k]**2+imag[k]**2)
   }
  }
  const i=frame*8,volume=end>start?normalized(RMS_GAIN*Math.sqrt(rms/(count*(end-start)))):0
  const bands=fixed.map(r=>normalized(SPECTRAL_GAIN*Math.sqrt(sumBand(r,powers))))
  for(let j=0;j<LEGACY_ORDER.length;j++){let band=LEGACY_ORDER[j];levels[i+j]=band<0?volume:bands[band]}
  const base=frame*binCount
  for(let k=0;k<binCount;k++)bins[base+k]=Math.round(255*normalized(SPECTRAL_GAIN*Math.sqrt(powers[k])))
 }
 const noLevels=new Float32Array(8),noBins=new Uint8Array(binCount)
 function frameAt(time){return Number.isFinite(time)&&time>=0&&time<duration?Math.min(frames-1,Math.floor(time*fps)):-1}
 function levelsAt(time){
  const frame=frameAt(time)
  return frame<0?noLevels:levels.subarray(frame*8,(frame+1)*8)
 }
 function binsAt(time){
  const frame=frameAt(time)
  return frame<0?noBins:bins.subarray(frame*binCount,(frame+1)*binCount)
 }
 function bandAt(time,lo,hi){
  const r=range(lo,hi)
  if(!r)return 0
  // Compact spectral bins retain normalized amplitudes; summing squared
  // values recovers an approximate power integral without a second huge cache.
  const value=binsAt(time)
  let energy=0
  for(let i=r.first;i<=r.last;i++)energy+=(value[i]/255)**2*overlap(i,r.lo,r.hi)
  return normalized(Math.sqrt(energy))
 }
 function waveformAt(time,points=128,winMs=30,channel=-1){
  if(!Number.isSafeInteger(points)||points<1||points>65536||!Number.isFinite(winMs)||winMs<=0||
     !Number.isInteger(channel)||channel<-1||channel>=count)throw RangeError('Invalid waveform window or channel')
  const result=new Float32Array(points)
  if(!Number.isFinite(time)||time<0||time>=duration)return result
  const width=winMs*.001*sampleRate
  // Individual channels can be requested; by default provide the mixed mono
  // waveform for display, linearly interpolated and padded outside the track.
  const selected=channel<0?channels:[channels[channel]]
  for(let i=0;i<points;i++){
   const pos=time*sampleRate+((i+.5)/points-.5)*width
   const a=Math.floor(pos),f=pos-a
   let value=0
   for(const pcm of selected)value+=(pcm[a]||0)*(1-f)+(pcm[a+1]||0)*f
   result[i]=clamp(value/selected.length,-1,1)
  }
  return result
 }
 const result={frames,levels,bins,levelsAt,binsAt,bandAt,waveformAt,sampleRate,binHz,binCount,fps,fftSize,duration}
 return {frames,process,result}
}
export function analyzeAudio(channels,sampleRate,options={}){
 const analysis=setup(channels,sampleRate,options)
 for(let i=0;i<analysis.frames;i++)analysis.process(i)
 return analysis.result
}
export async function analyzeAudioAsync(channels,sampleRate,options={}){
 const {signal,yieldEvery=30}=options
 if(!Number.isSafeInteger(yieldEvery)||yieldEvery<1)throw RangeError('Invalid yield interval')
 const analysis=setup(channels,sampleRate,options)
 for(let i=0;i<analysis.frames;i++){
  analysis.process(i)
  if((i+1)%yieldEvery===0&&i+1<analysis.frames){
   await new Promise(resolve=>setTimeout(resolve,0))
   failIfAborted(signal)
  }
 }
 return analysis.result
}
