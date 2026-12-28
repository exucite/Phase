import * as THREE from 'three'

const kinds=new Set(['three-sphere','three-cube','three-torus','three-knot','three-plane',
 'three-cylinder','three-icosahedron','three-parametric','three-text','three-points'])
const detailOf=l=>Math.round(Math.max(1,Math.min(5,Number.isFinite(l?.detail)?l.detail:3)))
const textOf=l=>Array.from((typeof l?.text==='string'?l.text:'ФАЗА').trim().replace(/\s+/gu,' ')||'ФАЗА').slice(0,32).join('')
const seedOf=l=>Number.isFinite(l?.seed)?Math.trunc(l.seed)>>>0:0x9e3779b9
export function geometryKey(kind,l={}){
 if(!kinds.has(kind))throw RangeError('Unknown 3D geometry: '+kind)
 // Separate keys for the only parameters which affect topology; transforms,
 // materials, lighting and audio modulation don't invalidate mesh caches.
 return JSON.stringify([kind,detailOf(l),kind==='three-text'?textOf(l):null,kind==='three-points'?seedOf(l):null])
}

function normalize(geometry){
 geometry.computeBoundingBox()
 const center=geometry.boundingBox.getCenter(new THREE.Vector3())
 geometry.translate(-center.x,-center.y,-center.z)
 geometry.computeBoundingSphere()
 const radius=geometry.boundingSphere.radius
 if(radius>1e-8)geometry.scale(.75/radius,.75/radius,.75/radius)
 geometry.computeBoundingBox()
 geometry.computeBoundingSphere()
 return geometry
}

function parametric(detail){
 // Open twisted saddle with ripple folds, a continuous 2D topology and
 // smooth normals. The position and UV domain include both outer edges.
 const segments=12+detail*10,width=segments+1
 const positions=[],uvs=[],indices=[]
 for(let j=0;j<=segments;j++)for(let i=0;i<=segments;i++){
  const u=i/segments,v=j/segments
  const x=2*u-1,z=2*v-1,theta=z*1.35
  const y=.38*Math.sin(x*5.7+z*2.15)*Math.cos(z*4.6)+.22*x*z
  positions.push(x*Math.cos(theta)-y*Math.sin(theta),
   x*Math.sin(theta)+y*Math.cos(theta),z*.87)
  uvs.push(u,v)
  if(i<segments&&j<segments){
   const a=j*width+i,b=a+1,c=a+width,d=c+1
   indices.push(a,c,b,b,c,d)
  }
 }
 const g=new THREE.BufferGeometry()
 g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3))
 g.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2))
 g.setIndex(indices)
 g.computeVertexNormals()
 return g
}

function seeded(seed){
 let state=seed
 return ()=>{
  state=(state+0x6d2b79f5)>>>0
  let t=Math.imul(state^(state>>>15),state|1)
  t^=t+Math.imul(t^(t>>>7),t|61)
  return ((t^(t>>>14))>>>0)/4294967296
 }
}
function points(detail,seed){
 const random=seeded(seed)
 const count=240*detail*detail
 const positions=new Float32Array(count*3)
 const uv=new Float32Array(count*2)
 // Multi-arm spiral cloud, with a round central cluster and a tapered
 // vertical distribution. Pure seeded random numbers keep it repeatable.
 for(let i=0;i<count;i++){
  const arm=i%5
  const r=Math.sqrt(random()),angle=arm*Math.PI*2/5+r*5.7+(random()-.5)*(.36+.25*r)
  const thickness=(1-r)*.42+.035
  const x=r*Math.cos(angle),z=r*Math.sin(angle),y=(random()+random()-1)*thickness
  const n=i*3,k=i*2
  positions[n]=x;positions[n+1]=y;positions[n+2]=z
  uv[k]=(x+1)*.5;uv[k+1]=(z+1)*.5
 }
 const g=new THREE.BufferGeometry()
 g.setAttribute('position',new THREE.BufferAttribute(positions,3))
 g.setAttribute('uv',new THREE.BufferAttribute(uv,2))
 return g
}

// No downloaded fonts or glyph libraries. Browser uses its own sans-serif
// text rasterizer, including system Cyrillic fallback; extrude the binary
// glyph silhouettes into true indexed quads. This preserves holes and glyph
// gaps. Node tests lack Canvas, so use a bounded, deterministic bitmap fallback.
const bitmap={
 'Ф':['00100','01110','10101','10101','01110','00100','00100'],
 'А':['01110','10001','10001','11111','10001','10001','10001'],
 'З':['11110','00001','00001','01110','00001','00001','11110'],
 'A':['01110','10001','10001','11111','10001','10001','10001'],
 'B':['11110','10001','10001','11110','10001','10001','11110'],
 'C':['01111','10000','10000','10000','10000','10000','01111'],
 'I':['11111','00100','00100','00100','00100','00100','11111'],
 'O':['01110','10001','10001','10001','10001','10001','01110'],
 'T':['11111','00100','00100','00100','00100','00100','00100'],
 'X':['10001','10001','01010','00100','01010','10001','10001'],
 ' ':['00000','00000','00000','00000','00000','00000','00000']
}
const placeholder=['11111','10001','10011','10101','11001','10001','11111']
function bitmapMask(text,detail){
 const chars=Array.from(text.toUpperCase()),scale=detail
 const w=Math.min(6*chars.length*scale,960),h=7*scale
 const mask=new Uint8Array(w*h)
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=Math.floor(x/(6*scale)),gx=Math.floor(x/scale)%6
  const glyph=bitmap[chars[i]]||placeholder
  if(gx<5&&glyph[Math.floor(y/scale)][gx]==='1')mask[y*w+x]=1
 }
 return {mask,w,h}
}
function browserMask(text,detail){
 const fontPx=16+8*detail
 let canvas
 if(typeof OffscreenCanvas!=='undefined')canvas=new OffscreenCanvas(2,2)
 else if(typeof document!=='undefined')canvas=document.createElement('canvas')
 else return null
 const c=canvas.getContext('2d',{willReadFrequently:true})
 if(!c)return null
 const font='bold '+fontPx+'px Arial, sans-serif'
 c.font=font
 const metrics=c.measureText(text)
 const w=Math.min(320,Math.max(4,Math.ceil(metrics.width)+6)),h=Math.ceil(fontPx*1.5)+4
 canvas.width=w;canvas.height=h
 c.font=font
 c.fillStyle='#fff'
 c.textAlign='center'
 c.textBaseline='middle'
 c.fillText(text,w/2,h/2,w-4)
 const rgba=c.getImageData(0,0,w,h).data
 const mask=new Uint8Array(w*h)
 for(let i=0;i<mask.length;i++)mask[i]=rgba[4*i+3]>=110?1:0
 return {mask,w,h}
}
function crop({mask,w,h}){
 let x0=w,x1=-1,y0=h,y1=-1
 for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(mask[y*w+x]){
  x0=Math.min(x,x0);x1=Math.max(x,x1);y0=Math.min(y,y0);y1=Math.max(y,y1)
 }
 if(x1<0)return null
 const width=x1-x0+1,height=y1-y0+1
 const result=new Uint8Array(width*height)
 for(let y=0;y<height;y++)result.set(mask.subarray((y+y0)*w+x0,(y+y0)*w+x1+1),y*width)
 return {mask:result,w:width,h:height}
}
function textGeometry(text,detail){
 const raster=crop(browserMask(text,detail)||bitmapMask(text,detail))||crop(bitmapMask('ФАЗА',detail))
 const {mask,w,h}=raster,depth=Math.max(w,h)*.07
 const front=depth/2,back=-front
 const positions=[],uvs=[],indices=[]
 const occupied=(x,y)=>x>=0&&x<w&&y>=0&&y<h&&mask[y*w+x]!==0
 const point=(x,y,z)=>[x,h-y,z]
 function face(a,b,c,d,reverse=false){
  const n=positions.length/3,vertices=reverse?[d,c,b,a]:[a,b,c,d]
  for(const [x,y,z] of vertices){positions.push(x,y,z);uvs.push(x/w,y/h)}
  indices.push(n,n+1,n+2,n,n+2,n+3)
 }
 // Merge front/back runs on each scanline instead of one plane per pixel.
 for(let y=0;y<h;y++){
  for(let x=0;x<w;){
   if(!occupied(x,y)){x++;continue}
   const start=x
   while(occupied(x,y))x++
   const a=point(start,y+1,front),b=point(x,y+1,front),c=point(x,y,front),d=point(start,y,front)
   face(a,b,c,d)
   face(point(start,y+1,back),point(x,y+1,back),point(x,y,back),point(start,y,back),true)
  }
  // Extrude horizontal contour runs, including counters inside the glyph.
  for(const [neighbor,edgeY,reverse] of [[y-1,y,false],[y+1,y+1,true]]){
   for(let x=0;x<w;){
    if(!occupied(x,y)||occupied(x,neighbor)){x++;continue}
    const start=x
    while(occupied(x,y)&&!occupied(x,neighbor))x++
    face(point(start,edgeY,back),point(start,edgeY,front),point(x,edgeY,front),point(x,edgeY,back),reverse)
   }
  }
 }
 for(let x=0;x<w;x++){
  for(const [neighbor,edgeX,reverse] of [[x-1,x,false],[x+1,x+1,true]]){
   for(let y=0;y<h;){
    if(!occupied(x,y)||occupied(neighbor,y)){y++;continue}
    const start=y
    while(occupied(x,y)&&!occupied(neighbor,y))y++
    face(point(edgeX,y,back),point(edgeX,y,front),point(edgeX,start,front),point(edgeX,start,back),reverse)
   }
  }
 }
 const g=new THREE.BufferGeometry()
 g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3))
 g.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2))
 g.setIndex(indices)
 g.computeVertexNormals()
 return g
}

export function createGeometry(kind,l={}){
 if(!kinds.has(kind))throw RangeError('Unknown 3D geometry: '+kind)
 const detail=detailOf(l)
 let geometry
 switch(kind){
  case 'three-sphere':geometry=new THREE.SphereGeometry(1,16+detail*12,12+detail*6);break
  case 'three-cube':geometry=new THREE.BoxGeometry(1,1,1,detail,detail,detail);break
  case 'three-torus':geometry=new THREE.TorusGeometry(.78,.28,10+detail*4,24+detail*20);break
  case 'three-knot':geometry=new THREE.TorusKnotGeometry(.66,.20,48+detail*28,8+detail*4,2,3);break
  case 'three-plane':geometry=new THREE.PlaneGeometry(1.5,1.5,4+detail*8,4+detail*8);break
  case 'three-cylinder':geometry=new THREE.CylinderGeometry(.73,.73,1.45,16+detail*12,detail);break
  case 'three-icosahedron':geometry=new THREE.IcosahedronGeometry(1,detail-1);break
  case 'three-parametric':geometry=parametric(detail);break
  case 'three-text':geometry=textGeometry(textOf(l),detail);break
  case 'three-points':geometry=points(detail,seedOf(l));break
 }
 return normalize(geometry)
}
