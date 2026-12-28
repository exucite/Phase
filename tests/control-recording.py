"""Verify live input recording and persisted timeline events in Studio."""
import io
import json
import os
import wave
from playwright.sync_api import sync_playwright

fixture=io.BytesIO()
with wave.open(fixture,'wb') as wav:
    wav.setnchannels(1);wav.setsampwidth(2);wav.setframerate(16000);wav.writeframes(b'\x00\x00'*16000)
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv('CHROME'),args=['--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    page=browser.new_page(viewport={'width':1366,'height':900});page.set_default_timeout(60000)
    errors=[];page.on('pageerror',lambda e: errors.append(str(e)))
    page.route('**/demo.wav',lambda r:r.fulfill(body=fixture.getvalue(),content_type='audio/wav'))
    page.goto('http://127.0.0.1:5173/')
    page.wait_for_selector('#play:enabled')
    page.click('#recordControls')
    page.wait_for_selector('#recordControls[aria-pressed="true"]')
    art=page.locator('#art');art.scroll_into_view_if_needed();rect=art.bounding_box()
    page.mouse.move(rect['x']+rect['width']*.2,rect['y']+rect['height']*.3)
    page.mouse.down();page.mouse.move(rect['x']+rect['width']*.7,rect['y']+rect['height']*.6,steps=4);page.mouse.up()
    page.keyboard.down('a');page.keyboard.up('a')
    page.click('#recordControls')
    page.wait_for_selector('#recordControls[aria-pressed="false"]')
    page.click('#save')
    with page.expect_download() as save:page.click('#file')
    with open(save.value.path(),encoding='utf-8') as file:project=json.load(file)
    events=project.get('controlEvents',[])
    pointer=[e for e in events if e['type']=='pointer'];keys=[e for e in events if e.get('key')=='KeyA']
    assert pointer and .6<pointer[-1]['x']<.8 and .45<pointer[-1]['y']<.75,events
    assert [e['down'] for e in keys]==[True,False],events
    assert all(a['time']<=b['time'] for a,b in zip(events,events[1:])),events
    assert not errors,errors
    print('Recorded pointer and keyboard events persisted:',len(events),flush=True)
    browser.close()
