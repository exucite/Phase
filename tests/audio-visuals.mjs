import test from 'node:test'
import assert from 'node:assert/strict'
import {frequencyAt,frequencyRatio,nyquist,spectrumBars,waveformEnvelope,drawAudioGenerator} from '../src/audio-visuals.js'

test('frequency mapping round trips and clamps at Nyquist',()=>{
 const max=24000
 for(const f of [0,20,60,200,1000,8000,max])assert.ok(Math.abs(frequencyAt(frequencyRatio(f,max),max)-f)<1e-8)
 assert.equal(frequencyRatio(-5,max),0)
 assert.equal(frequencyRatio(99999,max),1)
 assert.equal(nyquist({sampleRate:32000}),16000)
})
test('real spectrum data selects measured bins, not fabricated bars',()=>{
 const bins=new Uint8Array(64);bins[8]=255
 const values=spectrumBars({bins,binHz:100,sampleRate:12800},48)
 assert.ok(values.some(x=>x===1))
 assert.ok(values.some(x=>x===0))
 assert.ok(values.every(x=>Number.isFinite(x)&&x>=0&&x<=1))
 assert.ok(spectrumBars({bins:new Uint8Array(32),binHz:100,sampleRate:6400},20).every(x=>x===0))
})
test('waveform envelope preserves transients under decimation',()=>{
 const samples=new Float32Array(400)
 samples[31]=.87;samples[32]=-.94
 const result=waveformEnvelope(samples,4)
 assert.ok(result[0][0]<-.93&&result[0][1]>.86)
 assert.equal(result.length,4)
 assert.deepEqual(result[1],[0,0])
})
test('generator consumes actual waveform and spectrum, fallback only without data',()=>{
 const commands=[]
 const c={fillRect:(...a)=>commands.push(a),moveTo:(...a)=>commands.push(a),lineTo:(...a)=>commands.push(a),beginPath(){},stroke(){}}
 assert.equal(drawAudioGenerator(c,{kind:'waveform'},1,null),false)
 assert.equal(drawAudioGenerator(c,{kind:'waveform'},1,{waveform:new Float32Array([0,1,-1,0])}),true)
 assert.ok(commands.some(a=>a[1]===-400)&&commands.some(a=>a[1]===400))
 commands.length=0
 assert.equal(drawAudioGenerator(c,{kind:'oscilloscope'},1,{waveform:new Float32Array([0,1,-1,0])}),true)
 assert.ok(commands.some(a=>a[0]===400&&a[1]===400))
 commands.length=0
 assert.equal(drawAudioGenerator(c,{kind:'bars'},1,{bins:new Uint8Array(32),binHz:100,sampleRate:6400}),true)
 assert.equal(commands.length,0)
 const bins=new Uint8Array(32);bins[4]=255
 assert.equal(drawAudioGenerator(c,{kind:'spectrum'},1,{bins,binHz:100,sampleRate:6400}),true)
 assert.ok(commands.length>0&&commands.every(a=>a.at(-1)>0))
})
