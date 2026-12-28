import test from 'node:test'
import assert from 'node:assert/strict'
import {MeshPhysicalMaterial,PointsMaterial,Color,AdditiveBlending} from 'three'
import {createMaterial,updateMaterial,materialKey,materialPresets,presetOverride} from '../src/three-materials.js'
const layer=(material,extra={})=>({material,color:'#54a6ee',roughness:50,metalness:50,power:62,...extra})

test('the eight mesh materials have distinct physical settings and keys',()=>{
 const styles=Object.keys(materialPresets),signatures=[],keys=[]
 for(const style of styles){
  const l=layer(style),mat=createMaterial(l)
  assert.ok(mat instanceof MeshPhysicalMaterial)
  assert.ok(Number.isFinite(mat.roughness)&&mat.roughness>=0&&mat.roughness<=1)
  assert.ok(Number.isFinite(mat.metalness)&&mat.metalness>=0&&mat.metalness<=1)
  signatures.push([mat.roughness,mat.metalness,mat.transmission,mat.iridescence,mat.wireframe,mat.emissiveIntensity,mat.envMapIntensity].join(','))
  keys.push(materialKey(l));mat.dispose()
 }
 assert.equal(new Set(signatures).size,8)
 assert.equal(new Set(keys).size,8)
 assert.equal(materialKey({}),'mesh:chrome')
 assert.notEqual(materialKey(layer('original')),materialKey(layer('matte')))
 assert.notEqual(materialKey(layer('chrome')),materialKey(layer('chrome'),true))
})
test('style defaults survive neutral slider values and endpoints remain accessible',()=>{
 for(const style of Object.keys(materialPresets)){
  const l=layer(style),mat=createMaterial(l)
  assert.equal(mat.roughness,materialPresets[style].roughness)
  assert.equal(mat.metalness,materialPresets[style].metalness)
  updateMaterial(mat,{...l,roughness:0,metalness:0},2,1)
  assert.equal(mat.roughness,0);assert.equal(mat.metalness,0)
  updateMaterial(mat,{...l,roughness:100,metalness:100},2,1)
  assert.equal(mat.roughness,1);assert.equal(mat.metalness,1)
  mat.dispose()
 }
 assert.equal(presetOverride(.2,50),.2)
})
test('glass, wireframe, neon and iridescent use intended features',()=>{
 const glass=createMaterial(layer('glass'))
 assert.ok(glass.transparent&&glass.transmission>.7&&glass.thickness>0&&glass.opacity<1)
 assert.equal(glass.depthWrite,false)
 const wire=createMaterial(layer('wireframe'));assert.ok(wire.wireframe)
 const neon=createMaterial(layer('neon'));assert.ok(neon.emissiveIntensity>1)
 const irid=createMaterial(layer('iridescent'));assert.ok(irid.iridescence>.5)
 for(const m of [glass,wire,neon,irid])m.dispose()
})
test('per-frame updates are deterministic, use tint, and do not request shader rebuild',()=>{
 const l=layer('holographic'),mat=createMaterial(l),v=mat.version
 const sample=()=>[...mat.color.toArray(),...mat.iridescenceThicknessRange,mat.emissiveIntensity]
 updateMaterial(mat,l,2,.6);const a=sample()
 updateMaterial(mat,l,3,.9);assert.notDeepEqual(sample(),a)
 updateMaterial(mat,l,2,.6);assert.deepEqual(sample(),a)
 assert.equal(mat.version,v)
 const chrome=createMaterial(layer('chrome',{color:'#123456'}))
 assert.ok(chrome.color.equals(new Color('#123456')))
 updateMaterial(chrome,layer('chrome',{color:'#ee4422'}),1,0)
 assert.ok(chrome.color.equals(new Color('#ee4422')))
 mat.dispose();chrome.dispose()
})
test('point cloud styles use PointsMaterial with profile size/opacity',()=>{
 for(const style of Object.keys(materialPresets)){
  const l=layer(style),mat=createMaterial(l,true),v=mat.version
  assert.ok(mat instanceof PointsMaterial&&mat.size>0)
  assert.equal(mat.sizeAttenuation,true)
  const size=mat.size
  updateMaterial(mat,l,1,1,true)
  assert.ok(mat.size>size&&mat.version===v)
  if(style==='neon'||style==='holographic')assert.equal(mat.blending,AdditiveBlending)
  if(style==='glass')assert.ok(mat.transparent&&mat.opacity<.5)
  mat.dispose()
 }
})
