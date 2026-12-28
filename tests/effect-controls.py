"""Run against Vite with Python Playwright and Chromium (CHROME optional)."""
import os
from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROME'), args=['--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    page = browser.new_page()
    page.route('**/effect-controls-test', lambda r: r.fulfill(content_type='text/html', body='<!doctype html><title>Effect controls</title>'))
    page.goto(os.getenv('BASE_URL','http://127.0.0.1:5173').rstrip('/')+'/effect-controls-test')
    report=page.evaluate('''async()=>{
      const {renderer,layer}=await import('/engine.js')
      const {connectTyped}=await import('/src/typed-ports.js')
      const canvas=()=>Object.assign(document.createElement('canvas'),{width:192,height:128})
      const c=canvas(),r=renderer(c),ref=canvas(),rr=renderer(ref)
      const image=ctx=>ctx.toDataURL(),pixels=ctx=>ctx.getContext('2d').getImageData(0,0,ctx.width,ctx.height).data
      const assert=(ok,message)=>{if(!ok)throw Error(message)}
      const source=layer('type','#ff0000',{id:'src',text:'MMMM',scale:180,band:0})
      const fx=(extra={})=>({id:'f',name:'Инверсия',value:100,...extra})
      const project=(f,layers=[])=>({bg:'#000000',layers:[...layers,{...source,fx:f?[f]:[]}]})
      rr(project(null),0);const plain=image(ref),base=pixels(ref)
      rr(project(fx()),0);const full=image(ref)
      assert(plain!==full,'Inversion must change source')
      r(project(fx({mix:0})),0);assert(image(c)===plain,'Mix zero must be exact input')
      r(project(fx({mix:100})),0);assert(image(c)===full,'Explicit full mix must match legacy')
      r(project(fx({mix:50})),0);const mix=pixels(c)
      let solid=0
      for(let i=0;i<base.length;i+=4)if(base[i]>250&&base[i+1]<4&&base[i+2]<4){
        solid++;assert([mix[i],mix[i+1],mix[i+2]].every(x=>Math.abs(x-128)<4),'Half mix must crossfade red/cyan')
      }
      assert(solid>5,'Need opaque glyph pixels')
      r(project(fx({blend:'multiply'})),0);const blended=pixels(c)
      assert(blended.some((x,i)=>i%4!==3&&x!==mix[i]),'Blend mode must affect pixels')
      const mask=layer('type','#ffffff',{id:'mask',text:'M',scale:120,band:0,hidden:true})
      rr({bg:'#000000',layers:[{...mask,hidden:false}]},0);const maskPixels=pixels(ref)
      r(project(fx({maskFrom:'mask'}),[mask]),0);const masked=pixels(c)
      let covered=0,uncovered=0
      for(let i=0;i<base.length;i+=4)if(base[i]>250&&base[i+1]<4&&base[i+2]<4){
       if(maskPixels[i]>250){covered++;assert(masked[i]<5&&masked[i+1]>250&&masked[i+2]>250,'Opaque mask applies effect')}
       if(maskPixels[i]<4){uncovered++;assert(masked[i]>250&&masked[i+1]<5&&masked[i+2]<5,'Transparent mask preserves original')}
      }
      assert(covered>0&&uncovered>0,'Need both mask areas')
      const animated=fx({value:20,keys:[{time:0,value:0,ease:'Linear'},{time:2,value:100,ease:'Linear'}],band:1,response:50})
      const anim=project(animated),saved=JSON.stringify(anim)
      r(anim,1,[.5]);rr(project(fx({value:75})),1);assert(image(c)===image(ref),'Keyframe+audio must equal static 75%')
      r(anim,0,[0]);r(anim,1,[.5]);assert(image(c)===image(ref)&&JSON.stringify(anim)===saved,'Animated strength deterministic and nonmutating')
      const moving={...source,text:'M',scale:100,keys:{x:[{time:0,value:20,ease:'Linear'},{time:1,value:80,ease:'Linear'}]}}
      const temporal=[]
      for(const name of ['Echo','Trails','Motion Blur','Frame Delay']){
        const f={id:'a',name,value:75},legacy={bg:'#000000',layers:[{...moving,fx:[f]}]}
        rr(legacy,.8);const img=image(ref);rr(legacy,.2);rr(legacy,.8);assert(image(ref)===img,'Legacy seek '+name)
        const graph={bg:'#000000',layers:[{...moving,hidden:true},{...moving,id:'dest',text:'N',fx:[{...f,inputFrom:'src'}]}]}
        r(graph,.8);assert(image(c)===img,'DAG equivalent '+name)
        r(graph,.3);r(graph,.8);assert(image(c)===img,'DAG seek '+name)
        rr({bg:'#000000',layers:[moving]},.8);const identity=image(ref);assert(identity!==img,'Temporal must change image '+name)
        f.value=0;graph.layers[1].fx[0].value=0;rr(legacy,.8);r(graph,.8);assert(image(ref)===identity&&image(c)===identity,'Zero strength '+name)
        graph.layers[1].fx[0].value=75;graph.layers[1].fx[0].mix=0;r(graph,.8);assert(image(c)===identity,'Mix zero '+name)
        graph.layers[1].fx[0].mix=50;r(graph,.8);assert(image(c)!==identity&&image(c)!==img,'Temporal mix half '+name)
        temporal.push(name)
      }
      const typed={bg:'#000000',layers:[{...moving,hidden:true,band:1},layer('type','#00ff00',{id:'dest',text:'M',band:0})]}
      for(const type of ['color','vector','geometry','trigger'])assert(connectTyped(typed,type,'src','dest'),'Typed link '+type)
      r(typed,.8,[.8]);rr({bg:'#000000',layers:[moving]},.8);assert(image(c)===image(ref),'Typed routes active mismatch')
      r(typed,.8,[.5]);rr({bg:'#000000',layers:[]},.8);assert(image(c)===image(ref),'Trigger must gate opacity')
      r.dispose();rr.dispose()
      return {solidPixels:solid,maskCovered:covered,maskUncovered:uncovered,temporal,typed:true,keyframes:true,audio:true,mix:true}
    }''')
    print(report)
    browser.close()
