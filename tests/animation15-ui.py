"""Chromium E2E for Phase 1.5 animation curves and seamless loop.
Run against Vite at 127.0.0.1:5173. Uses a locally generated silent WAV only.
"""
import io
import json
import os
import subprocess
import wave
from playwright.sync_api import sync_playwright, expect


def silence(seconds=4, rate=24_000):
    out=io.BytesIO()
    with wave.open(out,'wb') as file:
        file.setnchannels(1); file.setsampwidth(2); file.setframerate(rate)
        file.writeframes(b'\x00\x00'*(seconds*rate))
    return out.getvalue()


def saved_project(page):
    page.click('#save')
    with page.expect_download() as save:
        page.click('#file')
    with open(save.value.path(),encoding='utf-8') as file:
        return json.load(file)


def load_project(page,data):
    page.set_input_files('#json',{'name':'animation15.json','mimeType':'application/json','buffer':json.dumps(data).encode()})
    page.wait_for_function("document.querySelector('#json').value === '' && document.querySelector('#name').value === 'Animation 15 QA'")


def seek(page,time):
    page.evaluate('''async t=>{
      const sound=await import('/sound.js');sound.pause();sound.seek(t)
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
    }''',time)


def frame(page,time):
    seek(page,time)
    return page.evaluate('''()=>{
      const c=document.querySelector('#art'),px=c.getContext('2d').getImageData(0,0,c.width,c.height).data
      let weighted=0,count=0
      for(let i=0;i<px.length;i+=4)if(px[i]>180&&px[i+1]>180&&px[i+2]>180){weighted+=(i/4)%c.width;count++}
      if(!count)throw Error('Missing bright glyph in preview')
      return {data:c.toDataURL(),x:weighted/count/c.width,count}
    }''')


with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv('CHROME'),
                                args=['--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    page=browser.new_page(viewport={'width':1366,'height':900})
    page.set_default_timeout(60_000)
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.route('**/demo.wav',lambda route:route.fulfill(content_type='audio/wav',body=silence()))
    page.goto(os.getenv('STUDIO_URL','http://127.0.0.1:5173/'))
    page.wait_for_selector('#play:enabled')
    composition=page.evaluate('''async()=>{
      const {layer}=await import('/engine.js')
      return {name:'Animation 15 QA',width:320,height:180,bg:'#050505',layers:[
        layer('type','#ffffff',{id:'title',text:'HI',scale:140,x:20,band:0,response:0,fx:[{id:'fx',name:'Invert',value:100,off:true}]})
      ]}
    }''')
    load_project(page,composition)
    page.click('#mute')
    page.fill('#duration','4')
    page.click('#silent')
    page.wait_for_function("document.querySelector('#track').textContent.includes('Без музыки')")
    print('Animation fixture ready',flush=True)
    # Animation inspector and loop assertions follow after the UI integration.
    page.select_option('#animationTarget','layer')
    page.select_option('#parameter','x')
    page.select_option('#ease','Linear')
    seek(page,0)
    page.click('#key')
    seek(page,2)
    page.click('#key')
    def key_at(time):
        return page.locator(f'.animation-key-row[data-key-time="{time}"]')
    def select_key(time):
        key_at(time).locator('[data-key-action="select"]').click()
    select_key(2)
    page.fill('#keyValue','80')
    page.click('#keyApply')
    linear=frame(page,1)
    assert .46 < linear['x'] < .54, linear['x']
    select_key(0)
    page.select_option('#curveEase','Cubic Bézier')
    for id,value in [('bezierX1',.2),('bezierY1',0),('bezierX2',.8),('bezierY2',0)]:
        field=page.locator('#'+id);field.fill(str(value));field.dispatch_event('change')
    curved=frame(page,1)
    assert curved['data']!=linear['data'] and curved['x'] < linear['x']-.12, (linear['x'],curved['x'])
    assert frame(page,1.8)['data']!=curved['data'] and frame(page,1)['data']==curved['data']
    print('Outgoing Cubic Bézier alters actual midpoint and seek is deterministic',flush=True)

    # Move a key in time and value, reject a colliding time atomically, then remove it.
    seek(page,3)
    page.click('#key')
    select_key(3)
    page.fill('#keyTime','3.5')
    page.fill('#keyValue','55')
    page.click('#keyApply')
    expect(key_at(3.5)).to_have_count(1)
    expect(key_at(3)).to_have_count(0)
    select_key(3.5)
    page.fill('#keyTime','2')
    page.click('#keyApply')
    expect(key_at(2)).to_have_count(1)
    expect(key_at(3.5)).to_have_count(1)
    page.click('#keyDelete')
    expect(key_at(3.5)).to_have_count(0)
    current=saved_project(page)
    keys=current['layers'][0]['keys']['x']
    assert [k['time'] for k in keys]==[0,2] and [k['value'] for k in keys]==[20,80],keys
    assert keys[0]['ease']=='Cubic Bézier' and keys[0]['bezier']==[.2,0,.8,0],keys
    load_project(page,current)
    assert frame(page,1)['data']==curved['data'],'Custom curve changed after JSON reimport'
    print('Key move/collision/delete and curve JSON round-trip passed',flush=True)

    # Layer and effect tracks share the animation inspector, but persist separately.
    page.select_option('#animationTarget','fx')
    page.select_option('#parameter','mix')
    seek(page,0)
    page.click('#key')
    select_key(0)
    page.fill('#keyValue','25')
    page.click('#keyApply')
    seek(page,2)
    page.click('#key')
    select_key(2)
    page.fill('#keyValue','75')
    page.click('#keyApply')
    assert page.input_value('#lane')=='fx:fx:mix'
    expect(page.locator('#laneKeys button')).to_have_count(2)
    expect(page.locator('#laneKeys .key-selected')).to_have_count(1)
    page.select_option('#lane','fx:fx:response')
    assert page.input_value('#parameter')=='response'
    seek(page,0)
    page.click('#key')
    select_key(0)
    page.fill('#keyValue','35')
    page.click('#keyApply')
    page.select_option('#animationTarget','layer')
    page.select_option('#parameter','x')
    page.click('#tempoToggle')
    page.locator('#loopControls summary').click()
    page.locator('#loopEnabled').check()
    page.fill('#loopStart','0')
    page.fill('#loopEnd','2')
    page.fill('#loopBlend','0.5')
    page.click('#loopApply')
    head=frame(page,0)
    tail=frame(page,2-1/24)
    endpoint=frame(page,2)
    assert endpoint['data']==head['data'] and tail['data']!=head['data'], 'Loop must wrap at end without sampling a duplicate first frame'
    assert abs(tail['x']-head['x']) < .08, (head['x'],tail['x'])
    assert frame(page,2-1/24)['data']==tail['data'],'Blend must be deterministic after seeking'
    page.click('#loopCheck')
    expect(page.locator('#loopStatus')).to_contain_text('Кадр на границе: 0.00%')
    current=saved_project(page)
    assert current['loop']=={'enabled':True,'start':0,'end':2,'blend':.5},current['loop']
    tracks=current['layers'][0]['fx'][0]['parameterKeys']
    assert [(k['time'],k['value']) for k in tracks['mix']]==[(0,25),(2,75)],tracks
    assert [(k['time'],k['value']) for k in tracks['response']]==[(0,35)],tracks
    load_project(page,current)
    assert frame(page,0)['data']==head['data'] and frame(page,2)['data']==head['data']
    print('Effect mix/response tracks and loop seam persisted through JSON',flush=True)

    page.click('#export')
    expect(page.locator('#exportLoop')).to_be_checked()
    assert float(page.input_value('#start'))==0
    assert float(page.input_value('#end'))==2
    assert page.locator('#start').evaluate('(e)=>e.readOnly') and page.locator('#end').evaluate('(e)=>e.readOnly')
    page.select_option('#resolution','480')
    page.select_option('#fps','24')
    page.select_option('#codec','vp8')
    expect(page.locator('#video')).to_be_enabled(timeout=60_000)
    with page.expect_download(timeout=120_000) as download:
        page.click('#video')
    path=str(download.value.path())
    streams=json.loads(subprocess.check_output(['ffprobe','-v','error','-count_frames','-show_streams','-of','json',path]))['streams']
    video=next(s for s in streams if s['codec_type']=='video')
    assert len(streams)==1 and int(video['nb_read_frames'])==48 and video['r_frame_rate']=='24/1',streams
    timestamps=json.loads(subprocess.check_output(['ffprobe','-v','error','-select_streams','v','-show_frames','-of','json',path]))['frames']
    assert len(timestamps)==48
    assert all(abs(float(f['pts_time'])-i/24)<.002 for i,f in enumerate(timestamps)),timestamps[-2:]
    assert float(timestamps[-1]['pts_time'])<2,'Excluded end frame was encoded'
    assert not errors,errors
    print('Loop WebM export: 48 frames at 24 FPS, timestamps [0,2), no duplicate endpoint',flush=True)
    browser.close()
