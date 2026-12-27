import test from 'node:test'
import assert from 'node:assert/strict'
import {templates,layer} from '../engine.js'
import {history,migrate,move,canMask} from '../src/project.js'
test('all templates round-trip and retain unique IDs',()=>{
 assert.ok(templates.length>=18)
 for(const p of templates){
  const scene=migrate(p)
  assert.deepEqual(migrate(JSON.parse(JSON.stringify(scene))),scene)
  assert.equal(p.version,undefined)
 }
})
test('mask cycles and bad versions are rejected',()=>{
 const scene=migrate(templates[0])
 const [a,b,c]=scene.layers
 a.mask=b.id
 b.mask=c.id
 assert.equal(canMask(scene,c,a.id),false)
 c.mask=a.id
 assert.throws(()=>migrate(scene))
 assert.throws(()=>migrate({...scene,version:99}))
})
test('move and undo across layers, discard redo on edit',()=>{
 const p=migrate({layers:[layer('dust'),layer('flow','#ffffff',{fx:[{name:'CRT',value:42}]})]})
 const [a,b]=p.layers
 const h=history()
 h.record(p)
 assert.ok(move(p,b.fx[0].id,a.id))
 h.record(p)
 assert.equal(h.step(false).layers[0].fx.length,0)
 assert.deepEqual(h.step(true),p)
 h.step(false)
 h.record({...p,name:'edited'})
 assert.equal(h.redo,false)
})
import {sample,evaluate} from '../src/animation.js'
test('shared controls persist through JSON and keyframes seek in both directions',()=>{
 const p=migrate(templates[1])
 const [a,b]=p.layers
 b.audioFrom=b.numberFrom=a.id
 a.band=6
 a.response=28
 b.keys={scale:[{time:0,value:50,ease:'Linear'},{time:2,value:150,ease:'Hold'}]}
 const restored=migrate(JSON.parse(JSON.stringify(p)))
 assert.equal(evaluate(restored,3)[1].scale,150)
 const frame=evaluate(restored,1)[1]
 assert.equal(frame.scale,100)
 assert.equal(frame.band,6)
 assert.equal(frame.response,28)
 assert.equal(sample(b.keys.scale,0),50)
 assert.equal(b.response,60)
})
import {estimate,quantize,tapTempo} from '../src/tempo.js'
test('tempo, silent track and beat grid',()=>{
 const tap=tapTempo()
 assert.equal(tap(0),null)
 assert.equal(tap(500),120)
 assert.equal(estimate(Array.from({length:600},(_,i)=>[i%30===0?1:0,0])),120)
 assert.equal(estimate(Array.from({length:600},()=>[0,0])),null)
 assert.equal(quantize(.49,120,4),.5)
 assert.equal(quantize(.49,120,0),.49)
})
