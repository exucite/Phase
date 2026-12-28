import {BufferGeometry,Float32BufferAttribute,Vector3} from 'three'

export const MAX_SUBDIVISION_TRIANGLES=160000
const unit=x=>Math.max(0,Math.min(1,Number.isFinite(+x)?+x:0))
const amount=l=>unit((l.modifierAmount??l.amount??0)/100)
const speed=l=>unit((l.modifierSpeed??l.speed??50)/100)
const attrs=geometry=>Object.entries(geometry.attributes)
const triangleCount=g=>Math.floor((g.index?.count??g.attributes.position.count)/3)

// Refine each triangle into four; shared edges reuse their midpoint indices.
// Duplicated source vertices (e.g. UV/normal seams) stay distinct. Interpolate
// all ordinary vertex attributes, except discrete joint indices. Preserve the
// original material groups and normal/UV seams. Never dispose the input.
function refine(source){
 const index=source.index,triangles=triangleCount(source)
 const attributes=attrs(source)
 const values=Object.fromEntries(attributes.map(([name,attr])=>[name,Array.from({length:attr.count*attr.itemSize},(_,i)=>attr.getComponent(Math.floor(i/attr.itemSize),i%attr.itemSize))]))
 const edges=new Map(),output=[]
 let count=source.attributes.position.count
 function mid(a,b){
  const key=a<b?`${a}:${b}`:`${b}:${a}`
  if(edges.has(key))return edges.get(key)
  const id=count++;edges.set(key,id)
  for(const [name,attr] of attributes){
   const arr=values[name],n=attr.itemSize,base=arr.length
   for(let j=0;j<n;j++)arr.push(name==='skinIndex'?arr[a*n+j]:(arr[a*n+j]+arr[b*n+j])*.5)
   if(name==='normal'&&n===3){
    const len=Math.hypot(arr[base],arr[base+1],arr[base+2])
    if(len>1e-10)for(let j=0;j<3;j++)arr[base+j]/=len
   }
  }
  return id
 }
 for(let t=0;t<triangles;t++){
  const i=t*3,a=index?index.getX(i):i,b=index?index.getX(i+1):i+1,c=index?index.getX(i+2):i+2
  const ab=mid(a,b),bc=mid(b,c),ca=mid(c,a)
  output.push(a,ab,ca,ab,b,bc,ca,bc,c,ab,bc,ca)
 }
 const refined=new BufferGeometry()
 for(const [name,attr] of attributes)refined.setAttribute(name,new Float32BufferAttribute(values[name],attr.itemSize))
 refined.setIndex(output)
 for(const group of source.groups)refined.addGroup(group.start*4,group.count*4,group.materialIndex)
 refined.setDrawRange(source.drawRange.start*4,Number.isFinite(source.drawRange.count)?source.drawRange.count*4:Infinity)
 return refined
}

/** Returns an owned, independently mutable geometry. Input remains owned by
 * the caller (including when refining or converting indexed faces). Rebuild
 * state when modifier mode or subdivision amount changes; dispose its geometry
 * when invalidating a cached mesh. Native GLTF skin/morph animation is not
 * evaluated here: modifiers operate on the static position geometry.
 */
export function createModifierState(geometry,l={}){
 let owned=geometry.clone()
 const mode=l.modifier??'none'
 if(mode==='explode'&&owned.index){const expanded=owned.toNonIndexed();owned.dispose();owned=expanded}
 if(mode==='subdivide'){
  const steps=Math.max(1,Math.ceil(amount(l)*2))
  for(let i=0;i<steps&&triangleCount(owned)*4<=MAX_SUBDIVISION_TRIANGLES;i++){
   const next=refine(owned);owned.dispose();owned=next
  }
 }
 if(!owned.attributes.normal)owned.computeVertexNormals()
 owned.computeBoundingBox();owned.computeBoundingSphere()
 const pos=owned.attributes.position,normal=owned.attributes.normal
 // Read via getX etc. because GLTF can provide interleaved attributes.
 const base=new Float32Array(pos.count*3),normals=new Float32Array(pos.count*3)
 for(let i=0;i<pos.count;i++){
  base.set([pos.getX(i),pos.getY(i),pos.getZ(i)],i*3)
  normals.set([normal.getX(i),normal.getY(i),normal.getZ(i)],i*3)
 }
 // Make the mutable streams independent even when an imported attribute is
 // interleaved or normalized. Other streams and material groups stay cloned.
 owned.setAttribute('position',new Float32BufferAttribute(base.slice(),3))
 owned.setAttribute('normal',new Float32BufferAttribute(normals.slice(),3))
 const center=owned.boundingBox.getCenter(new Vector3()),size=owned.boundingBox.getSize(new Vector3())
 const radius=Math.max(1e-6,owned.boundingSphere.radius),height=Math.max(1e-6,size.y*.5)
 const directions=mode==='explode'?new Float32Array(base.length):null
 if(directions){
  const a=new Vector3(),b=new Vector3(),c=new Vector3(),dir=new Vector3(),edge=new Vector3()
  for(let i=0;i+8<base.length;i+=9){
   a.fromArray(base,i);b.fromArray(base,i+3);c.fromArray(base,i+6)
   dir.copy(a).add(b).add(c).multiplyScalar(1/3).sub(center)
   if(dir.lengthSq()<1e-10)dir.copy(b).sub(a).cross(edge.copy(c).sub(a))
   if(dir.lengthSq()<1e-10)dir.set(0,1,0)
   dir.normalize()
   for(let j=0;j<3;j++)dir.toArray(directions,i+j*3)
  }
 }
 return {geometry:owned,base,normals,center,size,radius,height,directions,mode,dirty:false}
}

/** Stateless per-frame deformation. Every vertex is derived from the cached
 * base, never the previous frame, so seeking and export are reproducible. */
export function applyModifier(state,l={},t=0,e=0){
 const {geometry,base,normals,center,radius,height,directions}=state
 const mode=l.modifier??'none',a=amount(l),rate=speed(l),energy=unit(e)
 const phase=(Number.isFinite(t)?t:0)*rate*3
 const active=a>0&&mode!=='none'&&mode!=='subdivide'&&(mode!=='audio'||energy>0)
 const pos=geometry.attributes.position
 if(!active){
  if(state.dirty){pos.array.set(base);pos.needsUpdate=true;geometry.attributes.normal.array.set(normals);geometry.attributes.normal.needsUpdate=true;geometry.computeBoundingBox();geometry.computeBoundingSphere();state.dirty=false}
  return geometry
 }
 for(let i=0;i<base.length;i+=3){
  const x=base[i]-center.x,y=base[i+1]-center.y,z=base[i+2]-center.z
  const nx=normals[i],ny=normals[i+1],nz=normals[i+2]
  const qx=x/radius,qy=y/radius,qz=z/radius
  let X=x,Y=y,Z=z
  switch(mode){
   case 'noise':{
    const d=a*radius*.18*(Math.sin(qx*6.2+phase+Math.sin(qy*4.1))*Math.cos(qz*5.7-phase*.7)+.35*Math.sin(qy*11.+qx*4.2-phase))
    X+=nx*d;Y+=ny*d;Z+=nz*d;break
   }
   case 'twist':{
    const angle=y/height*a*Math.PI*(.75+.25*Math.cos(phase)),cs=Math.cos(angle),sn=Math.sin(angle)
    X=x*cs-z*sn;Z=x*sn+z*cs;break
   }
   case 'bend':{
    const k=a*1.35/height*(.8+.2*Math.cos(phase)),angle=y*k,cs=Math.cos(angle),sn=Math.sin(angle)
    X=x*cs+(1-cs)/k;Y=(1/k-x)*sn;break
   }
   case 'explode':{
    const d=a*radius*.48*(.85+.15*Math.cos(phase))
    X+=(directions?.[i]??nx)*d;Y+=(directions?.[i+1]??ny)*d;Z+=(directions?.[i+2]??nz)*d;break
   }
   case 'audio':{
    const d=a*energy*radius*.38*(.65+.35*Math.cos(qy*8.-phase))
    X+=nx*d;Y+=ny*d;Z+=nz*d;break
   }
   case 'morph':{
    const len=Math.hypot(x,y,z),mix=a*(.8+.2*Math.cos(phase)),r=radius*.82
    if(len>1e-9){const scale=1+(r/len-1)*mix;X=x*scale;Y=y*scale;Z=z*scale}break
   }
   case 'vertex':{
    const wave=a*radius*.24*Math.sin(qx*6.3+phase+qy*2.7)
    Y+=wave;Z+=wave*.45*Math.cos(qz*5.-phase*.5);break
   }
  }
  pos.setXYZ(i/3,X+center.x,Y+center.y,Z+center.z)
 }
 pos.needsUpdate=true;geometry.computeVertexNormals();geometry.computeBoundingBox();geometry.computeBoundingSphere();state.dirty=true
 return geometry
}
