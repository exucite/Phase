"""Actual WebGL2 renderer pixel/lifecycle tests against running Vite."""
import os
from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv('CHROME'),args=['--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    page=browser.new_page()
    page.route('**/three-render-test',lambda r:r.fulfill(content_type='text/html',body='<!doctype html><title>Three renderer</title>'))
    page.goto(os.getenv('BASE_URL','http://127.0.0.1:5173').rstrip('/')+'/three-render-test')
    page.on('console',lambda msg:print('browser:',msg.text,flush=True) if msg.type in ['error','warning'] else None)
    try:
        report=page.evaluate('''async()=>{
          const {drawThree,prepareThree,releaseThree,trimThree,disposeThree,threeStats}=await import('/src/three-renderer.js')
          const {threeKinds,defaultThree}=await import('/src/three-model.js')
          const assert=(ok,message)=>{if(!ok)throw Error(message)}
          assert(!threeStats().context,'module import must not allocate GL context')
          const c=Object.assign(document.createElement('canvas'),{width:192,height:192}),ctx=c.getContext('2d')
          const gls=[],getContext=HTMLCanvasElement.prototype.getContext
          HTMLCanvasElement.prototype.getContext=function(type,...args){const result=getContext.call(this,type,...args);if(type==='webgl2'&&result&&!gls.includes(result))gls.push(result);return result}
          const scene=(kind,additional={})=>({...defaultThree(kind),id:'object',kind,color:'#ef7b32',text:'Faza',scale:100,power:62,...additional})
          function frame(l,t=0,e=0){
           ctx.clearRect(0,0,c.width,c.height);ctx.save();ctx.translate(c.width/2,c.height/2);ctx.scale(c.width/1000,c.height/1000)
           try{assert(drawThree(ctx,l,t,l.power/100,e),'drawThree refused '+l.kind)}finally{ctx.restore()}
           const px=ctx.getImageData(0,0,c.width,c.height).data
           let nonzero=0;for(let i=3;i<px.length;i+=4)if(px[i]>0)nonzero++
           assert(nonzero>0,l.kind+' produced no visible pixels')
           assert(px[3]===0,l.kind+' compositing background not transparent')
           return {uri:c.toDataURL(),coverage:nonzero}
          }
          const kinds=[]
          for(const kind of Object.keys(threeKinds).filter(x=>x!=='three-model')){frame(scene(kind));kinds.push(kind)}
          assert(gls.length===1,'3D must use a single reusable WebGL context: '+gls.length)
          const l=scene('three-torus',{material:'matte'})
          const reference=frame(l,.4)
          assert(frame({...l,camera:'orthographic'},.4).uri!==reference.uri,'Orthographic must differ')
          assert(frame({...l,rotationY:90},.4).uri!==reference.uri,'Object rotation must alter pixels')
          assert(frame({...l,lightIntensity:20,pointIntensity:0},.4).uri!==reference.uri,'Lights must affect actual pixels')
          const audio=scene('three-sphere',{material:'matte',lightAudio:true})
          assert(frame(audio,.4,0).uri!==frame(audio,.4,1).uri,'Audio light must affect pixels')
          const d=frame({...l,modifier:'twist',modifierAmount:90},.4).uri
          assert(d!==reference.uri,'Modifier must alter geometry pixels');frame(l,1.3);assert(frame({...l,modifier:'twist',modifierAmount:90},.4).uri===d,'Modifier seek not deterministic')
          for(const material of ['chrome','glass','liquid','holographic','wireframe','neon','matte','iridescent'])frame({...l,material},.4)
          const dof=frame({...l,depthOfField:100,focusDistance:2},.4)
          assert(dof.uri!==reference.uri,'Depth of field must alter pixels')
          assert(threeStats().postTargets===3,'Depth-of-field targets must be allocated only when requested')
          trimThree();assert(threeStats().postTargets===0&&threeStats().width===1,'trimThree must release post surfaces')
          assert(frame(l,.4).uri===reference.uri,'Renderer redraw after trim changed image')
          // Local GLTF triangle with native green material, all bytes inline.
          const positions=new Float32Array([-.7,-.6,0,.7,-.6,0,0,.7,0]),bytes=new Uint8Array(positions.buffer)
          const base64=a=>btoa(String.fromCharCode(...a))
          const gltf={asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0}],meshes:[{primitives:[{attributes:{POSITION:0},material:0}]}],materials:[{pbrMetallicRoughness:{baseColorFactor:[0,1,0,1],metallicFactor:0,roughnessFactor:1},doubleSided:true}],buffers:[{byteLength:bytes.length,uri:'data:application/octet-stream;base64,'+base64(bytes)}],bufferViews:[{buffer:0,byteOffset:0,byteLength:bytes.length,target:34962}],accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3',min:[-.7,-.6,0],max:[.7,.7,0]}]}
          const model={name:'triangle.gltf',format:'gltf',data:'data:model/gltf+json;base64,'+btoa(JSON.stringify(gltf))}
          const imported=scene('three-model',{id:'asset',model,material:'original',rotationX:0,rotationY:0,cameraElevation:0,orbitSpeed:0})
          const loading=prepareThree({layers:[imported]});releaseThree({layers:[]});await loading
          const native=frame(imported),override=frame({...imported,material:'matte'})
          assert(native.uri!==override.uri,'Native GLTF material must differ from style override')
          assert(threeStats().models===1,'Imported source cache expected one entry')
          const routed=frame({...l,geometryKind:'three-model',geometryModel:model,material:'matte'})
          assert(routed.uri!==reference.uri,'Typed geometry link must use imported mesh')
          const header=new TextEncoder().encode('#?RADIANCE\\nFORMAT=32-bit_rle_rgbe\\n\\n-Y 16 +X 32\\n')
          const hdr=new Uint8Array(header.length+32*16*4);hdr.set(header)
          for(let i=header.length;i<hdr.length;i+=4){hdr[i]=100;hdr[i+1]=60;hdr[i+2]=30;hdr[i+3]=130}
          const hdri='data:image/vnd.radiance;base64,'+base64(hdr)
          const custom={...l,material:'chrome',hdri};await prepareThree({layers:[custom]})
          const customImage=frame(custom).uri,defaultImage=frame({...custom,hdri:null}).uri
          assert(customImage!==defaultImage,'Local HDR must affect PBR environment')
          releaseThree({layers:[]});const released=threeStats()
          assert(released.objects===0&&released.geometries===0&&released.materials===0&&released.models===0&&released.hdrs===0&&released.environments===0&&released.width===1,'Unused 3D assets/resources not released')
          frame(l)
          const ext=gls[0].getExtension('WEBGL_lose_context')
          let restored=false
          if(ext){
           const old=gls[0].canvas
           const lost=new Promise((ok,reject)=>{old.addEventListener('webglcontextlost',ok,{once:true});setTimeout(()=>reject(Error('loss timeout')),5000)})
           ext.loseContext();await lost
           const recovered=new Promise((ok,reject)=>{old.addEventListener('webglcontextrestored',ok,{once:true});setTimeout(()=>reject(Error('restore timeout')),5000)})
           await new Promise(resolve=>setTimeout(resolve,80));ext.restoreContext();await recovered
           assert(frame(l,.4).uri===reference.uri,'3D context restore pixels mismatch');restored=true
          }
          disposeThree();const final=threeStats()
          assert(!final.context&&!final.objects&&!final.models&&!final.hdrs&&!final.estimatedBytes,'Final disposal incomplete')
          HTMLCanvasElement.prototype.getContext=getContext
          return {kinds:kinds.length,contextCountBeforeRestore:1,dofCoverage:dof.coverage,imported:true,hdri:true,restored,disposed:true}
        }''')
        print(report)
    finally:
        browser.close()
