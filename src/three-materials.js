import {
 MeshPhysicalMaterial, PointsMaterial, NormalBlending, AdditiveBlending
} from 'three'

// Slider midpoint keeps the material preset's physical character. Extremes
// allow explicit non-metal/fully metal and smooth/rough overrides.
const clamp=(n,min,max)=>Math.max(min,Math.min(max,n))
const finite=(n,fallback)=>Number.isFinite(n)?n:fallback
export function presetOverride(base,value){
 const u=clamp(finite(value,50)/100,0,1)
 return u<=.5?base*u*2:base+(1-base)*(u-.5)*2
}
const base={
 roughness:.5,metalness:0,envMapIntensity:1,clearcoat:0,clearcoatRoughness:.2,
 transmission:0,thickness:0,ior:1.5,iridescence:0,iridescenceIOR:1.3,
 iridescenceThicknessRange:[100,400],anisotropy:0,specularIntensity:1,
 transparent:false,opacity:1,depthWrite:true,wireframe:false,emissiveIntensity:0,
 attenuationDistance:Infinity,toneMapped:true
}
export const materialPresets={
 chrome:{roughness:.08,metalness:1,envMapIntensity:1.7,clearcoat:.32,clearcoatRoughness:.04},
 glass:{roughness:.12,metalness:0,envMapIntensity:1.35,transmission:.84,thickness:.42,ior:1.46,
  transparent:true,opacity:.9,depthWrite:false,attenuationDistance:1.6,clearcoat:.8,clearcoatRoughness:.05},
 liquid:{roughness:.19,metalness:.94,envMapIntensity:1.5,clearcoat:1,clearcoatRoughness:.06,
  anisotropy:.28},
 holographic:{roughness:.29,metalness:.38,envMapIntensity:1.2,iridescence:1,iridescenceIOR:1.73,
  iridescenceThicknessRange:[180,560],clearcoat:.65,clearcoatRoughness:.12,emissiveIntensity:.3,
  transparent:true,opacity:.78,depthWrite:false},
 wireframe:{roughness:.55,metalness:0,envMapIntensity:.35,wireframe:true,emissiveIntensity:.55,toneMapped:false},
 neon:{roughness:.38,metalness:.12,envMapIntensity:.45,emissiveIntensity:1.7,toneMapped:false},
 matte:{roughness:.92,metalness:0,envMapIntensity:.32,specularIntensity:.4},
 iridescent:{roughness:.23,metalness:.68,envMapIntensity:1.4,iridescence:.9,
  iridescenceIOR:1.32,iridescenceThicknessRange:[100,350],clearcoat:.55,clearcoatRoughness:.08}
}
function kind(layer){
 const style=String(layer?.material??'chrome').toLowerCase().replace(/ /g,'-')
 if(style==='liquid-metal')return 'liquid'
 return Object.hasOwn(materialPresets,style)?style:'matte'
}
export function materialKey(layer,points=false){return (points?'points:':'mesh:')+(layer?.material==='original'?'original':kind(layer))}
function styleFor(layer){return {...base,...materialPresets[kind(layer)]}}
function setTint(target,layer,style,time,energy){
 target.set(layer?.color??'#ffffff')
 if(style==='holographic')target.offsetHSL(.12*Math.sin(time*.7)+energy*.04,.12,.08)
 else if(style==='iridescent')target.offsetHSL(.045*Math.sin(time*.4),.04,.02)
}
const pointPresets={
 chrome:{size:.045,opacity:.92},glass:{size:.065,opacity:.38},liquid:{size:.07,opacity:.86},
 holographic:{size:.07,opacity:.72,add:true},wireframe:{size:.025,opacity:.95},neon:{size:.065,opacity:.9,add:true},
 matte:{size:.04,opacity:1},iridescent:{size:.055,opacity:.92}
}
export function createMaterial(layer,points=false){
 const material=points?new PointsMaterial():new MeshPhysicalMaterial()
 updateMaterial(material,layer,0,0,points)
 return material
}
export function updateMaterial(material,layer,time=0,energy=0,points=false){
 const t=finite(time,0),e=clamp(finite(energy,0),0,2)
 const style=kind(layer),key=materialKey(layer,points)
 const changed=material.userData.phaseMaterial!==key
 const preset=styleFor(layer)
 if(points){
  const point=pointPresets[style]
  if(changed){
   material.transparent=point.opacity<1||!!point.add
   material.depthWrite=!material.transparent
   material.opacity=point.opacity
   material.blending=point.add?AdditiveBlending:NormalBlending
   material.toneMapped=preset.toneMapped
   material.sizeAttenuation=true
  }
  material.size=point.size*(.6+clamp(finite(layer?.power,62),0,100)/100*.8+e*.2)
  setTint(material.color,layer,style,t,e)
 }else{
  if(changed){
   // Static shader features only change when switching styles. Per-frame audio
   // and animation update uniforms/properties, not the material/program.
   for(const prop of ['envMapIntensity','clearcoat','clearcoatRoughness','transmission','thickness','ior',
    'iridescence','iridescenceIOR','anisotropy','specularIntensity','transparent','opacity','depthWrite',
    'wireframe','attenuationDistance','toneMapped'])material[prop]=preset[prop]
   material.iridescenceThicknessRange=preset.iridescenceThicknessRange.slice()
   material.roughness=preset.roughness;material.metalness=preset.metalness
   material.emissiveIntensity=preset.emissiveIntensity
  }
  const roughSlider=clamp(finite(layer?.roughness,50),0,100)
  const liquidDrift=style==='liquid'?.025*Math.sin(t*.9)*(1-Math.abs(roughSlider-50)/50):0
  material.roughness=clamp(presetOverride(preset.roughness,roughSlider)+liquidDrift,0,1)
  material.metalness=presetOverride(preset.metalness,layer?.metalness)
  material.anisotropyRotation=style==='liquid'?t*.45:0
  setTint(material.color,layer,style,t,e)
  if(style==='glass')material.attenuationColor.copy(material.color)
  else material.attenuationColor.set(0xffffff)
  if(style==='neon'||style==='wireframe'||style==='holographic')material.emissive.copy(material.color)
  else material.emissive.set(0)
  material.emissiveIntensity=style==='neon'?preset.emissiveIntensity+e*1.3:
   style==='holographic'?preset.emissiveIntensity+e*.25:preset.emissiveIntensity
  if(style==='holographic'){
   material.iridescenceThicknessRange[0]=180+60*Math.sin(t*.9)
   material.iridescenceThicknessRange[1]=560+100*Math.sin(t*.6+1)
  }
 }
 if(changed){
  material.userData.phaseMaterial=key
  material.needsUpdate=true
 }
 return material
}
