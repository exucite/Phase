import * as THREE from 'three'
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js'
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js'
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js'
import {BokehPass} from 'three/addons/postprocessing/BokehPass.js'
import {OutputPass} from 'three/addons/postprocessing/OutputPass.js'
import {clone as cloneSkeleton} from 'three/addons/utils/SkeletonUtils.js'
import {createGeometry,geometryKey} from './three-geometry.js'
import {createModifierState,applyModifier} from './three-modifiers.js'
import {createMaterial,updateMaterial,materialKey} from './three-materials.js'
import {isThreeKind,defaultThree} from './three-model.js'
import {loadModel,disposeModel,loadHdri} from './three-assets.js'

const BUDGET=256*1024*1024
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v))
const radians=THREE.MathUtils.degToRad
const objects=new Map(),models=new Map(),hdrs=new Map(),modelKeys=new WeakMap()
let runtime=null,lost=false
let peakBytes=0
function modelKey(model){
 if(!model||typeof model!=='object')return null
 let key=modelKeys.get(model)
 if(!key){key=JSON.stringify([model.format,model.data,Object.entries(model.files||{}).sort(([a],[b])=>a.localeCompare(b))]);modelKeys.set(model,key)}
 return key
}
function asset(cache,key,loader,dispose){
 if(cache.has(key))return cache.get(key).promise
 const entry={value:null,promise:null,pending:true}
 entry.promise=Promise.resolve().then(loader).then(value=>{
  if(cache.get(key)!==entry){dispose(value);return null}
  entry.pending=false;entry.value=value;return value
 }).catch(error=>{if(cache.get(key)===entry)cache.delete(key);throw error})
 cache.set(key,entry)
 return entry.promise
}
function collectAssets(project){
 const model=new Set(),hdri=new Set()
 for(const l of project.layers||[])if(isThreeKind(l.kind)||isThreeKind(l.geometryKind)){
  const key=(l.geometryKind||l.kind)==='three-model'?modelKey(l.geometryModel||l.model):null
  if(key)model.add(key)
  if(l.hdri)hdri.add(l.hdri)
 }
 return {model,hdri}
}
export async function prepareThree(project){
 const tasks=[]
 for(const l of project.layers||[])if(isThreeKind(l.kind)||isThreeKind(l.geometryKind)){
  const model=l.geometryModel||l.model,key=(l.geometryKind||l.kind)==='three-model'?modelKey(model):null
  if(key)tasks.push(asset(models,key,()=>loadModel(model),disposeModel))
  if(l.hdri)tasks.push(asset(hdrs,l.hdri,()=>loadHdri(l.hdri),texture=>texture.dispose()))
 }
 await Promise.all(tasks)
}
function eraseAssets(cache,needed,dispose,includePending=true){
 for(const [key,entry] of cache)if(!needed.has(key)&&(includePending||!entry.pending)){
  cache.delete(key)
  if(entry.value)dispose(entry.value)
 }
}
function disposeObject(entry){
 entry.root.removeFromParent()
 for(const geometry of entry.geometries)geometry.dispose()
 for(const material of entry.materials)material.dispose()
 for(const skeleton of entry.skeletons)skeleton.dispose()
}
function clearObjects(){for(const entry of objects.values())disposeObject(entry);objects.clear()}
function dropPost(r){
 if(!r.post)return
 const {composer,bokeh,output,render}=r.post
 render.dispose?.();bokeh.dispose();output.dispose();composer.dispose();r.post=null
}
function dropEnvironments(r){
 r.scene.environment=null
 for(const target of r.environments.values())target.dispose()
 r.environments.clear()
}
function destroyRuntime(force=false){
 clearObjects()
 if(!runtime)return
 const r=runtime;runtime=null
 dropPost(r);dropEnvironments(r)
 r.renderer.domElement.removeEventListener('webglcontextlost',r.onLost)
 r.renderer.domElement.removeEventListener('webglcontextrestored',r.onRestore)
 r.renderer.dispose()
 if(force)r.renderer.forceContextLoss()
 r.renderer.domElement.width=r.renderer.domElement.height=1
}
function getRuntime(){
 if(lost)throw Error('Контекст WebGL 3D потерян; дождитесь восстановления')
 if(runtime)return runtime
 let renderer
 try{renderer=new THREE.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true,premultipliedAlpha:true,powerPreference:'high-performance'})}
 catch{throw Error('3D требует доступного WebGL 2')}
 renderer.setPixelRatio(1);renderer.setSize(1,1,false)
 renderer.setClearColor(0,0)
 renderer.outputColorSpace=THREE.SRGBColorSpace
 renderer.toneMapping=THREE.ACESFilmicToneMapping
 const scene=new THREE.Scene(),perspective=new THREE.PerspectiveCamera(45,1,.05,60),orthographic=new THREE.OrthographicCamera(-1,1,1,-1,.05,60)
 const ambient=new THREE.HemisphereLight(0xfff5e8,0x29354d,.45)
 const direction=new THREE.DirectionalLight(0xffffff,1.6)
 const point=new THREE.PointLight(0xb8c9ff,4.5,35,2)
 scene.add(ambient,direction,direction.target,point)
 const gl=renderer.getContext()
 const viewport=gl.getParameter(gl.MAX_VIEWPORT_DIMS)
 const samples=Math.max(1,gl.getParameter(gl.SAMPLES)||1)
 const limit=Math.min(renderer.capabilities.maxTextureSize,gl.getParameter(gl.MAX_RENDERBUFFER_SIZE),viewport[0],viewport[1],4096)
 const onLost=event=>{
  event.preventDefault();lost=true
  // Release context-bound resources while WebGL is lost (deletes are no-ops).
  // Three reinitializes its renderer state on restoration; recreate our scene
  // objects, PMREM targets and post buffers lazily on the same renderer.
  clearObjects()
  if(runtime){runtime.active=null;dropPost(runtime);dropEnvironments(runtime)}
 }
 const onRestore=()=>{lost=false;if(typeof window!=='undefined')window.dispatchEvent(new Event('faza-restore'))}
 renderer.domElement.addEventListener('webglcontextlost',onLost)
 renderer.domElement.addEventListener('webglcontextrestored',onRestore)
 return runtime={renderer,scene,perspective,orthographic,direction,point,ambient,limit,samples,environments:new Map(),post:null,active:null,onLost,onRestore}
}
function environment(r,hdr){
 const key=hdr||null
 if(r.environments.has(key)){r.scene.environment=r.environments.get(key).texture;return}
 const generator=new THREE.PMREMGenerator(r.renderer)
 let result
 try{
  if(hdr){
   const src=hdrs.get(hdr)?.value
   if(!src)throw Error('HDRI ещё не загружен')
   src.mapping=THREE.EquirectangularReflectionMapping
   result=generator.fromEquirectangular(src)
  }else{
   const room=new RoomEnvironment()
   try{result=generator.fromScene(room,.04)}finally{room.dispose()}
  }
 }finally{generator.dispose()}
 r.environments.set(key,result);r.scene.environment=result.texture
}
function objectId(l){return l.id||`anonymous:${l.kind}`}
function modifierKey(l){return `${l.modifier||'none'}:${l.modifier==='subdivide'?l.modifierAmount:0}`}
function entryKey(l,kind){return JSON.stringify([kind==='three-model'?kind:geometryKey(kind,l),modifierKey(l),materialKey(l,kind==='three-points')])}
function makeObject(l,kind,model){
 const entry={root:new THREE.Group(),geometries:new Set(),materials:new Set(),skeletons:new Set(),states:[],styled:[]}
 function attach(object,original){
  const points=object.isPoints===true
  if(object.isSkinnedMesh&&object.skeleton)entry.skeletons.add(object.skeleton)
  // Subdivision/explode modify topology: omit these on Points or skinned
  // meshes whose per-vertex skin attributes cannot be rebuilt safely.
  const opts=(points||object.isSkinnedMesh)&&['subdivide','explode'].includes(l.modifier)?{...l,modifier:'none'}:l
  const state=createModifierState(original,opts)
  object.geometry=state.geometry;entry.geometries.add(state.geometry)
  entry.states.push({state,modifier:opts.modifier})
  if(kind==='three-model'&&l.material==='original'){
   const source=object.material
   const clone=m=>{const out=m.clone();entry.materials.add(out);return out}
   object.material=Array.isArray(source)?source.map(clone):clone(source)
  }else{
   const material=createMaterial(l,points)
   entry.materials.add(material);entry.styled.push({material,points})
   object.material=material
  }
 }
 try{
  if(kind==='three-model'){
   const source=models.get(modelKey(model))?.value
   if(!source)throw Error('3D модель ещё не загружена')
   const copy=cloneSkeleton(source)
   entry.root.add(copy)
   copy.traverse(object=>{if((object.isMesh||object.isPoints)&&object.geometry&&object.material)attach(object,object.geometry)})
   if(!entry.states.length)throw Error('3D модель не содержит мешей или точек')
  }else{
   const original=createGeometry(kind,l)
   let placeholder
   try{
    const points=kind==='three-points'
    placeholder=points?new THREE.PointsMaterial():new THREE.MeshBasicMaterial()
    const object=points?new THREE.Points(original,placeholder):new THREE.Mesh(original,placeholder)
    attach(object,original);entry.root.add(object)
   }finally{original.dispose();placeholder?.dispose()}
  }
  return entry
 }catch(error){disposeObject(entry);throw error}
}
function getObject(r,l,kind,model){
 const id=objectId(l),key=entryKey(l,kind),assetKey=kind==='three-model'?modelKey(model):null
 let entry=objects.get(id)
 if(entry?.key!==key||entry?.assetKey!==assetKey){
  if(entry){disposeObject(entry);objects.delete(id);if(r.active===entry)r.active=null}
  entry=makeObject(l,kind,model);entry.key=key;entry.assetKey=assetKey;objects.set(id,entry)
 }
 if(r.active!==entry){r.active?.root.removeFromParent();r.scene.add(entry.root);r.active=entry}
 return entry
}
function configure(r,entry,l,t,e){
 entry.root.rotation.set(radians(l.rotationX),radians(l.rotationY),radians(l.rotationZ))
 for(const {state,modifier} of entry.states)applyModifier(state,modifier===l.modifier?l:{...l,modifier},t,e)
 for(const {material,points} of entry.styled)updateMaterial(material,l,t,e,points)
 const distance=clamp(l.cameraDistance,2,12),orbit=radians(l.cameraOrbit+t*l.orbitSpeed),elevation=radians(l.cameraElevation)
 const camera=l.camera==='orthographic'?r.orthographic:r.perspective
 const extent=distance*Math.tan(radians(l.cameraFov)/2)
 if(camera.isPerspectiveCamera){camera.fov=l.cameraFov;camera.aspect=1}
 else{camera.left=-extent;camera.right=extent;camera.top=extent;camera.bottom=-extent}
 camera.updateProjectionMatrix()
 camera.position.set(distance*Math.cos(elevation)*Math.sin(orbit),distance*Math.sin(elevation),distance*Math.cos(elevation)*Math.cos(orbit))
 camera.lookAt(0,0,0)
 const angle=radians(l.lightAngle),audio=l.lightAudio?1+clamp(e,0,2):1
 r.direction.intensity=l.lightIntensity*.01*audio
 r.direction.position.set(4*Math.sin(angle),3,4*Math.cos(angle))
 r.point.intensity=l.pointIntensity*.06*audio
 r.point.position.set(-2*Math.sin(angle+.7),1.25,2*Math.cos(angle+.7))
 r.ambient.intensity=.45*audio
 return camera
}
function ensurePost(r,size){
 if(!r.post){
  const composer=new EffectComposer(r.renderer,new THREE.WebGLRenderTarget(1,1,{type:THREE.HalfFloatType}))
  const render=new RenderPass(r.scene,r.perspective,null,0x000000,0)
  const bokeh=new BokehPass(r.scene,r.perspective,{focus:4.5,aperture:.01,maxblur:.02})
  // Three's stock shader forces alpha=1; keep averaged RGBA so the 3D layer
  // remains compositable over lower Canvas2D layers after depth of field.
  bokeh.materialBokeh.fragmentShader=bokeh.materialBokeh.fragmentShader.replace('gl_FragColor.a = 1.0;','')
  bokeh.materialBokeh.needsUpdate=true
  const output=new OutputPass()
  composer.addPass(render);composer.addPass(bokeh);composer.addPass(output)
  r.post={composer,render,bokeh,output,size:0}
 }
 if(r.post.size!==size){r.post.composer.setSize(size,size);r.post.size=size}
 return r.post
}
// Approximate color/depth + multisample buffers and three half-float DOF targets.
function bytesPerPixel(r,dof){return 8+8*(r?.samples||1)+(dof?36:0)}
function drawingBytes(r,size,dof){return size*size*bytesPerPixel(r,dof)}
function surfaceSize(r,c,l,dof){
 const requested=Math.max(1,Math.ceil(Math.min(c.canvas.width,c.canvas.height)*Math.max(1,(l.scale||100)/100)))
 return Math.max(1,Math.min(r.limit,requested,Math.floor(Math.sqrt(BUDGET/bytesPerPixel(r,dof)))))
}
export function drawThree(c,layer,t,p,e){
 const kind=layer.geometryKind||layer.kind
 if(!isThreeKind(kind))return false
 const defaults=defaultThree(kind),l={...defaults,...layer}
 if(Number.isFinite(p))l.power=clamp(p*100,0,100)
 const model=l.geometryModel||l.model
 const r=getRuntime(),entry=getObject(r,l,kind,model),camera=configure(r,entry,l,t,e)
 environment(r,l.hdri)
 const dof=camera.isPerspectiveCamera&&l.depthOfField>0
 const size=surfaceSize(r,c,l,dof)
 if(r.renderer.domElement.width!==size||r.renderer.domElement.height!==size)r.renderer.setSize(size,size,false)
 peakBytes=Math.max(peakBytes,drawingBytes(r,size,dof))
 if(dof){
  const post=ensurePost(r,size),amount=l.depthOfField/100
  post.bokeh.uniforms.focus.value=l.focusDistance
  post.bokeh.uniforms.aperture.value=.025*amount
  post.bokeh.uniforms.maxblur.value=.035*amount
  try{post.composer.render(0)}finally{r.scene.overrideMaterial=null;r.renderer.setRenderTarget(null);r.renderer.setClearColor(0,0);r.renderer.autoClear=true}
 }else{
  if(r.post)dropPost(r)
  r.renderer.setRenderTarget(null);r.renderer.render(r.scene,camera)
 }
 c.drawImage(r.renderer.domElement,-500,-500,1000,1000)
 return true
}
export function trimThree(){
 if(!runtime)return
 dropPost(runtime)
 runtime.renderer.setRenderTarget(null)
 runtime.renderer.setSize(1,1,false)
}
export function releaseThree(project){
 const layers=(project.layers||[]).filter(l=>isThreeKind(l.kind)||isThreeKind(l.geometryKind))
 const ids=new Set(layers.map(objectId)),needed=collectAssets(project)
 for(const [id,entry] of objects)if(!ids.has(id)||(entry.assetKey&&!needed.model.has(entry.assetKey))){
  disposeObject(entry);objects.delete(id);if(runtime?.active===entry)runtime.active=null
 }
 if(runtime){
  for(const [key,target] of runtime.environments)if(key!==null&&!needed.hdri.has(key)){
   if(runtime.scene.environment===target.texture)runtime.scene.environment=null
   runtime.environments.delete(key);target.dispose()
  }
  if(!layers.length){dropEnvironments(runtime);trimThree()}
  else if(!layers.some(l=>l.camera!=='orthographic'&&l.depthOfField>0))dropPost(runtime)
 }
  // A thumbnail can release the current project while a new import is still
 // preparing. Do not cancel that pending load; the next release prunes it.
 eraseAssets(models,needed.model,disposeModel,false)
 eraseAssets(hdrs,needed.hdri,texture=>texture.dispose(),false)
}
export function disposeThree(){
 destroyRuntime(true);eraseAssets(models,new Set(),disposeModel);eraseAssets(hdrs,new Set(),texture=>texture.dispose());lost=false;peakBytes=0
}
export function threeStats(){
 const r=runtime,width=r?.renderer.domElement.width||0,height=r?.renderer.domElement.height||0
 let geometries=0,materials=0
 for(const obj of objects.values()){geometries+=obj.geometries.size;materials+=obj.materials.size}
 return {objects:objects.size,geometries,materials,models:models.size,hdrs:hdrs.size,environments:r?.environments.size||0,
  postTargets:r?.post?3:0,width,height,estimatedBytes:width===height?drawingBytes(r,width,!!r?.post):width*height*16,peakBytes,budgetBytes:BUDGET,context:!!r,lost,
  gpu:r?{...r.renderer.info.memory}:null}
}
