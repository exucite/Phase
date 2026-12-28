import test from 'node:test'
import assert from 'node:assert/strict'
import {layer,templates} from '../src/templates.js'
import {migrate,history,defaultModulation,modulationParameters,modulationRanges} from '../src/project.js'
import {threeKinds,isThreeKind,defaultThree,threeMaterials,threeModifiers,threeCameras,threeNumeric,threeLabels,threeRanges,validateModel,validateHdri,MAX_MODEL_BYTES} from '../src/three-model.js'
import {keyRange} from '../src/keyframes.js'
import {evaluate,properties} from '../src/animation.js'
import {connectTyped} from '../src/typed-ports.js'
import {cloneLayer,createGroup} from '../src/node-graph.js'
import {captureGroup,instantiateGroup} from '../src/group-presets.js'
const base=doc=>({asset:{version:'2.0'},...doc})
const uri=(mime,input)=>'data:'+mime+';base64,'+Buffer.from(input).toString('base64')
const gltf=doc=>({name:'mesh.gltf',format:'gltf',data:uri('model/gltf+json',JSON.stringify(base(doc)))})
function glb(doc){
 let json=Buffer.from(JSON.stringify(base(doc)))
 const size=20+Math.ceil(json.length/4)*4
 const buffer=Buffer.alloc(size,0x20)
 buffer.writeUInt32LE(0x46546c67,0);buffer.writeUInt32LE(2,4);buffer.writeUInt32LE(size,8)
 buffer.writeUInt32LE(size-20,12);buffer.writeUInt32LE(0x4e4f534a,16);json.copy(buffer,20)
 return {name:'mesh.glb',format:'glb',data:uri('model/gltf-binary',buffer)}
}
const scene=(...layers)=>migrate({layers})

test('all 11 Three kinds have valid defaults and preserve legacy templates',()=>{
 assert.equal(Object.keys(threeKinds).length,11)
 for(const kind of Object.keys(threeKinds)){
  assert.ok(isThreeKind(kind));const defaults=defaultThree(kind)
  assert.ok(threeMaterials.includes(defaults.material));assert.ok(threeModifiers.includes(defaults.modifier));assert.ok(threeCameras.includes(defaults.camera))
  const l=layer(kind,'#ffffff',{id:'a'})
  for(const [key,[,min,max]] of Object.entries(threeNumeric))assert.ok(l[key]>=min&&l[key]<=max,key)
  assert.deepEqual(scene(l).layers[0],l)
 }
 assert.equal(defaultThree('three-model').material,'original')
 assert.equal(defaultThree('three-sphere').material,'chrome')
 assert.equal(isThreeKind('wave'),false)
 for(const p of templates)for(const l of p.layers)if(!isThreeKind(l.kind))assert.equal(l.material,undefined)
})

test('normalization validates every 3D numeric field and enum, detail is integer',()=>{
 const raw={...layer('wave'),kind:'three-sphere',id:'a'}
 const p=scene(raw)
 assert.equal(p.layers[0].camera,'perspective');assert.equal(p.layers[0].detail,3)
 for(const [key,[,min,max]] of Object.entries(threeNumeric)){
  assert.throws(()=>scene({...p.layers[0],[key]:min-1}),key)
  assert.throws(()=>scene({...p.layers[0],[key]:max+1}),key)
  assert.throws(()=>scene({...p.layers[0],[key]:NaN}),key)
 }
 assert.throws(()=>scene({...p.layers[0],detail:2.5}))
 for(const invalid of [{material:'wrong'},{modifier:'wrong'},{camera:'wrong'},{lightAudio:'yes'}])assert.throws(()=>scene({...p.layers[0],...invalid}))
})

test('GLTF/GLB local model bundle and HDRI round-trip; reject external or malformed data',()=>{
 const model=gltf({buffers:[{uri:'meshes/data.bin',byteLength:4}],images:[{uri:'image.png'}]})
 model.files={'meshes/data.bin':uri('application/octet-stream',[1,2,3,4]),'image.png':uri('image/png',[1,2,3])}
 const hdr=uri('image/vnd.radiance','#?RADIANCE\n')
 assert.equal(validateModel(model),model);assert.equal(validateHdri(hdr),hdr)
 const p=scene(layer('three-model','#ffffff',{id:'a',model,hdri:hdr}))
 assert.deepEqual(migrate(JSON.parse(JSON.stringify(p))),p)
 assert.doesNotThrow(()=>validateModel(glb({})))
 for(const path of ['https://example.com/model.bin','//example.com/model.bin','../data.bin','a/%2e%2e/data.bin','a/%252e%252e/data.bin','file:///tmp/x','/data.bin','a\\data.bin','absent.bin'])assert.throws(()=>validateModel(gltf({buffers:[{uri:path,byteLength:4}]})),path)
 assert.throws(()=>validateModel(glb({images:[{uri:'https://example.com/image.png'}]})))
 assert.throws(()=>validateModel({...model,data:'https://example.com/model.gltf'}))
 assert.throws(()=>validateModel({...glb({}),data:uri('model/gltf-binary','bad')}))
 assert.throws(()=>validateModel({...model,files:{...model.files,'../evil.bin':uri('application/octet-stream',[1])}}))
 assert.throws(()=>validateHdri('https://example.com/room.hdr'))
 assert.throws(()=>validateHdri(uri('image/svg+xml','<svg/>')))
 assert.equal(MAX_MODEL_BYTES,64*1024*1024)
})

test('numeric 3D fields expose animation/modulation ranges and round detail after interpolation',()=>{
 for(const [key,[,min,max]] of Object.entries(threeNumeric)){
  assert.equal(threeLabels[key],properties[key]);assert.equal(modulationParameters[key],properties[key])
  assert.deepEqual(keyRange(key),[min,max]);assert.deepEqual(modulationRanges[key],threeRanges[key])
  assert.equal(defaultModulation(key).min,min);assert.equal(defaultModulation(key).max,max)
 }
 const p=scene(layer('three-sphere','#fff000',{id:'a',keys:{detail:[{time:0,value:1,ease:'Linear'},{time:2,value:4,ease:'Linear'}],rotationY:[{time:0,value:0,ease:'Linear'},{time:2,value:90,ease:'Linear'}]},modulations:{lightIntensity:{source:'sine',min:50,max:200}}}))
 const frame=evaluate(p,1)
 assert.equal(frame[0].detail,3);assert.equal(frame[0].rotationY,45);assert.ok(frame[0].lightIntensity>=50&&frame[0].lightIntensity<=200)
 assert.throws(()=>scene(layer('three-sphere','#ffffff',{keys:{cameraFov:[{time:0,value:91,ease:'Linear'}]}})))
})

test('3D Geometry chains transfer raw kind/model, preserve transforms and copied project state',()=>{
 const model=glb({}),p=scene(layer('three-model','#ffffff',{id:'a',model,scale:125,angle:16}),layer('three-cube','#ffffff',{id:'b',scale:80,angle:37}),layer('three-torus','#ffffff',{id:'c',scale:95,angle:47}),layer('wave','#ffffff',{id:'d'}),layer('flow','#ffffff',{id:'e',scale:74,angle:12}))
 assert.ok(connectTyped(p,'geometry','a','b'));assert.ok(connectTyped(p,'geometry','b','c'));assert.ok(connectTyped(p,'geometry','e','d'))
 const [a,b,c,d]=evaluate(p,0)
 assert.equal(b.geometryKind,'three-model');assert.equal(c.geometryKind,'three-model');assert.deepEqual(c.geometryModel,model)
 assert.equal(b.scale,80);assert.equal(b.angle,37);assert.equal(c.scale,95);assert.equal(c.angle,47)
 assert.equal(d.scale,74);assert.equal(d.angle,12)
 assert.equal(p.layers[1].geometryKind,undefined)
 const duplicate=cloneLayer(p,'a');assert.deepEqual(duplicate.model,model)
 duplicate.model.name='other.glb';assert.equal(p.layers[0].model.name,'mesh.glb')
 const g=createGroup(p,'Mesh',['a','b']);const pasted=instantiateGroup(p,captureGroup(p,g.id),'c').project
 assert.deepEqual(migrate(JSON.parse(JSON.stringify(pasted))),pasted)
 const h=history();h.record(p);h.record(pasted);assert.deepEqual(h.step(false),p);assert.deepEqual(h.step(true),pasted)
})
