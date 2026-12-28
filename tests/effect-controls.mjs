import test from 'node:test'
import assert from 'node:assert/strict'
import {evaluateEffect} from '../src/animation.js'
import {effectNeedsMix,hasEffectControls,mixEffect,blendEffect} from '../src/effects.js'
import {graphRenderProject} from '../src/graph-renderer.js'
import {layer} from '../engine.js'

test('keyframed strength plus frame audio is deterministic, bounded and non-mutating',()=>{
 const fx={name:'Bloom',value:25,band:2,response:50,keys:[{time:0,value:20,ease:'Linear'},{time:2,value:60,ease:'Linear'}]}
 const before=JSON.stringify(fx)
 assert.equal(evaluateEffect(fx,1,[.1,.5]).value,65)
 assert.equal(evaluateEffect(fx,2,[.1,1]).value,100)
 assert.equal(evaluateEffect(fx,1,[.1,.5]).value,65)
 assert.equal(JSON.stringify(fx),before)
 const plain={name:'VHS',value:12};assert.equal(evaluateEffect(plain,1,[1]),plain)
})
test('controls select graph evaluation only when present and preserve normal default identity',()=>{
 assert.equal(hasEffectControls({value:50}),false)
 for(const field of ['mix','blend','maskFrom','band','response','keys'])assert.equal(hasEffectControls({[field]:0}),true)
 assert.equal(effectNeedsMix({mix:100,blend:'source-over'}),false)
 assert.equal(effectNeedsMix({mix:50}),true);assert.equal(effectNeedsMix({maskFrom:'m'}),true);assert.equal(effectNeedsMix({blend:'screen'}),true)
 const p={layers:[layer('type','#fff',{fx:[{name:'Bloom',value:30,mix:50}]})]}
 const out=graphRenderProject(p);assert.ok(out.layers[0].id);assert.ok(out.layers[0].fx[0].id);assert.equal(p.layers[0].id,undefined)
})

// A one-pixel, premultiplied Canvas 2D reference for the exact operations
// of the mix helper. This exercises alpha masks rather than RGB luminance.
function pixelCanvas(pixel){
 const canvas={width:1,height:1,pixel:[...pixel]},stack=[]
 const c={globalAlpha:1,globalCompositeOperation:'source-over',fillStyle:'#fff',save(){stack.push([this.globalAlpha,this.globalCompositeOperation,this.fillStyle])},restore(){[this.globalAlpha,this.globalCompositeOperation,this.fillStyle]=stack.pop()},clearRect(){canvas.pixel=[0,0,0,0]},drawImage(src){const s=src.pixel.map(x=>x*this.globalAlpha),d=canvas.pixel
 const op=this.globalCompositeOperation
 if(op==='destination-out')canvas.pixel=d.map(x=>x*(1-s[3]))
 else if(op==='destination-in')canvas.pixel=d.map(x=>x*s[3])
 else if(op==='lighter')canvas.pixel=d.map((x,i)=>Math.min(1,x+s[i]))
 else if(op==='source-over')canvas.pixel=d.map((x,i)=>s[i]+x*(1-s[3]))
 else throw Error(op)},fillRect(){this.drawImage({pixel:[1,1,1,1]})}}
 canvas.getContext=()=>c;return canvas
}
test('mix crossfades premultiplied pixels and mask alpha preserves untouched areas',()=>{
 const opaque=[1,0,0,1],transparent=[0,0,0,0]
 for(const alpha of [0,.5,1]){
  const a=pixelCanvas(opaque),b=pixelCanvas(transparent),m=pixelCanvas([0,0,0,alpha])
  mixEffect(a,b,.5,m)
  assert.deepEqual(a.pixel,[1-alpha*.5,0,0,1-alpha*.5])
 }
 const a=pixelCanvas(opaque),b=pixelCanvas([0,0,1,1]);mixEffect(a,b,.5)
 assert.deepEqual(a.pixel,[.5,0,.5,1])
 const al=pixelCanvas(opaque),bl=pixelCanvas([0,0,1,1]),dest=pixelCanvas(transparent);blendEffect(dest,al,bl,'source-over');assert.deepEqual(dest.pixel,bl.pixel)
})
