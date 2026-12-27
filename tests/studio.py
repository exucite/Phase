"""Run against Vite with Python Playwright, Chromium, FFmpeg and FFprobe."""
import os, json, subprocess, tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright

with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
    track=Path(tmp)/'test.wav'
    subprocess.run(['ffmpeg','-loglevel','error','-f','lavfi','-i','sine=frequency=110:duration=1',str(track)],check=True)
    b=pw.chromium.launch(executable_path=os.getenv('CHROME'),args=['--use-angle=swiftshader'])
    p=b.new_page(viewport={'width':1366,'height':900})
    p.set_default_timeout(60000)
    errors=[]
    p.on('pageerror',lambda e: errors.append(str(e)))
    p.route('**/demo.wav',lambda route:route.fulfill(path=track,content_type='audio/wav'))
    p.goto('http://127.0.0.1:5173/')
    p.wait_for_selector('#templates canvas')
    print(p.evaluate('''async()=>{
      const {renderer,templates,release,layer}=await import('/engine.js')
      const {migrate}=await import('/src/project.js')
      const c=document.createElement('canvas')
      c.width=320;c.height=400
      const draw=renderer(c)
      const now=performance.now()
      for(const t of templates){
        const scene=migrate(t)
        draw(scene,1,[.5,.4,.3])
        const ref=c.toDataURL()
        const other=document.createElement('canvas')
        other.width=c.width;other.height=c.height
        renderer(other)(JSON.parse(JSON.stringify(scene)),1,[.5,.4,.3])
        if(ref!==other.toDataURL())throw Error(t.name)
        release({layers:[]})
      }
      const fx=['VHS','CRT','Film Grain','RGB Shift','Bloom','Displacement Map','Свечение','Эхо','Зеркало','Feedback'].map(name=>({name,value:45}))
      const p=migrate({layers:[layer('flow','#ffffff',{fx})]})
      const map=p.layers[0].fx.find(f=>f.name==='Displacement Map')
      draw(p,0)
      const procedural=c.toDataURL()
      map.mapFrom=p.layers[0].id
      draw(p,0)
      if(procedural===c.toDataURL())throw Error('Displacement input ignored')
      for(let i=0;i<3;i++)draw(p,i/60)
      const last=c.toDataURL();draw(p,0);draw(p,2/60);if(last!==c.toDataURL())throw Error("Feedback seek")
      release({layers:[]})
      return [templates.length,Math.round(performance.now()-now)]
    }'''),flush=True)
    p.click('#new')
    p.click('#add')
    p.get_by_role('button',name='Спектр',exact=True).click()
    for fx in ('Bloom','RGB Shift'):
        p.click('#addFx')
        p.get_by_role('button',name=fx,exact=True).click()
    p.click('#graph')
    p.locator('.unit .out').nth(2).click()
    p.locator('.unit').nth(4).get_by_text('● Вход').click()
    assert p.locator('#effects span').first.inner_text()=='RGB Shift'
    p.click('#undo')
    assert p.locator('#effects span').first.inner_text()=='Bloom'
    p.click('#redo')
    p.locator('.unit select').first.select_option('1')
    p.locator('.dial').last.press('ArrowUp')
    p.click('#save')
    p.fill('#title','Test')
    p.click('#local')
    p.click('#new')
    p.click('#projects')
    p.get_by_role('button',name='Test',exact=True).click()
    assert p.locator('#effects span').first.inner_text()=='RGB Shift'
    assert p.locator('.dial').last.get_attribute('aria-valuenow')=='61'
    p.click('#save')
    with p.expect_download() as save:
        p.click('#file')
    saved=save.value.path()
    p.click('#new')
    p.set_input_files('#json',saved)
    p.wait_for_selector('#effects span')
    assert p.locator('#effects span').first.inner_text()=='RGB Shift'
    p.once('dialog',lambda dialog:dialog.accept())
    p.set_input_files('#json',{'name':'bad.json','mimeType':'application/json','buffer':b'{"version":45}'})
    assert p.locator('#effects span').first.inner_text()=='RGB Shift'
    p.click('#graph')
    p.click('#fit')
    p.screenshot(path='/tmp/graph.png')
    p.click('#view')
    p.set_viewport_size({'width':390,'height':844})
    p.screenshot(path='/tmp/mobile.png')
    assert p.evaluate('document.documentElement.scrollWidth<=390')
    p.set_viewport_size({'width':1366,'height':900})
    p.select_option('#ratio','16:9')
    p.click('#export')
    p.fill('#end','0.1')
    p.wait_for_timeout(500)
    print(p.locator('#info').inner_text(),errors,flush=True)
    if p.locator('#video').is_disabled():raise RuntimeError('4K60 encoder unavailable')
    with p.expect_download(timeout=120000) as download:
        p.click('#video')
    path=download.value.path()
    streams=json.loads(subprocess.check_output(['ffprobe','-v','error','-count_frames','-show_streams','-of','json',str(path)]))['streams']
    video=next(s for s in streams if s['codec_type']=='video')
    print([(s['codec_name'],s.get('nb_read_frames'),s.get('r_frame_rate')) for s in streams])
    assert (video['width'],video['height'],int(video['nb_read_frames']))==(3840,2160,6)
    assert video['r_frame_rate']=='60/1'
    frames=json.loads(subprocess.check_output(['ffprobe','-v','error','-select_streams','v','-show_frames','-of','json',str(path)]))['frames']
    assert all(abs(float(f['pts_time'])-i/60)<.002 for i,f in enumerate(frames))
    assert any(s['codec_type']=='audio' for s in streams)
    with p.expect_download() as image:
        p.click('#png')
    def rgb(file):
        return subprocess.check_output(['ffmpeg','-loglevel','error','-i',str(file),'-frames:v','1','-vf','scale=320:180','-pix_fmt','rgb24','-f','rawvideo','-'])
    still,first=rgb(image.value.path()),rgb(path)
    assert len(still)==len(first)==320*180*3
    error=sum(abs(a-b) for a,b in zip(still,first))/len(still)
    print('Mean absolute RGB error',error,flush=True)
    assert error<8
    p.click('#close')
    p.click('#mute')
    p.fill('#duration','0.2')
    p.click('#silent')
    p.click('#export')
    p.select_option('#resolution','480')
    p.select_option('#fps','25')
    with p.expect_download() as silent:
        p.click('#video')
    silent_streams=json.loads(subprocess.check_output(['ffprobe','-v','error','-count_frames','-show_streams','-of','json',str(silent.value.path())]))['streams']
    assert len(silent_streams)==1 and int(silent_streams[0]['nb_read_frames'])==5
    p.goto('http://127.0.0.1:5173/analog.html')
    p.wait_for_selector('#art')
    assert not errors,errors
    b.close()
