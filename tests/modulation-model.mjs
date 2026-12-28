import test from 'node:test'
import assert from 'node:assert/strict'
import {migrate,history,defaultModulation,modulationSources,modulationParameters,modulationRanges,maxControlEvents} from '../src/project.js'
import {layer,templates} from '../src/templates.js'
import {cloneLayer,createGroup} from '../src/node-graph.js'
import {captureGroup,instantiateGroup} from '../src/group-presets.js'

const fx={id:'a1',name:'Bloom',value:42}
const scene=()=>migrate({layers:[layer('wave','#ffffff',{id:'a',fx:[structuredClone(fx)]}),layer('flow','#ffffff',{id:'b'})]})
const pointer=(time,x=.5,y=.7)=>({time,type:'pointer',x,y})
const key=(time,down=true)=>({time,type:'keyboard',key:'Space',down})

test('all 14 modulation sources normalize, keeping actual units per parameter',()=>{
 for(const source of modulationSources){
  const p=scene()
  p.layers[0].modulations=Object.fromEntries(Object.keys(modulationParameters).map(param=>[param,{source}]))
  p.layers[0].fx[0].modulation={source}
  const restored=migrate(p)
  for(const param of Object.keys(modulationParameters)){
   assert.deepEqual(restored.layers[0].modulations[param],defaultModulation(param,source))
   assert.deepEqual([restored.layers[0].modulations[param].min,restored.layers[0].modulations[param].max],modulationRanges[param])
  }
  assert.deepEqual(restored.layers[0].fx[0].modulation,defaultModulation('strength',source))
 }
 assert.equal(modulationSources.length,14)
 assert.throws(()=>defaultModulation('unknown'))
 assert.throws(()=>defaultModulation('angle','unsupported'))
})

test('valid modulation settings and deterministic control timeline survive JSON and undo',()=>{
 const p=scene(),h=history()
 h.record(p)
 p.layers[0].modulations={angle:{...defaultModulation('angle','range'),low:20,high:120,attack:15,release:350,smoothing:30,min:-90,max:45,invert:true},x:{...defaultModulation('x','pointer'),axis:'y'}}
 p.layers[0].fx[0].modulation={...defaultModulation('strength','beat'),division:16,min:10,max:75}
 p.controlEvents=[pointer(0),key(0),pointer(.5,.2,.4),key(.5,false),pointer(1,1,0)]
 const before=JSON.stringify(p)
 const restored=migrate(JSON.parse(before))
 assert.deepEqual(restored,p)
 assert.equal(JSON.stringify(p),before)
 h.record(restored);assert.equal(h.step(false).controlEvents,undefined);assert.deepEqual(h.step(true),restored)
})

test('reject malformed modulation maps, sources and parameter values before import',()=>{
 for(const invalid of [[],{bogus:{source:'band'}},{angle:null},{power:{source:'missing'}},{power:{source:'band',band:0}},{power:{source:'range',low:300,high:30}},
  {power:{source:'band',sensitivity:101}},{power:{source:'band',attack:-1}},{power:{source:'band',release:Infinity}},{power:{source:'band',smoothing:NaN}},
  {angle:{source:'sine',min:-181}},{scale:{source:'sine',min:0}},{opacity:{source:'timer',max:101}},{x:{source:'random',min:80,max:20}},
  {power:{source:'noise',invert:1}},{power:{source:'beat',division:3}},{speed:{source:'saw',rate:0}},{y:{source:'pointer',axis:'z'}},
  {power:{source:'keyboard',key:''}},{response:{source:'band',unknown:true}},{strength:{source:'band'}}]){
  const p=scene();p.layers[0].modulations=invalid
  assert.throws(()=>migrate(p),JSON.stringify(invalid))
 }
 const p=scene();p.layers[0].fx[0].modulation={source:'band',max:101};assert.throws(()=>migrate(p))
})

test('control events reject invalid type, coordinates, keys, time and oversized recordings',()=>{
 for(const invalid of [[pointer(1),key(0)],[pointer(-1)],[pointer(Infinity)],[pointer(0,-.01)],[pointer(0,0,1.01)],
  [{time:0,type:'keyboard',key:'',down:true}],[{time:0,type:'keyboard',key:'A',down:1}],[{time:0,type:'mouse',value:1}],
  [{...pointer(0),key:'A'}],{}]){
  const p=scene();p.controlEvents=invalid;assert.throws(()=>migrate(p))
 }
 const p=scene();p.controlEvents=Array.from({length:maxControlEvents+1},(_,i)=>pointer(i));assert.throws(()=>migrate(p))
})

test('legacy projects stay unmodulated and layer/group reuse preserves bindings without aliasing',()=>{
 const p=scene()
 for(const template of templates){const migrated=migrate(template);assert.equal(migrated.controlEvents,undefined);assert.ok(migrated.layers.every(l=>l.modulations===undefined))}
 p.layers[0].modulations={scale:defaultModulation('scale','noise')}
 p.layers[0].fx[0].modulation=defaultModulation('strength','hihat')
 const copy=cloneLayer(p,'a');assert.deepEqual(copy.modulations,p.layers[0].modulations);assert.deepEqual(copy.fx[0].modulation,p.layers[0].fx[0].modulation)
 copy.modulations.scale.rate=2;assert.equal(p.layers[0].modulations.scale.rate,1)
 const group=createGroup(p,'Modulated',['a','a1'])
 const preset=captureGroup(p,group.id)
 const result=instantiateGroup(p,preset,'b')
 assert.deepEqual(result.project.layers.at(-1).modulations,p.layers[0].modulations)
 assert.deepEqual(result.project.layers.at(-1).fx[0].modulation,p.layers[0].fx[0].modulation)
 assert.doesNotThrow(()=>migrate(result.project))
})
