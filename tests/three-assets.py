"""Chromium smoke for actual local glTF image decoding and ownership.
Run against Vite; no external image/model fixtures are used.
"""
import os
from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv('CHROME'),args=['--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    page=browser.new_page()
    remote=[]
    page.on('request',lambda r:remote.append(r.url) if 'example.invalid' in r.url else None)
    page.route('**/three-assets-test',lambda r:r.fulfill(content_type='text/html',body='<!doctype html><title>Asset loader test</title>'))
    page.goto(os.getenv('STUDIO_URL','http://127.0.0.1:5173').rstrip('/')+'/three-assets-test')
    result=page.evaluate('''async()=>{
      const {readModelFiles,loadModel,disposeModel}=await import('/src/three-assets.js')
      const canvas=document.createElement('canvas');canvas.width=canvas.height=2
      const ctx=canvas.getContext('2d');ctx.fillStyle='#ff3300';ctx.fillRect(0,0,2,2)
      ctx.fillStyle='#0044ff';ctx.fillRect(0,0,1,1)
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'))
      const image=new File([blob],'texture.png',{type:'image/png'})
      const data=new Float32Array([0,0,0,1,0,0,0,1,0,0,0,1,0,0,1])
      const bin=new File([data],'mesh.bin')
      const gltf={asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0}],
        meshes:[{primitives:[{attributes:{POSITION:0,TEXCOORD_0:1},material:0}]}],
        materials:[{pbrMetallicRoughness:{baseColorTexture:{index:0}}}],textures:[{source:0}],images:[{uri:'textures/texture.png'}],
        buffers:[{byteLength:data.byteLength,uri:'mesh.bin'}],bufferViews:[{buffer:0,byteOffset:0,byteLength:36},{buffer:0,byteOffset:36,byteLength:24}],
        accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3',min:[0,0,0],max:[1,1,0]},{bufferView:1,componentType:5126,count:3,type:'VEC2'}]}
      const model=value=>new File([JSON.stringify(value)],'mesh.gltf',{type:'model/gltf+json'})
      const bundle=await readModelFiles([model(gltf),bin,image])
      const group=await loadModel(bundle);let material
      group.traverse(o=>{if(o.isMesh)material=o.material})
      if(!material?.map?.image||material.map.image.width!==2||material.map.image.height!==2)throw Error('Local PNG did not decode into material map')
      const output={width:material.map.image.width,height:material.map.image.height,paths:Object.keys(bundle.files)}
      let disposed=0;material.map.addEventListener('dispose',()=>disposed++)
      disposeModel(group);disposeModel(group)
      if(disposed!==1)throw Error('Texture disposal must be unique')
      gltf.images[0].uri='https://example.invalid/texture.png'
      let blocked=false
      try{await readModelFiles([model(gltf),bin,image])}catch{blocked=true}
      if(!blocked)throw Error('Remote texture URI accepted')
      return output
    }''')
    assert result=={'width':2,'height':2,'paths':['textures/texture.png','mesh.bin']} or result=={'width':2,'height':2,'paths':['mesh.bin','textures/texture.png']},result
    assert not remote,remote
    print('Local glTF PNG decoded and disposed; remote texture blocked:',result,flush=True)
    browser.close()
