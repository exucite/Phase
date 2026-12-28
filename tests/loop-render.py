"""Run against Vite on port 5173 with Chromium and Playwright."""
import os
from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROME'), args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    page = browser.new_page()
    page.route('**/loop-test', lambda r: r.fulfill(content_type='text/html', body='<!doctype html><title>Loop tests</title>'))
    page.goto('http://127.0.0.1:5173/loop-test')
    results = page.evaluate('''async () => {
      const {renderer,layer,seamDifference}=await import('/engine.js')
      const canvas=document.createElement('canvas');canvas.width=192;canvas.height=120
      const ctx=canvas.getContext('2d',{alpha:false}),draw=renderer(canvas)
      const loop={enabled:true,start:.5,end:2.5,blend:.25}
      const scene={bg:'#090912',loop,layers:[
       layer('dust','#9ad8ff',{id:'particles',power:75,scale:135,fx:[{id:'delay',name:'Feedback',value:55}]}),
       layer('rings','#ff6d23',{id:'rings',power:60,fx:[{id:'echo',name:'Echo',value:40}],modulations:{angle:{source:'beat',min:0,max:45,division:4}}})
      ]}
      const samples=[]
      const spectrum=t=>{
       const levels=[(Math.sin(t*7)+1)/2,.5,.3,.2,.1,.1,.1,.1]
       Object.defineProperty(levels,'features',{value:{quarter:(Math.cos(t*9)+1)/2}})
       samples.push(t);return levels
      }
      const noLoop={...scene,loop:null}
      const pixels=(project,time,mode='main')=>{
       const lv=spectrum(time)
       if(mode==='node')draw.renderNode(project,'delay',time,lv,spectrum)
       else if(mode==='layer')draw.renderLayer(project,'particles',time,lv,spectrum)
       else draw(project,time,lv,spectrum)
       return ctx.getImageData(0,0,canvas.width,canvas.height)
      }
      const check=(ok,message)=>{if(!ok)throw Error(message)}
      const metrics={}
      for(const mode of ['main','node','layer']){
       const head=pixels(noLoop,.5,mode),tail=pixels(noLoop,2.5-1/30,mode)
       const intro=pixels(noLoop,.25,mode)
       check(seamDifference(intro,pixels(scene,.25,mode)).max===0,'Intro frame altered: '+mode)
       const before=seamDifference(tail,head).mean
       const last=pixels(scene,2.5-1/30,mode)
       const after=seamDifference(last,head).mean
       check(before>.001&&after<before*.15,'Seam failed to improve: '+mode)
       check(after>0,'Last frame must not duplicate first: '+mode)
       check(seamDifference(head,pixels(scene,2.5,mode)).max===0,'Loop endpoint wrong: '+mode)
       check(seamDifference(head,pixels(scene,4.5,mode)).max===0,'Repeated cycle wrong: '+mode)
       check(seamDifference(last,pixels(scene,4.5-1/30,mode)).max===0,'Seam render not deterministic: '+mode)
       const remap=pixels(scene,3.0,mode)
       check(seamDifference(pixels(noLoop,1.0,mode),remap).max===0,'Remapped audiovisual frame mismatch: '+mode)
       metrics[mode]={before,after}
      }
      check(samples.includes(.5)&&samples.includes(1),'spectrum did not receive remapped/head times')
      canvas.width=128;canvas.height=80
      pixels(scene,2.48);draw.dispose();draw.dispose();pixels(scene,.5);draw.dispose()
      return metrics
    }''')
    print(results, flush=True)
    browser.close()
