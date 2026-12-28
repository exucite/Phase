// Analysis over the legacy 60 Hz energy order:
// Bass, Volume, High, SubBass, LowMid, Mid, HighMid, Presence.
const clamp=(v,min=0,max=1)=>Math.max(min,Math.min(max,v))
const mod=(v,n)=>((v%n)+n)%n
const energy=(frame,j)=>{const v=frame?.[j];return Number.isFinite(v)?Math.max(0,v):0}
const validBpm=b=>Number.isFinite(b)&&b>=30&&b<=300

/** Positive multiband energy changes, locally adaptive peak picking, and
 * approximate beat grid. Drum classes are broad-band heuristics, not source
 * separation or learned instrument recognition. All event times are seconds.
 */
export function analyzeRhythm(frames,fps=60){
 if(!Number.isFinite(fps)||fps<=0)throw RangeError('Rhythm frame rate must be positive')
 const n=frames.length, duration=n/fps
 const res={bpm:null,confidence:0,phase:0,onsets:[],beats:[],kick:[],snare:[],hihat:[],duration}
 if(n<2)return res
 const flux=new Float64Array(n), prefix=new Float64Array(n+1)
 let peak=0
 const weights=[.23,.25,.13,.11,.08,.08,.06,.06]
 // Use energy variation instead of PCM; a constant loud tone is not a beat.
 for(let i=0;i<n;i++){
  let value=0
  for(let j=0;j<8;j++)value+=Math.max(0,energy(frames[i],j)-energy(frames[i-1],j))*weights[j]
  flux[i]=value;peak=Math.max(peak,value);prefix[i+1]=prefix[i]+value
 }
 if(peak<.0005)return res
 const window=Math.max(2,Math.round(fps*.32)), spacing=Math.max(1,Math.round(fps*.065))
 const events=[]
 for(let i=0;i<n;i++){
  const a=Math.max(0,i-window),b=Math.min(n,i+window+1)
  const average=(prefix[b]-prefix[a])/(b-a)
  const threshold=Math.max(.0005,peak*.035,average*2.4)
  const v=flux[i]
  if(v<threshold||v<(flux[i-1]??0)||v<=(flux[i+1]??0))continue
  const last=events.at(-1),event={i,v}
  if(last&&i-last.i<spacing){if(v>last.v)events[events.length-1]=event}
  else events.push(event)
 }
 for(const evt of events){
  const {i}=evt,t=i/fps
  res.onsets.push(t)
  // Positive band changes within the onset window are more useful than
  // absolute levels (which often contain a sustained chord or bassline).
  const band=Array.from({length:8},(_,j)=>{
   let x=0
   for(let k=i;k<Math.min(n,i+2);k++)x=Math.max(x,energy(frames[k],j)-energy(frames[i-1],j))
   return x
  })
  const low=band[0]+band[3],mid=.6*band[4]+band[5]+band[6],high=band[2]+band[7]
  const sum=low+mid+high
  if(sum>.001){
   if(low/sum>=.42&&low>=.008)res.kick.push(t)
   if(mid/sum>=.4&&mid>=.008)res.snare.push(t)
   if(high/sum>=.43&&high>=.008)res.hihat.push(t)
  }
 }
 // An isolated transient or only one interval cannot establish periodicity.
 // Limit tempo fitting to the first 120 s but retain onsets for the whole clip.
 const fit=events.filter(e=>e.i/fps<120)
 if(fit.length<4||duration<3)return res
 const gaps=[]
 for(let i=1;i<fit.length;i++)gaps.push(fit[i].i-fit[i-1].i)
 let best=null
 for(let lag=Math.ceil(fps*60/300);lag<=Math.floor(fps*60/30);lag++){
  let aligned=0,direct=0,cx=0,cy=0,weight=0
  const tolerance=Math.max(1.1,lag*.075)
  for(const gap of gaps){
   const k=Math.round(gap/lag)
   if(k<1||k>8)continue
   const match=clamp(1-Math.abs(gap-k*lag)/tolerance)
   aligned+=match; if(k===1)direct+=match
  }
  for(const evt of fit){
   const a=evt.i/lag*2*Math.PI,w=Math.sqrt(evt.v)
   cx+=Math.cos(a)*w;cy+=Math.sin(a)*w;weight+=w
  }
  const coherence=Math.hypot(cx,cy)/(weight||1)
  const score=(.64*aligned+.36*direct)/gaps.length*(.7+.3*coherence)
  if(!best||score>best.score+.00001)best={lag,score}
 }
 if(!best||best.score<.43)return res
 // Refine from near-integer intervals to support non-integer frame periods.
 let sum=0,count=0
 for(const gap of gaps){
  const k=Math.round(gap/best.lag)
  if(k>=1&&k<=8&&Math.abs(gap-k*best.lag)<=Math.max(1.1,best.lag*.075)){sum+=gap;count+=k}
 }
 const periodFrames=count?sum/count:best.lag,period=periodFrames/fps
 const bpm=60/period
 if(!validBpm(bpm))return res
 let cx=0,cy=0,wSum=0
 for(const evt of fit){
  const a=evt.i/periodFrames*2*Math.PI,w=Math.sqrt(evt.v)
  cx+=Math.cos(a)*w;cy+=Math.sin(a)*w;wSum+=w
 }
 let phase=mod(Math.atan2(cy,cx)/(2*Math.PI)*period,period)
 if(phase<1e-8||period-phase<1e-8)phase=0
 const phaseCoherence=Math.hypot(cx,cy)/(wSum||1)
 // A heuristic confidence score; not a calibrated probability.
 res.confidence=clamp(best.score*(.65+.35*phaseCoherence)*Math.min(1,gaps.length/6))
 res.bpm=Math.round(bpm*10)/10;res.phase=phase
 const exactPeriod=60/res.bpm
 for(let i=0;phase+i*exactPeriod<duration;i++)res.beats.push(phase+i*exactPeriod)
 return res
}

// Compatibility: scalar auto BPM used by the current UI.
export function estimate(levels){
 const {bpm}=analyzeRhythm(levels)
 return bpm==null?null:Math.round(bpm)
}
function recentEvent(events,t,decay){
 let l=0,r=events?.length??0
 while(l<r){const m=(l+r)>>1;if(events[m]<=t+1e-9)l=m+1;else r=m}
 return l?clamp(1-(t-events[l-1])/decay):0
}
/** Stateless clock and instrument/event envelopes: identical time and override
 * produce identical modulation in preview and export. Manual BPM anchors the
 * grid to project time zero, even if the source contains no detected tempo.
 */
export function rhythmAt(result,time,bpmOverride){
 const t=Number.isFinite(time)?Math.max(0,time):0
 const manual=validBpm(bpmOverride),bpm=manual?bpmOverride:validBpm(result?.bpm)?result.bpm:null
 const phase=manual?0:(result?.phase||0),period=bpm?60/bpm:0
 const beat=period?Math.floor((t-phase)/period+1e-9):-1
 const bar=period?Math.floor(beat/4):-1
 const beatPhase=period?mod((t-phase)/period+1e-9,1):0
 const envelope=division=>{
  if(!period||t+1e-9<phase)return 0
  const step=period*4/division,pos=mod(t-phase+1e-9,step)
  return clamp(1-pos/Math.min(.10,step*.45))
 }
 const quarter=envelope(4)
 return {bpm,confidence:manual?1:result?.confidence||0,manual,beat,bar,beatPhase,
  barPhase:period?mod((t-phase)/(period*4)+1e-9,1):0,
  pulse:quarter,half:envelope(2),quarter,eighth:envelope(8),sixteenth:envelope(16),
  onset:recentEvent(result?.onsets,t,.09),kick:recentEvent(result?.kick,t,.12),
  snare:recentEvent(result?.snare,t,.10),hihat:recentEvent(result?.hihat,t,.065)}
}
export function quantize(t,bpm,division){
 if(!division)return t
 const step=60/bpm*4/division
 return Math.round(t/step)*step
}
export function tapTempo(){
 let times=[]
 return now=>{
  if(now-times.at(-1)>2000)times=[]
  times.push(now)
  if(times.length>8)times.shift()
  if(times.length<2)return null
  return Math.max(30,Math.min(300,Math.round(60000*(times.length-1)/(now-times[0]))))
 }
}
