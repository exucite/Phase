import test from 'node:test'
import assert from 'node:assert/strict'
import {renderer,layer} from '../engine.js'

function mock(t){
 const created=[]
 function canvas(){
  const el={width:64,height:32,pixels:[]},stack=[]
  const c={canvas:el,globalAlpha:1,globalCompositeOperation:'source-over',filter:'none',
   save(){stack.push([this.globalAlpha,this.globalCompositeOperation,this.filter])},
   restore(){[this.globalAlpha,this.globalCompositeOperation,this.filter]=stack.pop()},
   translate(){},rotate(){},scale(){},clearRect(){el.pixels=[]},fillRect(){el.pixels=['bg']},
   fillText(text){el.pixels.push(text)},drawImage(src){el.pixels.push([this.globalCompositeOperation,this.filter,structuredClone(src.pixels)])}}
  el.getContext=()=>c
  return el
 }
 const previous=globalThis.document
 globalThis.document={createElement(){const el=canvas();created.push(el);return el}}
 t.after(()=>{if(previous===undefined)delete globalThis.document;else globalThis.document=previous})
 return {canvas,created}
}
const textLayer=(id,text,extra={})=>layer('type','#fff',{id,text,band:0,...extra})
const fx=(id,inputFrom,name='Инверсия')=>({id,inputFrom,name,value:50})

test('explicit image links fan out from hidden sources and output chooses intermediate node',t=>{
 const {canvas,created}=mock(t),target=canvas(),render=renderer(target)
 const p={layers:[textLayer('source','SOURCE',{hidden:true}),
  textLayer('first','FIRST',{fx:[fx('a','source'),fx('b','a','Оттенок')],outputFrom:'a'}),
  textLayer('second','SECOND',{fx:[fx('c','a')]})]}
 const before=JSON.stringify(p)
 render(p,0)
 const pixels=JSON.stringify(target.pixels)
 assert.match(pixels,/SOURCE/);assert.doesNotMatch(pixels,/FIRST|SECOND|hue-rotate/)
 assert.equal((pixels.match(/SOURCE/g)||[]).length,2)
 assert.equal(JSON.stringify(p),before)
 render.renderNode(p,'b',0)
 assert.match(JSON.stringify(target.pixels),/hue-rotate/)
 render.renderLayer(p,'first',0)
 assert.doesNotMatch(JSON.stringify(target.pixels),/hue-rotate/)
 const n=created.length
 render(p,1);assert.equal(created.length,n)
 render.dispose();assert.ok(created.every(c=>c.width===0))
})
test('graph traversal rejects a cycle and recovers after failure',t=>{
 const {canvas,created}=mock(t),target=canvas(),render=renderer(target)
 const p={layers:[textLayer('source','source',{fx:[fx('a','b'),fx('b','a')]})]}
 assert.throws(()=>render(p,0),/Циклическая/)
 p.layers[0].fx[0].inputFrom='source'
 render(p,0);assert.match(JSON.stringify(target.pixels),/source/)
 render.dispose();assert.ok(created.every(c=>c.width===0))
})
test('explicit feedback samples are bounded, use historical spectrum, and skip earlier feedback',t=>{
 const {canvas}=mock(t),target=canvas(),render=renderer(target)
 const p={layers:[textLayer('source','S',{hidden:true}),textLayer('output','O',{fx:[fx('f1','source','Feedback'),fx('f2','f1','Feedback')]})]}
 const sampled=[]
 render(p,1,[],t=>{sampled.push(t);return []})
 const result=JSON.stringify(target.pixels)
 // 4 samples per feedback plus one original; no combinatorial past feedback.
 assert.equal((result.match(/"S"/g)||[]).length,9)
 assert.equal(sampled.length,8)
 assert.ok(sampled.every(t=>t<1))
})
test('mask uses the selected output and preserves image branches',t=>{
 const {canvas}=mock(t),target=canvas(),render=renderer(target)
 const p={layers:[textLayer('source','S',{hidden:true}),textLayer('mask','M',{hidden:true,outputFrom:'source'}),textLayer('dest','D',{mask:'mask',fx:[fx('destfx','dest')]})]}
 render(p,0)
 const pixels=JSON.stringify(target.pixels)
 assert.match(pixels,/destination-in/);assert.match(pixels,/S/);assert.match(pixels,/D/);assert.doesNotMatch(pixels,/"M"/)
})
