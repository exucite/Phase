// Serializable 3D scene parameters. Renderer state, meshes and GPU textures
// are intentionally absent from the model and are recreated by the renderer.
export const threeKinds=Object.freeze({'three-sphere':'Sphere','three-cube':'Cube','three-torus':'Torus','three-knot':'Torus Knot','three-plane':'Plane','three-cylinder':'Cylinder','three-icosahedron':'Icosahedron','three-parametric':'Parametric Surface','three-text':'Text 3D','three-points':'Point Cloud','three-model':'3D Model (GLB/GLTF)'})
export const isThreeKind=kind=>Object.hasOwn(threeKinds,kind)
export const threeMaterials=Object.freeze(['chrome','glass','liquid','holographic','wireframe','neon','matte','iridescent','original'])
export const threeModifiers=Object.freeze(['none','noise','twist','bend','explode','audio','morph','subdivide','vertex'])
export const threeCameras=Object.freeze(['perspective','orthographic'])
export const threeNumeric=Object.freeze(Object.fromEntries(Object.entries({
 detail:['Детализация',1,5,1],rotationX:['Вращение X',-360,360,1],rotationY:['Вращение Y',-360,360,1],rotationZ:['Вращение Z',-360,360,1],
 cameraDistance:['Расстояние камеры',2,12,.1],cameraOrbit:['Орбита камеры',-360,360,1],cameraElevation:['Высота камеры',-80,80,1],cameraFov:['Поле зрения',20,90,1],orbitSpeed:['Скорость орбиты',-180,180,1],
 roughness:['Шероховатость',0,100,1],metalness:['Металличность',0,100,1],lightIntensity:['Основной свет',0,300,1],pointIntensity:['Точечный свет',0,300,1],lightAngle:['Угол света',-360,360,1],
 modifierAmount:['Сила модификатора',0,100,1],modifierSpeed:['Скорость модификатора',0,100,1],depthOfField:['Глубина резкости',0,100,1],focusDistance:['Дистанция фокуса',2,12,.1]
 }).map(([key,entry])=>[key,Object.freeze(entry)])))
export const threeLabels=Object.freeze(Object.fromEntries(Object.entries(threeNumeric).map(([key,[label]])=>[key,label])))
export const threeRanges=Object.freeze(Object.fromEntries(Object.entries(threeNumeric).map(([key,[,min,max]])=>[key,Object.freeze([min,max])])))
export function defaultThree(kind){
 if(!isThreeKind(kind))throw Error('Неизвестный 3D объект')
 return {material:kind==='three-model'?'original':'chrome',modifier:'none',camera:'perspective',detail:3,rotationX:18,rotationY:35,rotationZ:0,
  cameraDistance:4.5,cameraOrbit:0,cameraElevation:15,cameraFov:45,orbitSpeed:15,roughness:50,metalness:50,
  lightIntensity:160,lightAudio:false,pointIntensity:90,lightAngle:35,modifierAmount:35,modifierSpeed:40,depthOfField:0,focusDistance:4.5}
}
const plainRecord=obj=>obj!==null&&typeof obj==='object'&&!Array.isArray(obj)&&[null,Object.prototype].includes(Object.getPrototypeOf(obj))
export const MAX_MODEL_BYTES=64*1024*1024
export const MAX_HDRI_BYTES=24*1024*1024
const MAX_JSON_BYTES=16*1024*1024
const MAX_FILES=128
const allowedResourceMime=/^(application\/(octet-stream|gltf-buffer)|image\/(png|jpeg|webp|avif|ktx2))$/i
const glbMime=/^model\/gltf-binary$/i
const gltfMime=/^model\/gltf\+json$/i
// Strict base64, bounded before decoding; local data URIs only.
export function localData(data,mime=allowedResourceMime,maximum=MAX_MODEL_BYTES){
 if(typeof data!=='string'||data.length>Math.ceil(maximum*4/3)+256)throw Error('Размер ресурса 3D')
 const header=data.match(/^data:([\w.+-]+\/[\w.+-]+);base64,/i)
 if(!header||!mime.test(header[1]))throw Error('Требуется локальный 3D ресурс (data URI)')
 const payload=data.slice(header[0].length)
 // The final quantum alone may contain padding. Character validation is linear.
 if(!payload.length||payload.length%4!==0||!/^[A-Za-z0-9+/]*={0,2}$/.test(payload))throw Error('Некорректный base64 3D ресурса')
 const bytes=payload.length/4*3-(payload.endsWith('==')?2:payload.endsWith('=')?1:0)
 if(bytes<1||bytes>maximum)throw Error('Размер ресурса 3D')
 return {mime:header[1].toLowerCase(),payload,bytes}
}
function pathKey(path){
 if(typeof path!=='string'||path.length<1||path.length>2048)throw Error('Недопустимый путь модели')
 let decoded
 try{decoded=decodeURIComponent(path)}catch{throw Error('Недопустимый путь модели')}
 if(/[\\\\:\u0000-\u0020?#]/.test(decoded.replaceAll(' ',''))||decoded.includes('%')||decoded.startsWith('/')||decoded.split('/').includes('..'))throw Error('Недопустимый внешний путь модели')
 const normalized=decoded.split('/').filter(part=>part&&part!=='.').join('/')
 if(!normalized)throw Error('Недопустимый путь модели')
 return normalized
}
function prefixBytes(payload,count){
 const prefix=atob(payload.slice(0,Math.ceil(count/3)*4)).slice(0,count)
 return Uint8Array.from(prefix,c=>c.charCodeAt(0))
}
function decodeText(data){return new TextDecoder('utf-8',{fatal:true}).decode(data)}
function parseModelDocument(model){
 if(model.format==='glb'){
  const data=localData(model.data,glbMime)
  if(data.bytes<20)throw Error('Некорректный GLB')
  const header=new DataView(prefixBytes(data.payload,20).buffer)
  if(header.getUint32(0,true)!==0x46546c67||header.getUint32(4,true)!==2||header.getUint32(8,true)!==data.bytes||header.getUint32(16,true)!==0x4e4f534a)throw Error('Некорректный GLB')
  const jsonLength=header.getUint32(12,true)
  if(!jsonLength||jsonLength%4!==0||jsonLength>MAX_JSON_BYTES||20+jsonLength>data.bytes)throw Error('Некорректный документ GLB')
  return {bytes:data.bytes,document:JSON.parse(decodeText(prefixBytes(data.payload,20+jsonLength).subarray(20)))}
 }
 const data=localData(model.data,gltfMime,MAX_JSON_BYTES)
 return {bytes:data.bytes,document:JSON.parse(decodeText(prefixBytes(data.payload,data.bytes)))}
}
export function validateModel(model){
 if(!plainRecord(model)||typeof model.name!=='string'||!model.name.trim()||model.name.length>255||!['glb','gltf'].includes(model.format)||typeof model.data!=='string')throw Error('Некорректная 3D модель')
 let parsed
 try{parsed=parseModelDocument(model)}catch{throw Error('Некорректный документ GLB/GLTF')}
 const {document}=parsed
 if(!plainRecord(document)||typeof document.asset?.version!=='string'||!/^2(?:\.\d+)?$/.test(document.asset.version))throw Error('Требуется модель GLTF 2.0')
 let bytes=parsed.bytes,declared=0
 if(document.buffers!==undefined&&!Array.isArray(document.buffers)||document.accessors!==undefined&&!Array.isArray(document.accessors))throw Error('Некорректный документ GLTF')
 for(const buffer of document.buffers??[]){
  if(!Number.isSafeInteger(buffer?.byteLength)||buffer.byteLength<0)throw Error('Некорректный размер буфера GLTF')
  declared+=buffer.byteLength
  if(declared>MAX_MODEL_BYTES)throw Error('Размер буферов GLTF')
 }
 for(const accessor of document.accessors??[])if(!Number.isSafeInteger(accessor?.count)||accessor.count<1||accessor.count>5000000)throw Error('Размер данных GLTF')
 const files=new Map()
 if(model.files!==undefined){
  if(!plainRecord(model.files)||Object.keys(model.files).length>MAX_FILES)throw Error('Некорректные ресурсы модели')
  for(const [key,data] of Object.entries(model.files)){
   const path=pathKey(key)
   if(files.has(path))throw Error('Повторяющийся ресурс модели')
   files.set(path,data);bytes+=localData(data).bytes
   if(bytes>MAX_MODEL_BYTES)throw Error('Общий размер ресурсов модели')
  }
 }
 // glTF and its extensions may contain uri fields. Reject remote/external
 // resources everywhere; references must resolve to embedded/local bundle data.
 const stack=[document]
 while(stack.length){
  const item=stack.pop()
  if(item===null||typeof item!=='object')continue
  for(const [key,value] of Object.entries(item)){
   if(key==='extras')continue
   if(key==='uri'){
    if(typeof value!=='string')throw Error('Некорректный ресурс GLTF')
    if(value.startsWith('data:'))localData(value)
    else if(!files.has(pathKey(value)))throw Error('Отсутствует локальный ресурс модели')
   }else if(value&&typeof value==='object')stack.push(value)
  }
 }
 return model
}
export function validateHdri(data){localData(data,/^(application\/octet-stream|image\/vnd\.radiance)$/i,MAX_HDRI_BYTES);return data}
export function normalizeThree(layer){
 if(!isThreeKind(layer.kind))return layer
 const defaults=defaultThree(layer.kind)
 for(const [key,value] of Object.entries(defaults))if(layer[key]===undefined)layer[key]=value
 if(!threeMaterials.includes(layer.material)||!threeModifiers.includes(layer.modifier)||!threeCameras.includes(layer.camera)||typeof layer.lightAudio!=='boolean')throw Error('Настройки 3D объекта')
 for(const [key,[,min,max]] of Object.entries(threeNumeric))if(!Number.isFinite(layer[key])||layer[key]<min||layer[key]>max||(key==='detail'&&!Number.isInteger(layer[key])))throw Error('Параметр 3D: '+key)
 if(layer.model!=null)validateModel(layer.model)
 if(layer.hdri!=null)validateHdri(layer.hdri)
 return layer
}
