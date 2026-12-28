import test from 'node:test'
import assert from 'node:assert/strict'
import {analyzeRhythm,rhythmAt,estimate} from '../src/tempo.js'
const zeros=()=>Array(8).fill(0)
function pulses(bpm,seconds=12,phase=0,fps=60){
 const frames=Array.from({length:fps*seconds},zeros)
 for(let t=phase;t<seconds;t+=60/bpm){
  const i=Math.round(t*fps)
  if(i<frames.length)frames[i]=[1,.8,0,.7,0,0,0,0]
 }
 return frames
}
test('detect periodic beat across tempo range and fractional-frame phase',()=>{
 for(const bpm of [45,73,120,175,240,290]){
  const data=analyzeRhythm(pulses(bpm,20,.17))
  assert.ok(Math.abs(data.bpm-bpm)<1.5,`expected ${bpm}: ${JSON.stringify({bpm:data.bpm,confidence:data.confidence})}`)
  assert.ok(data.confidence>.40)
  assert.ok(Math.abs(data.phase-.17)<.04 || Math.abs(data.phase-.17-60/bpm)<.04)
  assert.equal(data.kick.length,data.onsets.length)
  assert.ok(data.beats.length>10)
 }
 assert.equal(estimate(pulses(120)),120)
})
test('quiet, constant sustained energy and isolated impulse are not tempos',()=>{
 assert.equal(analyzeRhythm(Array.from({length:600},zeros)).bpm,null)
 const sustained=Array.from({length:600},()=>[.4,.2,.3,.2,.2,.2,.2,.2]);const r=analyzeRhythm(sustained)
 assert.equal(r.bpm,null);assert.ok(r.onsets.length<=1)
 const impulse=Array.from({length:600},zeros);impulse[100]=[1,1,1,1,1,1,1,1]
 assert.equal(analyzeRhythm(impulse).bpm,null)
})
test('heuristic drum events follow band changes, not invented stems',()=>{
 const frames=Array.from({length:600},zeros)
 for(let i=30;i<600;i+=90){
  frames[i]=[1,.8,0,1,0,0,0,0]
  frames[i+20]=[0,.8,0,0,.5,1,1,0]
  frames[i+40]=[0,.6,1,0,0,0,0,1]
 }
 const r=analyzeRhythm(frames)
 assert.ok(r.kick.includes(.5));assert.ok(r.snare.includes(50/60));assert.ok(r.hihat.includes(70/60))
 assert.ok(!r.snare.includes(.5));assert.ok(!r.kick.includes(70/60))
 const sample=rhythmAt(r,.5,120);assert.ok(sample.kick>.99);assert.equal(sample.snare,0)
})
test('manual tempo and subdivisions remain deterministic without music',()=>{
 const result=analyzeRhythm([])
 assert.equal(rhythmAt(result,.5).bpm,null)
 const x=rhythmAt(result,1,120);assert.equal(x.beat,2);assert.equal(x.bar,0);assert.ok(x.half>.99&&x.quarter>.99)
 const y=rhythmAt(result,1.25,120);assert.ok(y.eighth>.99&&y.sixteenth>.99);assert.equal(y.quarter,0)
 assert.ok(rhythmAt(result,1.125,120).sixteenth>.99)
 assert.deepEqual(rhythmAt(result,3.1875,99),rhythmAt(result,3.1875,99))
})
