// Named roadmap catalog. Existing project IDs remain unchanged; aliases make
// the old Russian tools and new English library discoverable without migration.
export const toolCollections=[
 {id:'generators',name:'Генераторы',type:'generator',items:[
  ['waveform','Waveform'],['spectrum','Spectrum'],['dust','Particle Field'],['flow','Flow Field'],['perlin','Perlin Noise'],['voronoi','Voronoi'],['fractal','Fractal'],['mandala','Mandala'],['terrain','Terrain'],['tunnel','Tunnel'],['metaballs','Metaballs'],['fluid','Fluid'],['ascii','ASCII'],['grid','Grid'],['oscilloscope','Oscilloscope']]},
 {id:'distortion',name:'Искажения',type:'effect',items:['Displacement Map','Warp','Twist','Ripple','Liquid Distortion','Fisheye','Stretch','Wave Distortion','Polar Coordinates','Kaleidoscope']},
 {id:'light',name:'Свет и оптика',type:'effect',items:['Bloom','Glow','Light Rays','Lens Flare','Chromatic Aberration','Refraction','Halation','Light Leaks']},
 {id:'analog',name:'Аналоговые эффекты',type:'effect',items:['VHS','CRT','Film Grain','Scanlines','Bad TV','Tape Distortion','Analog Noise','Film Burn','Halftone','Dithering']},
 {id:'color',name:'Цветокоррекция',type:'effect',items:['Color Curves','Gradient Map','Duotone','Hue Shift','Posterize','Exposure','Color Balance','Invert']},
 {id:'motion',name:'Движение и накопление',type:'effect',items:['Feedback','Echo','Trails','Motion Blur','Radial Blur','Zoom Blur','Frame Delay','Mirror','Strobe']}
]
export const toolCatalog=toolCollections.flatMap(collection=>collection.items.map(item=>{
 const [id,title]=Array.isArray(item)?item:[item,item]
 return {id,title,collection:collection.id,category:collection.name,type:collection.type}
}))
