import test from 'node:test'
import assert from 'node:assert/strict'
import {migrate,history} from '../src/project.js'
import {layer,templates} from '../src/templates.js'
import {defaultBezier,keyRange,normalizeKey,validateKeyTrack,upsertKey,moveKey,deleteKey,setKeyEase,validateLoop} from '../src/keyframes.js'
import {cloneLayer,createGroup} from '../src/node-graph.js'
import {captureGroup,instantiateGroup} from '../src/group-presets.js'

const key=(time,value,ease='Linear',bezier)=>({time,value,ease,...(bezier===undefined?{}:{bezier})})
const scene=()=>migrate({layers:[layer('wave','#ffffff',{id:'a',fx:[{id:'a1',name:'Bloom',value:42}]}),layer('flow','#ffffff',{id:'b'})]})

test('timeline edits are sorted, exact replacement and collision rejection are atomic',()=>{
 const keys=[]
 assert.ok(upsertKey(keys,key(2,65),'power'))
 assert.ok(upsertKey(keys,key(0,20),'power'))
 assert.ok(upsertKey(keys,key(1,40),'power'))
 assert.ok(upsertKey(keys,key(1,50,'Bounce'),'power'))
 assert.deepEqual(keys,[key(0,20),key(1,50,'Bounce'),key(2,65)])
 const before=JSON.stringify(keys)
 assert.equal(moveKey(keys,0,1,25,'power'),false)
 assert.equal(moveKey(keys,0,-1),false)
 assert.equal(moveKey(keys,0,.5,101,'power'),false)
 assert.equal(upsertKey(keys,key(3,NaN)),false)
 assert.equal(moveKey(keys,9,.5),false)
 assert.equal(deleteKey(keys,-1),false)
 assert.equal(JSON.stringify(keys),before)
 assert.ok(moveKey(keys,0,1.5,35,keyRange('power')))
 assert.deepEqual(keys,[key(1,50,'Bounce'),key(1.5,35),key(2,65)])
 assert.ok(deleteKey(keys,1))
 assert.deepEqual(keys,[key(1,50,'Bounce'),key(2,65)])
})

test('Cubic Bézier accepts bounded overshoot, clones and defaults, rejects bad handles',()=>{
 const keys=[key(0,0),key(1,100)]
 assert.ok(setKeyEase(keys,0,'Cubic Bézier'))
 assert.deepEqual(keys[0].bezier,defaultBezier)
 const custom=[.1,-1,.8,2.5]
 assert.ok(setKeyEase(keys,0,'Cubic Bézier',custom))
 custom[1]=99;assert.equal(keys[0].bezier[1],-1)
 const before=JSON.stringify(keys)
 for(const b of [[-.1,0,1,1],[0,-2.1,1,1],[0,0,1.1,1],[0,0,1,3.01],[0,,1,1],null,[],[0,NaN,1,1]]){
  assert.equal(setKeyEase(keys,0,'Cubic Bézier',b),false)
  assert.throws(()=>normalizeKey(key(0,0,'Cubic Bézier',b)))
 }
 assert.equal(JSON.stringify(keys),before)
 assert.ok(setKeyEase(keys,0,'Hold'))
 assert.equal(keys[0].bezier,undefined)
 assert.throws(()=>validateKeyTrack([key(0,0),key(0,1)]))
 assert.throws(()=>validateKeyTrack([,key(1,1)]))
})

test('all layer/effect tracks and loop metadata round trip, undo and presets preserve copies',()=>{
 const p=scene(),h=history();h.record(p)
 p.layers[0].keys={angle:[key(0,-45,'Cubic Bézier'),key(1,90)],scale:[key(0,100),key(1,250)]}
 p.layers[0].fx[0].keys=[key(0,10,'Cubic Bézier',[.1,0,.2,1.5]),key(1,80)]
 p.layers[0].fx[0].parameterKeys={mix:[key(0,20,'Cubic Bézier'),key(1,90)],response:[key(0,0),key(1,75,'Hold')]}
 p.loop={enabled:true,start:.25,end:3.25,blend:.5}
 const restored=migrate(p)
 assert.deepEqual(restored.layers[0].keys.angle[0].bezier,defaultBezier)
 assert.deepEqual(restored.layers[0].fx[0].parameterKeys.mix[0].bezier,defaultBezier)
 assert.equal(p.layers[0].keys.angle[0].bezier,undefined)
 assert.deepEqual(migrate(JSON.parse(JSON.stringify(restored))),restored)
 h.record(restored);assert.equal(h.step(false).loop,undefined);assert.deepEqual(h.step(true),restored)
 const copy=cloneLayer(restored,'a')
 copy.keys.angle[0].bezier[0]=.8
 assert.equal(restored.layers[0].keys.angle[0].bezier[0],.25)
 const group=createGroup(restored,'Animated',['a','a1'])
 const instantiated=instantiateGroup(restored,captureGroup(restored,group.id),'b')
 assert.deepEqual(instantiated.project.layers.at(-1).fx[0].parameterKeys,restored.layers[0].fx[0].parameterKeys)
 assert.deepEqual(instantiated.project.loop,restored.loop)
})

test('reject malformed loop, effect track maps/values, malformed layer tracks and unknown eases',()=>{
 for(const loop of [{enabled:'yes',start:0,end:1,blend:0},{enabled:true,start:-1,end:1,blend:0},
  {enabled:true,start:1,end:1,blend:0},{enabled:false,start:0,end:2,blend:1.001},{enabled:true,start:0,end:Infinity,blend:0},{enabled:true,start:0,end:1,blend:-.1}]){
  const p=scene();p.loop=loop;assert.throws(()=>migrate(p));assert.throws(()=>validateLoop(loop))
 }
 assert.doesNotThrow(()=>validateLoop({enabled:false,start:0,end:2,blend:1}))
 for(const track of [{value:[key(0,42)]},{unknown:[]},[],{mix:[key(0,101)]},{response:[key(0,-1)]},{mix:[key(0,5,'Nope')]}]){
  const p=scene();p.layers[0].fx[0].parameterKeys=track;assert.throws(()=>migrate(p))
 }
 for(const track of [[],{other:[]},{angle:[key(0,45,'Cubic Bézier',[.2,0,2,1])]}, {angle:[key(0,45),key(0,90)]}]){
  const p=scene();p.layers[0].keys=track;assert.throws(()=>migrate(p))
 }
})

test('legacy project key values and template shape are preserved',()=>{
 const p=scene(),legacy=key(0,450,'Elastic');p.layers[0].keys={angle:[legacy]}
 assert.deepEqual(migrate(p).layers[0].keys.angle,[legacy])
 for(const template of templates){const restored=migrate(template);assert.equal(restored.loop,undefined);assert.ok(restored.layers.every(l=>l.fx.every(f=>f.parameterKeys===undefined)))}
 assert.equal(keyRange('unknown'),null)
 assert.deepEqual(keyRange('angle'),[-180,180]);assert.deepEqual(keyRange('scale'),[1,300]);assert.deepEqual(keyRange('mix'),[0,100])
})
