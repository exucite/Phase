import test from 'node:test'
import assert from 'node:assert/strict'
import {Box3,Vector3,Group,Mesh,BufferGeometry,MeshBasicMaterial,Texture} from 'three'
import {readModelFiles,loadModel,disposeModel,readHdrFile,loadHdri,MAX_ASSET_BYTES} from '../src/three-assets.js'

// Synthetic triangle, no external or copyrighted material. Native Node fetch
// supports data URIs; Three FileLoader reports progress via a browser event.
if(!globalThis.ProgressEvent)globalThis.ProgressEvent=class ProgressEvent extends Event{
 constructor(type,init={}){super(type);Object.assign(this,init)}
}
const positions=new Float32Array([0,0,0,4,0,0,0,2,0])
const bin=new Uint8Array(positions.buffer)
const uri='data:application/octet-stream;base64,'+Buffer.from(bin).toString('base64')
const json=uri=>({asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0}],meshes:[{primitives:[{attributes:{POSITION:0}}]}],
 buffers:[{byteLength:bin.length,...(uri?{uri}:{})}],bufferViews:[{buffer:0,byteOffset:0,byteLength:bin.length}],
 accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3',min:[0,0,0],max:[4,2,0]}]})
const gltf=(j,name='triangle.gltf')=>new File([JSON.stringify(j)],name,{type:'model/gltf+json'})
function glb(j){
 const text=Buffer.from(JSON.stringify(j)),pad=Buffer.alloc((4-text.length%4)%4,32),chunk=Buffer.concat([text,pad]),header=Buffer.alloc(12),jsonHeader=Buffer.alloc(8),binHeader=Buffer.alloc(8)
 header.writeUInt32LE(0x46546c67,0);header.writeUInt32LE(2,4);header.writeUInt32LE(12+8+chunk.length+8+bin.length,8)
 jsonHeader.writeUInt32LE(chunk.length,0);jsonHeader.writeUInt32LE(0x4e4f534a,4)
 binHeader.writeUInt32LE(bin.length,0);binHeader.writeUInt32LE(0x004e4942,4)
 return new File([header,jsonHeader,chunk,binHeader,bin],'triangle.glb',{type:'model/gltf-binary'})
}
function verifyGroup(group){
 const bounds=new Box3().setFromObject(group),center=bounds.getCenter(new Vector3()),size=bounds.getSize(new Vector3())
 assert.ok(center.length()<1e-8,center.toArray())
 assert.ok(Math.abs(Math.max(size.x,size.y,size.z)-1.5)<1e-8,size.toArray())
 let vertices=0;group.traverse(x=>{if(x.isMesh)vertices+=x.geometry.attributes.position.count})
 assert.equal(vertices,3)
}

test('loads embedded data-URI glTF and normalizes its actual triangle bounds',async()=>{
 const bundle=await readModelFiles([gltf(json(uri))])
 assert.equal(bundle.format,'gltf');assert.equal(bundle.name,'triangle.gltf');assert.ok(bundle.data.startsWith('data:model/gltf+json;base64,'))
 const group=await loadModel(bundle);verifyGroup(group);disposeModel(group)
})
test('loads actual GLB triangle binary chunk',async()=>{
 const bundle=await readModelFiles([glb(json())]);assert.equal(bundle.format,'glb')
 const group=await loadModel(bundle);verifyGroup(group);disposeModel(group)
})
test('selected relative auxiliary bytes are mapped without network access',async()=>{
 const bundle=await readModelFiles([gltf(json('mesh/triangle.bin')),new File([bin],'triangle.bin')])
 assert.ok(bundle.files['mesh/triangle.bin'].startsWith('data:application/octet-stream;base64,'))
 const group=await loadModel(bundle);verifyGroup(group);disposeModel(group)
})
test('remote or traversal URI in JSON, imported bundles and GLB is rejected before fetching',async()=>{
 const save=globalThis.fetch;let network=0
 globalThis.fetch=(...args)=>{network++;return save(...args)}
 try{
  for(const value of ['https://example.com/remote.bin','//example.com/remote.bin','../triangle.bin','%2e%2e/triangle.bin','data:text/html;base64,YQ==','blob:https://example.com/id','C:/triangle.bin','file:///triangle.bin']){
   await assert.rejects(readModelFiles([gltf(json(value))]))
   const main='data:model/gltf+json;base64,'+Buffer.from(JSON.stringify(json(value))).toString('base64')
   await assert.rejects(loadModel({name:'remote.gltf',format:'gltf',data:main}))
  }
  await assert.rejects(readModelFiles([glb(json('https://example.com/remote.bin'))]))
  assert.equal(network,0)
 }finally{globalThis.fetch=save}
})
test('missing auxiliaries, malformed data and excessive selection size are rejected',async()=>{
 await assert.rejects(readModelFiles([gltf(json('triangle.bin'))]),/ресурс/)
 await assert.rejects(readModelFiles([new File(['bad'],'bad.gltf')]))
 await assert.rejects(readModelFiles([new File(['bad'],'bad.glb')]))
 await assert.rejects(readModelFiles([gltf(json(uri)),gltf(json(uri),'other.gltf')]))
 await assert.rejects(readModelFiles([gltf(json(uri)),{name:'huge.bin',size:MAX_ASSET_BYTES,arrayBuffer(){throw Error('must not read')}}]),/64/)
 await assert.rejects(loadModel({name:'bad.gltf',format:'gltf',data:'data:model/gltf+json;base64,INVALID!'}))
 const oversized=json(uri);oversized.accessors[0].count=5_000_001
 await assert.rejects(readModelFiles([gltf(oversized)]),/accessor/)
 const complex=json(uri);complex.images=Array.from({length:129},()=>({uri:'image.png'}))
 await assert.rejects(readModelFiles([gltf(complex)]),/images/)
})
test('disposal deduplicates geometry, material, texture for shared objects',()=>{
 const group=new Group(),g=new BufferGeometry(),t=new Texture(),m=new MeshBasicMaterial({map:t})
 group.add(new Mesh(g,m),new Mesh(g,m))
 const count={g:0,t:0,m:0}
 for(const [key,object] of [['g',g],['t',t],['m',m]])object.addEventListener('dispose',()=>count[key]++)
 disposeModel(group);disposeModel(group);assert.deepEqual(count,{g:1,t:1,m:1})
})
function hdr(width=2,height=1){
 const header=Buffer.from(`#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y ${height} +X ${width}\n`)
 return new File([header,Uint8Array.of(128,64,32,129,64,128,32,129)],'tiny.hdr',{type:'image/vnd.radiance'})
}
test('reads and parses local Radiance HDR data, rejects dangerous header dimensions',async()=>{
 const data=await readHdrFile(hdr()),texture=await loadHdri(data)
 assert.equal(texture.isDataTexture,true);assert.equal(texture.image.width,2);assert.equal(texture.image.height,1)
 assert.ok(texture.image.data.some(x=>x>0));texture.dispose()
 await assert.rejects(readHdrFile(hdr(99999,99999)),/HDRI/)
 await assert.rejects(loadHdri('https://example.com/file.hdr'))
 await assert.rejects(readHdrFile(new File(['bad'],'bad.hdr')))
 await assert.rejects(readHdrFile({name:'huge.hdr',size:24*1024*1024+1,arrayBuffer(){throw Error('must not read')}}),/24/)
})
