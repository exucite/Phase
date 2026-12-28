import test from 'node:test'
import assert from 'node:assert/strict'
import {connectTyped,disconnectTyped,validateTyped,pruneTyped,compositionOpacity} from '../src/typed-ports.js'
import {evaluate} from '../src/animation.js'
import {layer} from '../engine.js'
const base=()=>({layers:[layer('type','#123456',{id:'a',x:10,y:15,scale:35,angle:50,band:2,keys:{x:[{time:0,value:10,ease:'Linear'},{time:2,value:40,ease:'Linear'}]}}),layer('type','#abcdef',{id:'b',band:1}),layer('type','#ffffff',{id:'c',target:'opacity',response:100,opacity:50})]})
test('typed routes resolve source animation and transitive control links',()=>{
 const p=base();assert.ok(connectTyped(p,'color','a','b'));assert.ok(connectTyped(p,'color','b','c'));assert.ok(connectTyped(p,'vector','a','b'));assert.ok(connectTyped(p,'geometry','a','b'))
 const before=JSON.stringify(p),[a,b,c]=evaluate(p,1)
 assert.equal(c.color,a.color);assert.deepEqual([b.x,b.y,b.scale,b.angle],[25,15,35,50]);assert.equal(JSON.stringify(p),before)
})
test('invalid links and mixed-type cycles are rejected atomically; pruning removes dangling links',()=>{
 const p=base();assert.ok(connectTyped(p,'color','a','b'));assert.ok(connectTyped(p,'vector','b','c'))
 assert.equal(connectTyped(p,'geometry','c','a'),false);assert.equal(connectTyped(p,'trigger','b','b'),false);assert.equal(connectTyped(p,'trigger','missing','c'),false)
 assert.equal(p.layers[0].geometryFrom,undefined);p.layers[0].triggerFrom='missing';assert.throws(()=>validateTyped(p));pruneTyped(p);assert.ok(validateTyped(p));assert.equal(p.layers[0].triggerFrom,undefined);assert.ok(disconnectTyped(p,'color','b'));assert.equal(p.layers[1].colorFrom,undefined)
})
test('trigger gates final opacity including audio opacity modulation without changing hidden or masks',()=>{
 const p=base();p.layers[0].audioFrom='b';assert.ok(connectTyped(p,'trigger','a','c'));p.layers[2].mask='b'
 const low=evaluate(p,1,[.5,.9])[2],high=evaluate(p,1,[.8,.1])[2]
 assert.equal(compositionOpacity(low,[.5,.9]),0);assert.equal(compositionOpacity(high,[.8,.1]),1);assert.equal(low.mask,'b');assert.equal(low.hidden,undefined)
 assert.deepEqual(evaluate(p,1,[.8,.1]),evaluate(p,1,[.8,.1]))
})

test('all temporal operators select deterministic historical samples and zero strength is identity',async()=>{
 const {temporalEffect}=await import('../src/graph-renderer.js')
 for(const name of ['Echo','Trails','Motion Blur','Frame Delay']){
  const run=value=>{
   const times=[],operations=[]
   const c={save(){},restore(){},clearRect(){operations.push('clear')},drawImage(){operations.push([this.globalCompositeOperation,this.globalAlpha])}}
   temporalEffect(c,{name,value},1,128,72,t=>{times.push(t);return {canvas:{},release(){operations.push('release')}}})
   return {times,operations}
  }
  assert.deepEqual(run(0),{times:[],operations:[]})
  const a=run(75);assert.deepEqual(a,run(75));assert.ok(a.times.length>=1&&a.times.every(t=>t<1&&t>=0));assert.equal(a.operations.filter(x=>x==='release').length,a.times.length)
  assert.equal(a.operations.includes('clear'),name==='Frame Delay')
 }
})

test('scratch pool trims sparse depth slots after historical rendering',async t=>{
 const {surfaces}=await import('../src/surfaces.js')
 const prev=globalThis.document
 globalThis.document={createElement(){const el={width:64,height:32};el.getContext=()=>({canvas:el});return el}}
 t.after(()=>{if(prev===undefined)delete globalThis.document;else globalThis.document=prev})
 const pool=surfaces(),root=pool.get(0,64,32),history=pool.get(2,64,32)
 assert.doesNotThrow(()=>pool.trim(1));assert.equal(history.canvas.width,0);assert.equal(root.canvas.width,64)
 pool.trim();assert.equal(root.canvas.width,0)
})
