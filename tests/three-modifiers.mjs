import test from 'node:test'
import assert from 'node:assert/strict'
import {BoxGeometry,PlaneGeometry,SphereGeometry,BufferGeometry,Float32BufferAttribute} from 'three'
import {createModifierState,applyModifier,MAX_SUBDIVISION_TRIANGLES} from '../src/three-modifiers.js'
const positions=g=>Array.from(g.attributes.position.array)
const triangles=g=>(g.index?.count??g.attributes.position.count)/3
const changed=(a,b)=>a.some((x,i)=>Math.abs(x-b[i])>1e-6)

test('all deformation modes alter vertices, are deterministic, restore original position/normals at zero',()=>{
 const source=new BoxGeometry(2,3,1,3,4,2),original=positions(source)
 for(const modifier of ['noise','twist','bend','explode','audio','morph','vertex']){
  const state=createModifierState(source,{modifier,modifierAmount:90})
  const base=positions(state.geometry),normals=Array.from(state.geometry.attributes.normal.array)
  applyModifier(state,{modifier,modifierAmount:90,modifierSpeed:40},1.7,.8)
  const first=positions(state.geometry)
  assert.ok(changed(first,base),modifier)
  assert.ok(first.every(Number.isFinite),modifier)
  assert.ok(state.geometry.attributes.normal.array.every(Number.isFinite),modifier)
  assert.ok(Number.isFinite(state.geometry.boundingSphere.radius),modifier)
  applyModifier(state,{modifier,modifierAmount:90,modifierSpeed:40},5.7,.2)
  applyModifier(state,{modifier,modifierAmount:90,modifierSpeed:40},1.7,.8)
  assert.deepEqual(positions(state.geometry),first,modifier)
  applyModifier(state,{modifier,modifierAmount:0},1.7,.8)
  assert.deepEqual(positions(state.geometry),base,modifier)
  assert.deepEqual(Array.from(state.geometry.attributes.normal.array),normals,modifier)
  state.geometry.dispose()
 }
 assert.deepEqual(positions(source),original)
 source.dispose()
})
test('subdivision refines actual topology and preserves UVs, normals and material groups; source independent',()=>{
 const source=new BoxGeometry(2,2,2);let disposed=false;source.addEventListener('dispose',()=>disposed=true)
 const state=createModifierState(source,{modifier:'subdivide',modifierAmount:100})
 assert.equal(triangles(state.geometry),triangles(source)*16)
 assert.ok(state.geometry.attributes.uv.count===state.geometry.attributes.position.count)
 assert.ok(state.geometry.attributes.normal.count===state.geometry.attributes.position.count)
 assert.equal(state.geometry.groups.length,source.groups.length)
 assert.equal(state.geometry.groups[0].count,source.groups[0].count*16)
 assert.ok(!disposed)
 state.geometry.dispose();assert.ok(!disposed);source.dispose();assert.ok(disposed)
 const big=new PlaneGeometry(1,1,150,150),bounded=createModifierState(big,{modifier:'subdivide',modifierAmount:100})
 assert.ok(triangles(bounded.geometry)<=MAX_SUBDIVISION_TRIANGLES)
 assert.equal(triangles(bounded.geometry),triangles(big)) // first refinement exceeds cap
 bounded.geometry.dispose();big.dispose()
})
test('explode splits shared indexed faces; audio is unchanged without energy',()=>{
 const source=new SphereGeometry(1,8,6),explode=createModifierState(source,{modifier:'explode'})
 assert.equal(explode.geometry.index,null)
 assert.equal(explode.geometry.attributes.position.count,source.index.count)
 const audio=createModifierState(source,{modifier:'audio'}),base=positions(audio.geometry)
 applyModifier(audio,{modifier:'audio',modifierAmount:100},1,0);assert.deepEqual(positions(audio.geometry),base)
 applyModifier(audio,{modifier:'audio',modifierAmount:100},1,.9);assert.ok(changed(positions(audio.geometry),base))
 applyModifier(audio,{modifier:'audio',modifierAmount:100},1,0);assert.deepEqual(positions(audio.geometry),base)
 explode.geometry.dispose();audio.geometry.dispose();source.dispose()
})
test('independent imported-style nonindexed triangle without normals is supported',()=>{
 const g=new BufferGeometry();g.setAttribute('position',new Float32BufferAttribute([0,0,0,1,0,0,0,1,0],3));g.setAttribute('uv',new Float32BufferAttribute([0,0,1,0,0,1],2))
 const state=createModifierState(g,{modifier:'subdivide',modifierAmount:50})
 assert.equal(triangles(state.geometry),4)
 assert.equal(state.geometry.attributes.position.count,6)
 assert.equal(g.attributes.normal,undefined)
 assert.ok(state.geometry.attributes.normal.array.every(Number.isFinite))
 state.geometry.dispose();g.dispose()
})
