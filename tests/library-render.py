"""Render all 60 roadmap tools through the real Studio engine (Chromium/WebGL)."""
import os
from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROME'), args=['--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    page = browser.new_page()
    page.route('**/library-render', lambda r: r.fulfill(content_type='text/html', body='<!doctype html><title>Library render</title>'))
    page.goto('http://127.0.0.1:5173/library-render')
    result=page.evaluate('''async()=>{
      const {renderer,layer,release,disposeResources}=await import('/engine.js')
      const {toolCatalog}=await import('/src/tool-library.js')
      const {migrate}=await import('/src/project.js')
      const canvas=document.createElement('canvas');canvas.width=160;canvas.height=120
      const draw=renderer(canvas),ctx=canvas.getContext('2d')
      const pixels=()=>ctx.getImageData(0,0,canvas.width,canvas.height).data
      const difference=(a,b)=>a.reduce((n,x,i)=>n+Math.abs(x-b[i]),0)
      const signal=[.6,.4,.7,.2,.3,.5,.1,.8]
      const bg='#050505'
      const empty=migrate({name:'empty',width:160,height:120,bg,layers:[]})
      draw(empty,0);const blank=pixels()
      const sourceCode=`precision highp float;uniform vec2 size;uniform float time;void main(){
        vec2 u=gl_FragCoord.xy/size;vec2 p=u-.5;float ring=length(p-vec2(.13*sin(time*6.),0.));
        float a=smoothstep(.35,.28,ring)*(.55+.45*sin(u.y*35.));
        vec3 col=vec3(u.x,.35+.35*sin(time*8.+u.y*12.),u.y);gl_FragColor=vec4(col,a);
      }`
      const base=()=>layer('shader','#ffffff',{id:'demo',code:sourceCode,speed:50})
      const session=[]
      try{
        for(const item of toolCatalog){
          const l=item.type==='generator'?layer(item.id,'#d7e5ff',{id:'demo'}):base()
          if(item.type==='effect')l.fx=[{id:'fx',name:item.id,value:75}]
          const p=migrate({name:item.title,width:160,height:120,bg,layers:[l]})
          let delta=0,consistent=true
          for(const t of [.4,.8,1.15]){
            draw(p,t,signal,()=>signal);const out=pixels()
            draw(p,t,signal,()=>signal);consistent&&=difference(out,pixels())===0
            if(item.type==='generator')delta=Math.max(delta,difference(out,blank))
            else {draw({...p,layers:[{...l,fx:[]}]},t,signal,()=>signal);delta=Math.max(delta,difference(out,pixels()))}
          }
          if(!delta||!consistent)throw Error(item.title+': delta='+delta+', deterministic='+consistent)
          session.push({tool:item.title,delta});release({layers:[]})
        }
      }finally{draw.dispose();disposeResources()}
      return session
    }''')
    assert len(result)==60, result
    print('Rendered all 60 catalog tools; nonzero pixel output/change and deterministic replay:', len(result), flush=True)
    browser.close()
