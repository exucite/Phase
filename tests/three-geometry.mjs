import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import {createGeometry,geometryKey} from '../src/three-geometry.js'

const kinds=['sphere','cube','torus','knot','plane','cylinder','icosahedron','parametric','text','points'].map(k=>'three-'+k)
function approx(x,y,epsilon=1e-5){return Math.abs(x-y)<epsilon}
test('all ten kinds create distinct, centered, normalized Three buffer geometries',()=>{
 const counts=new Set()
 for(const kind of kinds){
  const g=createGeometry(kind,{detail:3,text:'ФАЗА'})
  assert.ok(g instanceof THREE.BufferGeometry,kind)
  const p=g.getAttribute('position'),uv=g.getAttribute('uv'),n=g.getAttribute('normal')
  assert.ok(p.count>8,kind)
  assert.ok(uv&&uv.count===p.count,kind+' UVs')
  assert.ok(uv.array.every(v=>Number.isFinite(v)),kind+' finite UVs')
  assert.ok(p.array.every(v=>Number.isFinite(v)),kind+' finite positions')
  assert.ok(approx(g.boundingSphere.radius,.75),kind+' sphere')
  assert.ok(g.boundingBox.getCenter(new THREE.Vector3()).length()<1e-5,kind+' center')
  if(kind==='three-points')assert.equal(g.getIndex(),null)
  else{
   assert.ok(n&&n.count===p.count,kind+' normals')
   assert.ok(n.array.every(v=>Number.isFinite(v)),kind+' finite normals')
   for(let i=0;i<n.count;i++){
    const len=Math.hypot(n.getX(i),n.getY(i),n.getZ(i))
    assert.ok(approx(len,1,1e-4),kind+' normalized normal')
   }
   if(g.getIndex())assert.ok(g.getIndex().array.every(i=>i>=0&&i<p.count),kind+' valid indices')
  }
  counts.add(p.count)
  g.dispose()
 }
 assert.equal(counts.size,kinds.length)
})
test('detail scales topology and geometry keys only track relevant inputs',()=>{
 for(const kind of kinds){
  const coarse=createGeometry(kind,{detail:1})
  const fine=createGeometry(kind,{detail:5})
  assert.ok(fine.getAttribute('position').count>coarse.getAttribute('position').count,kind)
  assert.notEqual(geometryKey(kind,{detail:1}),geometryKey(kind,{detail:5}))
  assert.equal(geometryKey(kind,{detail:999}),geometryKey(kind,{detail:5}))
  assert.equal(geometryKey(kind,{detail:0}),geometryKey(kind,{detail:1}))
  assert.equal(geometryKey(kind,{material:'matte'}),geometryKey(kind,{material:'chrome',rotationX:7}))
  coarse.dispose();fine.dispose()
 }
 assert.notEqual(geometryKey('three-text',{text:'A'}),geometryKey('three-text',{text:'B'}))
 assert.equal(geometryKey('three-text',{text:'  ФАЗА '}),geometryKey('three-text',{text:'ФАЗА'}))
 assert.notEqual(geometryKey('three-points',{seed:1}),geometryKey('three-points',{seed:2}))
 assert.throws(()=>createGeometry('unknown'),/Unknown 3D geometry/)
})
test('point cloud is deterministic, finite, and seed-sensitive',()=>{
 const a=createGeometry('three-points',{detail:2,seed:77})
 const b=createGeometry('three-points',{detail:2,seed:77})
 const c=createGeometry('three-points',{detail:2,seed:78})
 assert.notEqual(a,b)
 assert.deepEqual(a.getAttribute('position').array,b.getAttribute('position').array)
 assert.notDeepEqual(a.getAttribute('position').array,c.getAttribute('position').array)
 assert.equal(a.getAttribute('position').count,960)
 a.dispose();b.dispose();c.dispose()
})
test('extruded text has both oriented caps, side walls, and distinct glyphs',()=>{
 const a=createGeometry('three-text',{text:'A',detail:3})
 const b=createGeometry('three-text',{text:'B',detail:3})
 assert.notDeepEqual(a.getAttribute('position').array,b.getAttribute('position').array)
 const n=a.getAttribute('normal')
 const z=a.getAttribute('position')
 assert.ok((a.boundingBox.max.z-a.boundingBox.min.z)>.02,'physical extrusion depth')
 for(const [axis,direction] of [['X',1],['X',-1],['Y',1],['Y',-1],['Z',1],['Z',-1]]){
  assert.ok(Array.from({length:n.count},(_,i)=>n['get'+axis](i)).some(v=>approx(v,direction)),axis+direction)
 }
 for(let i=0;i<n.count;i++){
  if(approx(n.getZ(i),1))assert.ok(approx(z.getZ(i),a.boundingBox.max.z))
  if(approx(n.getZ(i),-1))assert.ok(approx(z.getZ(i),a.boundingBox.min.z))
 }
 a.dispose();b.dispose()
})
