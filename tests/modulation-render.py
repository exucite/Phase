"""Exercise decoded PCM and modulation against actual Chromium canvas pixels."""
import os
from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROME'),args=['--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    page = browser.new_page()
    page.route('**/modulation-render-test',lambda r:r.fulfill(content_type='text/html',body='<!doctype html><title>Modulation render</title>'))
    page.goto(os.getenv('BASE_URL','http://127.0.0.1:5173').rstrip('/')+'/modulation-render-test')
    try:
        report=page.evaluate('''async()=>{
          const {renderer,layer}=await import('/engine.js')
          const sound=await import('/sound.js')
          const m=(source,extra={})=>({source,min:0,max:100,sensitivity:100,attack:0,release:0,smoothing:0,rate:1,...extra})
          const assert=(ok,message)=>{if(!ok)throw Error(message)}
          // Two pure calibration tones, not a musical recording. 80 Hz for one
          // second, then 2 kHz for a second, encoded as PCM WAV for sound.load.
          const rate=24000,count=2*rate,buf=new ArrayBuffer(44+count*2),view=new DataView(buf)
          const ascii=(offset,s)=>[...s].forEach((ch,i)=>view.setUint8(offset+i,ch.charCodeAt(0)))
          ascii(0,'RIFF');view.setUint32(4,36+count*2,true);ascii(8,'WAVE');ascii(12,'fmt ');view.setUint32(16,16,true)
          view.setUint16(20,1,true);view.setUint16(22,1,true);view.setUint32(24,rate,true);view.setUint32(28,rate*2,true);view.setUint16(32,2,true);view.setUint16(34,16,true)
          ascii(36,'data');view.setUint32(40,count*2,true)
          for(let i=0;i<count;i++){const hz=i<rate?80:2000;view.setInt16(44+2*i,Math.round(25000*Math.sin(2*Math.PI*hz*i/rate)),true)}
          assert(await sound.load(new Blob([buf],{type:'audio/wav'})),'Synthetic audio must decode and analyze')
          const spectrum=t=>sound.spectrum(t,120)
          const analyzedSampleRate=sound.audioInfo().sampleRate,bass=spectrum(.5).features.bandAt(60,120),treble=spectrum(1.5).features.bandAt(60,120)
          assert(bass>.8&&treble<.05,'Custom band must distinguish calibrated PCM: '+bass+'/'+treble)
          assert(spectrum(.5).features.bins?.length>0&&spectrum(.5).features.waveform?.length>0,'Detailed features missing')
          const canvas=()=>Object.assign(document.createElement('canvas'),{width:192,height:128})
          const c=canvas(),r=renderer(c),ref=canvas(),rr=renderer(ref)
          function frame(render,p,t){render(p,t,spectrum(t),spectrum)}
          const project=(l,extra={})=>({bg:'#000000',layers:[l],...extra})
          const base=layer('type','#ff0000',{id:'src',text:'M',scale:150,band:0})
          const audible=project({...base,band:1,response:100,target:'opacity',modulations:{opacity:m('range',{low:60,high:120})}})
          frame(r,audible,.5);frame(rr,project({...base,opacity:bass*100}),.5);assert(c.toDataURL()===ref.toDataURL(),'Actual bass opacity or double legacy modulation')
          const loud=c.toDataURL();frame(r,audible,1.5);frame(rr,project({...base,opacity:treble*100}),1.5);assert(c.toDataURL()===ref.toDataURL()&&c.toDataURL()!==loud,'Actual treble opacity mismatch')
          frame(r,audible,.5);assert(c.toDataURL()===loud,'Range seek mismatch')
          // Actual frame spectrum plus nonzero attack/release must remain pure.
          const envelope=project({...base,modulations:{opacity:m('range',{low:60,high:120,attack:100,release:400,smoothing:25})}})
          frame(r,envelope,1.2);const tail=c.toDataURL();frame(r,envelope,.1);frame(r,envelope,1.2);frame(rr,envelope,1.2)
          assert(c.toDataURL()===tail&&ref.toDataURL()===tail,'Envelope seek/fresh export mismatch')
          const effected=project({...base,fx:[{id:'fx',name:'Инверсия',value:100,band:1,response:100,modulation:m('range',{low:60,high:120})}]})
          frame(r,effected,1.5);frame(rr,project({...base,fx:[{id:'fx',name:'Инверсия',value:treble*100}]}),1.5)
          assert(c.toDataURL()===ref.toDataURL(),'Effect intensity must use actual custom band, not legacy drive')
          frame(r,effected,.5);const eff=c.toDataURL();frame(rr,effected,.5);assert(eff===ref.toDataURL(),'Fresh export effect mismatch')
          r.renderNode(effected,'fx',.5,spectrum(.5),spectrum);assert(c.toDataURL()===eff,'Node preview effect mismatch')
          const visual=project(layer('spectrum','#fff',{id:'vis',band:0,scale:100}))
          frame(r,visual,.5);const lowVisual=c.toDataURL();frame(r,visual,1.5);assert(c.toDataURL()!==lowVisual,'Spectrum generator did not receive actual bins')
          sound.setSilent(true,3)
          const lfo=project({...base,modulations:{x:m('sine',{min:25,max:75})}})
          frame(r,lfo,.25);frame(rr,project({...base,x:75}),.25);assert(c.toDataURL()===ref.toDataURL(),'Silent LFO does not drive x')
          const controls=project({...base,modulations:{x:m('pointer',{axis:'y'}),opacity:m('keyboard',{key:'Space'})}}, {controlEvents:[{time:.5,type:'pointer',x:.8,y:.3},{time:1,type:'keyboard',key:'Space',down:true},{time:2,type:'keyboard',key:'Space',down:false}]})
          frame(r,controls,1.5);frame(rr,project({...base,x:30,opacity:100}),1.5);assert(c.toDataURL()===ref.toDataURL(),'Recorded pointer/keyboard active mismatch')
          const recorded=c.toDataURL();frame(r,controls,2.1);frame(rr,project({...base,opacity:0}),2.1);assert(c.toDataURL()===ref.toDataURL(),'Recorded key release mismatch')
          frame(r,controls,1.5);assert(c.toDataURL()===recorded,'Recorded controls seek mismatch')
          r.dispose();rr.dispose()
          return {bass,treble,sampleRate:analyzedSampleRate,range:true,envelope:true,effect:true,nodePreview:true,freshExport:true,visualizer:true,lfo:true,recordedControls:true}
        }''')
        print(report)
    finally:
        browser.close()
