import test from 'node:test'
import assert from 'node:assert/strict'
import {toolCatalog,toolCollections} from '../src/tool-library.js'
import {registry,generators,effects} from '../src/registry.js'

test('all 60 roadmap tools belong to unique entries and executable registry modules',()=>{
 assert.equal(toolCatalog.length,60)
 assert.equal(new Set(toolCatalog.map(x=>x.id)).size,60)
 assert.equal(new Set(toolCatalog.map(x=>x.title)).size,60)
 assert.deepEqual(toolCollections.map(c=>c.items.length),[15,10,8,10,8,9])
 const nativeMotion=new Set(['Feedback','Echo','Trails','Motion Blur','Frame Delay'])
 for(const tool of toolCatalog){
  const module=registry.get(tool.id)
  assert.ok(module,`missing ${tool.id}`)
  assert.equal(module.collection,tool.collection)
  assert.equal(module.roadmapName,tool.title)
  assert.equal(module.category,tool.type)
  if(tool.type==='generator')assert.ok(generators[tool.id],tool.id)
  else{
   assert.ok(effects.includes(tool.id),tool.id)
   if(!nativeMotion.has(tool.id))assert.equal(typeof module.code,'string',`${tool.id} needs shader`)
  }
 }
})
