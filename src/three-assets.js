import {Box3,DataTexture,Group,LinearFilter,LinearSRGBColorSpace,LoadingManager,RGBAFormat,Vector3} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {HDRLoader} from 'three/addons/loaders/HDRLoader.js'

// Model bundles contain only local, selected bytes. A separate decoded-pixel
// cap prevents a tiny malicious HDR header from forcing a huge allocation.
export const MAX_ASSET_BYTES=64*1024*1024
const MAX_HDR_PIXELS=16*1024*1024
const MAX_HDR_BYTES=24*1024*1024
const ownedScenes=new WeakMap()
const disposedAssets=new WeakSet()
const mime={glb:'model/gltf-binary',gltf:'model/gltf+json',bin:'application/octet-stream',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',avif:'image/avif',hdr:'image/vnd.radiance'}
const resourceTypes=new Set(['application/octet-stream','application/gltf-buffer','image/png','image/jpeg','image/webp','image/avif','image/ktx2'])
const mainTypes=new Set([mime.glb,mime.gltf])
const ext=name=>String(name).split('.').pop()?.toLowerCase()
const bad=message=>Error(message)
function localPath(value){
 if(typeof value!=='string'||!value||value.length>2048)throw bad('Некорректный путь ресурса')
 let path
 try{path=decodeURIComponent(value)}catch{throw bad('Некорректный путь ресурса')}
 // Only relative paths with no parent components. Decode before checking so
 // encoded separators, dot segments, schemes and drive paths cannot escape.
 if(!path||path.startsWith('/')||/[\\:?#\0-\x1f]/.test(path)||path.split('/').includes('..'))throw bad('Внешний или недопустимый путь ресурса')
 path=path.split('/').filter(p=>p&&p!=='.').join('/')
 if(!path)throw bad('Некорректный путь ресурса')
 return path
}
function dataParts(uri,allowed){
 if(typeof uri!=='string'||uri.length>Math.ceil(MAX_ASSET_BYTES/3)*4+128)throw bad('Размер файла превышает 64 МиБ')
 const match=/^data:([^;,]+);base64,([A-Za-z0-9+/]*={0,2})$/i.exec(uri)
 if(!match||!allowed.has(match[1].toLowerCase())||!match[2].length||match[2].length%4!==0)throw bad('Некорректный локальный data URI')
 const payload=match[2],bytes=payload.length/4*3-(payload.endsWith('==')?2:payload.endsWith('=')?1:0)
 if(bytes<1||bytes>MAX_ASSET_BYTES)throw bad('Размер файла превышает 64 МиБ')
 return {payload,bytes,type:match[1].toLowerCase()}
}
function decodeData(uri,allowed){
 const {payload}=dataParts(uri,allowed)
 try{const binary=atob(payload),bytes=new Uint8Array(binary.length);for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);return bytes}
 catch{throw bad('Некорректные данные файла')}
}
function toData(bytes,type){
 const chunks=[]
 // Small chunks avoid spread limits. Join raw chunks before encoding, so
 // padding only appears once at the end of the data URI.
 for(let i=0;i<bytes.length;i+=32768)chunks.push(String.fromCharCode(...bytes.subarray(i,i+32768)))
 return `data:${type};base64,${btoa(chunks.join(''))}`
}
function jsonText(bytes){
 if(bytes.byteLength>16*1024*1024)throw bad('JSON модели превышает 16 МиБ')
 try{return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))}
 catch{throw bad('Некорректный JSON glTF')}
}
function modelJson(bytes,format){
 if(format==='gltf')return jsonText(bytes)
 if(format!=='glb'||bytes.byteLength<20)throw bad('Некорректный GLB')
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
 if(view.getUint32(0,true)!==0x46546c67||view.getUint32(4,true)!==2||view.getUint32(8,true)!==bytes.byteLength)throw bad('Некорректный заголовок GLB 2.0')
 let offset=12,json
 while(offset<bytes.length){
  if(offset+8>bytes.length)throw bad('Некорректный блок GLB')
  const length=view.getUint32(offset,true),type=view.getUint32(offset+4,true)
  if(length%4||offset+8+length>bytes.length)throw bad('Некорректный размер блока GLB')
  if(offset===12){if(type!==0x4e4f534a)throw bad('GLB должен начинаться блоком JSON');json=jsonText(bytes.subarray(offset+8,offset+8+length))}
  offset+=8+length
 }
 return json
}
function localReferences(json){
 if(!json||typeof json!=='object'||Array.isArray(json)||typeof json.asset?.version!=='string'||!/^2(?:\.\d+)?$/.test(json.asset.version))throw bad('Поддерживается только glTF 2.0')
 let declared=0
 for(const buffer of json.buffers||[]){
  if(!Number.isSafeInteger(buffer.byteLength)||buffer.byteLength<0)throw bad('Некорректный размер буфера glTF')
  declared+=buffer.byteLength
  if(declared>MAX_ASSET_BYTES)throw bad('Буферы glTF превышают 64 МиБ')
 }
 for(const [key,limit] of [['nodes',10000],['meshes',10000],['accessors',4096],['bufferViews',10000],['images',128],['textures',256],['materials',512]]){
  if(json[key]!=null&&(!Array.isArray(json[key])||json[key].length>limit))throw bad('Слишком сложная модель glTF: '+key)
 }
 const components={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT2:4,MAT3:9,MAT4:16},componentBytes={5120:1,5121:1,5122:2,5123:2,5125:4,5126:4}
 let expanded=0
 for(const a of json.accessors||[]){
  if(!Number.isSafeInteger(a.count)||a.count<1||a.count>5_000_000||!components[a.type]||!componentBytes[a.componentType])throw bad('Слишком много данных или неверный accessor glTF')
  expanded+=a.count*components[a.type]*componentBytes[a.componentType]
  if(expanded>128*1024*1024)throw bad('Декодированные данные glTF превышают 128 МиБ')
 }
 const references=new Set(),pending=[json]
 while(pending.length){
  const obj=pending.pop()
  if(!obj||typeof obj!=='object')continue
  for(const [key,value] of Object.entries(obj)){
   if(key==='extras')continue // User metadata is not interpreted as resources.
   if(key==='uri'){
    if(typeof value!=='string')throw bad('Некорректный URI glTF')
    if(value.startsWith('data:'))dataParts(value,resourceTypes)
    else references.add(localPath(value))
   }else if(value&&typeof value==='object')pending.push(value)
  }
 }
 return references
}
async function fileBytes(file){
 if(!file||typeof file.arrayBuffer!=='function'||!Number.isSafeInteger(file.size)||file.size<1||file.size>MAX_ASSET_BYTES)throw bad('Файл должен быть от 1 байта до 64 МиБ')
 const bytes=new Uint8Array(await file.arrayBuffer())
 if(bytes.byteLength!==file.size)throw bad('Не удалось прочитать файл полностью')
 return bytes
}
function selectedPath(file){return localPath(file.webkitRelativePath||file.name)}
export async function readModelFiles(files){
 const chosen=Array.from(files||[])
 if(chosen.length>129)throw bad('Слишком много локальных ресурсов (до 128)')
 const models=chosen.filter(f=>['glb','gltf'].includes(ext(f?.name)))
 if(models.length!==1)throw bad('Выберите один GLB или glTF и его локальные ресурсы')
 let total=0
 for(const file of chosen){if(!Number.isSafeInteger(file?.size)||file.size<1)throw bad('Некорректный файл');total+=file.size}
 if(total>MAX_ASSET_BYTES)throw bad('Модель и ресурсы превышают 64 МиБ')
 const main=models[0],format=ext(main.name),bytes=await fileBytes(main),json=modelJson(bytes,format),references=localReferences(json)
 const mainPath=selectedPath(main),base=mainPath.includes('/')?mainPath.slice(0,mainPath.lastIndexOf('/')+1):''
 const resources=[]
 for(const file of chosen){
  if(file===main)continue
  const type=mime[ext(file.name)]
  if(!resourceTypes.has(type))throw bad('Неподдерживаемый локальный ресурс модели')
  let path=selectedPath(file)
  if(base&&path.startsWith(base))path=path.slice(base.length)
  if(resources.some(item=>item.path===path))throw bad('Повторяющийся путь ресурса модели')
  resources.push({file,path,type})
 }
 // Standard multi-select only exposes basenames. Resolve such references
 // only when the basename is unique; directory selections retain full paths.
 if(references.size>128)throw bad('Слишком много локальных ресурсов (до 128)')
 const mapped=Object.create(null),encoded=new Map();let mappedTotal=bytes.byteLength
 for(const path of references){
  let match=resources.find(item=>item.path===path)
  if(!match){const name=path.split('/').at(-1),pairs=resources.filter(item=>item.path.split('/').at(-1)===name);if(pairs.length===1)match=pairs[0]}
  if(!match)throw bad('Не выбран локальный ресурс: '+path)
  if(!encoded.has(match))encoded.set(match,toData(await fileBytes(match.file),match.type))
  mappedTotal+=match.file.size
  if(mappedTotal>MAX_ASSET_BYTES)throw bad('Модель и ресурсы превышают 64 МиБ')
  mapped[path]=encoded.get(match)
 }
 const bundle={name:main.name,format,data:toData(bytes,mime[format])}
 if(Object.keys(mapped).length)bundle.files=mapped
 return bundle
}
function validateBundle(bundle){
 if(!bundle||!['glb','gltf'].includes(bundle.format)||typeof bundle.name!=='string')throw bad('Некорректная модель')
 const main=dataParts(bundle.data,mainTypes)
 if(main.type!==mime[bundle.format])throw bad('Формат данных модели не совпадает с файлом')
 const bytes=decodeData(bundle.data,mainTypes),json=modelJson(bytes,bundle.format),references=localReferences(json)
 let total=main.bytes,files=new Map()
 if(bundle.files!=null&&(typeof bundle.files!=='object'||Array.isArray(bundle.files)))throw bad('Некорректные ресурсы модели')
 if(Object.keys(bundle.files||{}).length>128)throw bad('Слишком много локальных ресурсов (до 128)')
 for(const [key,uri] of Object.entries(bundle.files||{})){
  const path=localPath(key),part=dataParts(uri,resourceTypes)
  if(files.has(path))throw bad('Повторяющийся путь ресурса модели')
  total+=part.bytes
  files.set(path,uri)
 }
 if(total>MAX_ASSET_BYTES)throw bad('Модель и ресурсы превышают 64 МиБ')
 for(const path of references)if(!files.has(path))throw bad('Не выбран локальный ресурс: '+path)
 return {bytes,json,files}
}
export async function loadModel(bundle){
 const {bytes,json,files}=validateBundle(bundle)
 const manager=new LoadingManager()
 let failedResource=false;manager.onError=()=>{failedResource=true}
 manager.setURLModifier(url=>{
  // Blob URLs are created by GLTFLoader itself for embedded image buffers.
  // Pre-validation prohibits input JSON from specifying arbitrary blob URLs.
  if(url.startsWith('blob:'))return url
  if(url.startsWith('data:')){dataParts(url,resourceTypes);return url}
  const mapped=files.get(localPath(url))
  if(!mapped)throw bad('Не выбран локальный ресурс: '+url)
  return mapped
 })
 const loader=new GLTFLoader(manager)
 const result=await loader.parseAsync(bundle.format==='glb'?bytes.buffer:JSON.stringify(json),'')
 const group=new Group(),normalized=new Group(),scene=result.scene
 ownedScenes.set(group,result.scenes||[])
 try{
  if(failedResource)throw bad('Не удалось декодировать ресурс модели')
  if(!scene)throw bad('Модель не содержит сцены')
  scene.updateMatrixWorld(true)
  const bounds=new Box3().setFromObject(scene),size=bounds.getSize(new Vector3()),center=bounds.getCenter(new Vector3())
  const dimension=Math.max(size.x,size.y,size.z)
  if(bounds.isEmpty()||!Number.isFinite(dimension)||dimension<=0||![center.x,center.y,center.z].every(Number.isFinite))throw bad('Модель не содержит видимой геометрии')
  const scale=1.5/dimension
  normalized.scale.setScalar(scale);normalized.position.copy(center).multiplyScalar(-scale)
  normalized.add(scene);group.add(normalized);group.name=bundle.name
  group.updateMatrixWorld(true)
  return group
 }catch(error){disposeModel(group);throw error}
}
export function disposeModel(group){
 if(!group?.traverse||disposedAssets.has(group))return
 disposedAssets.add(group)
 const geometries=new Set(),materials=new Set(),textures=new Set(),images=new Set()
 const collect=object=>{
  if(object.geometry)geometries.add(object.geometry)
  for(const material of Array.isArray(object.material)?object.material:[object.material])if(material){
   materials.add(material)
   for(const value of Object.values(material))if(value?.isTexture)textures.add(value)
   for(const uniform of Object.values(material.uniforms||{}))if(uniform?.value?.isTexture)textures.add(uniform.value)
  }
 }
 group.traverse(collect)
 for(const scene of ownedScenes.get(group)||[])scene.traverse(collect)
 ownedScenes.delete(group)
 for(const geo of geometries)geo.dispose()
 for(const material of materials)material.dispose()
 for(const texture of textures){if(texture.image?.close)images.add(texture.image);texture.dispose()}
 for(const image of images)image.close()
}
function validateHdr(bytes){
 // Read only a bounded header before HDRLoader allocates the decoded pixels.
 const header=new TextDecoder().decode(bytes.subarray(0,8192))
 if(!/^#\?(RADIANCE|RGBE)\r?\n/.test(header)||!/^FORMAT=32-bit_rle_rgbe\r?$/m.test(header))throw bad('Некорректный Radiance HDR')
 const size=/^\s*-Y\s+(\d+)\s+\+X\s+(\d+)\s*$/m.exec(header)
 if(!size)throw bad('Не найден размер Radiance HDR')
 const height=Number(size[1]),width=Number(size[2])
 if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1||width>8192||height>8192||width*height>MAX_HDR_PIXELS)throw bad('Слишком большой HDRI (до 16 Мп)')
}
export async function readHdrFile(file){
 if(ext(file?.name)!=='hdr')throw bad('Выберите файл .hdr Radiance')
 if(!Number.isSafeInteger(file.size)||file.size>MAX_HDR_BYTES)throw bad('HDRI превышает 24 МиБ')
 const bytes=await fileBytes(file);validateHdr(bytes)
 return toData(bytes,mime.hdr)
}
export async function loadHdri(data){
 const allowed=new Set([mime.hdr,'application/octet-stream'])
 if(dataParts(data,allowed).bytes>MAX_HDR_BYTES)throw bad('HDRI превышает 24 МиБ')
 const bytes=decodeData(data,allowed);validateHdr(bytes)
 // HDRLoader is the r180 successor of RGBELoader. Parse directly from local
 // bytes; no URL resolving/fetching is needed for an HDRI.
 const parsed=new HDRLoader().parse(bytes.buffer)
 if(!parsed?.data||!parsed.width||!parsed.height)throw bad('Не удалось прочитать HDRI')
 const texture=new DataTexture(parsed.data,parsed.width,parsed.height,RGBAFormat,parsed.type)
 texture.colorSpace=LinearSRGBColorSpace;texture.minFilter=LinearFilter;texture.magFilter=LinearFilter
 texture.generateMipmaps=false;texture.flipY=true;texture.needsUpdate=true
 return texture
}
