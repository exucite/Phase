import test from 'node:test'
import assert from 'node:assert/strict'
import {renderer,layer} from '../engine.js'

test('scratch canvases follow render depth and survive explicit reset and draw errors',t=>{
 const allocated=[]
 let fail=false
 function canvas(){
  const element={width:64,height:32}
  const ctx={canvas:element,save(){},restore(){},translate(){},rotate(){},scale(){},
   clearRect(){},fillRect(){},drawImage(){},fillText(){if(fail)throw Error('draw failed')}}
  element.getContext=()=>ctx
  return element
 }
 const previous=globalThis.document
 globalThis.document={createElement(){const el=canvas();allocated.push(el);return el}}
 t.after(()=>{if(previous===undefined)delete globalThis.document;else globalThis.document=previous})
 const target=canvas(),render=renderer(target)
 const scene={layers:[layer('type')]}
 render(scene,0)
 render(scene,1)
 assert.equal(allocated.length,1)
 scene.layers[0].fx.push({name:'Инверсия',value:50})
 render(scene,2)
 assert.equal(allocated.length,2)
 scene.layers[0].fx=[]
 render(scene,3)
 assert.equal(allocated[1].width,0)
 fail=true
 assert.throws(()=>render(scene,4),/draw failed/)
 assert.equal(allocated[0].width,0)
 fail=false
 render(scene,5)
 render.dispose()
 render.dispose()
 assert.equal(allocated.at(-1).width,0)
 assert.equal(target.width,64)
 render(scene,6)
 assert.equal(allocated.at(-1).width,64)
 render({layers:[]},7)
 assert.equal(allocated.at(-1).width,0)
})
