"""Run against Vite with Chromium and Python Playwright.
The audio fixture is generated locally: deterministic stereo tones and pulses,
not music or an external recording.
"""
import io
import json
import math
import os
import struct
import wave
from playwright.sync_api import sync_playwright, expect


def stereo_fixture(duration=4, rate=24_000):
    out = io.BytesIO()
    pcm = bytearray()
    for i in range(duration * rate):
        t = i / rate
        # Two channels have distinct narrow bands. The left has soft-edged
        # pulses every half second; the right tone has a steady envelope.
        pulse_phase = t % .5
        pulse = max(0., 1. - pulse_phase / .10)
        left = (.12 + .48 * pulse) * math.sin(2 * math.pi * 80 * t)
        right = .32 * math.sin(2 * math.pi * 1000 * t)
        pcm.extend(struct.pack('<hh', round(left * 32767), round(right * 32767)))
    with wave.open(out, 'wb') as file:
        file.setnchannels(2)
        file.setsampwidth(2)
        file.setframerate(rate)
        file.writeframes(pcm)
    return out.getvalue()


def saved_project(page):
    page.click('#save')
    with page.expect_download() as save:
        page.click('#file')
    with open(save.value.path(), encoding='utf-8') as file:
        return json.load(file)


def load_project(page, data):
    page.set_input_files('#json', {'name': 'audio14.json', 'mimeType': 'application/json',
                                  'buffer': json.dumps(data).encode()})
    page.wait_for_function("document.querySelector('#json').value === '' && document.querySelector('#name').value === 'Audio 14 QA'")


def rendered_frame(page, time):
    # Use the same sound module as Studio and wait for its RAF frame. This tests
    # actual preview pixels rather than just the signal function's return value.
    return page.evaluate('''async t=>{
      const sound=await import('/sound.js')
      sound.pause();sound.seek(t)
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
      return document.querySelector('#art').toDataURL()
    }''', time)


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROME'),
                                 args=['--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    page = browser.new_page(viewport={'width':1366,'height':900})
    page.set_default_timeout(60_000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(os.getenv('STUDIO_URL','http://127.0.0.1:5173/'))
    page.wait_for_selector('#play:enabled')
    composition = page.evaluate('''async()=>{
      const {layer}=await import('/engine.js')
      return {name:'Audio 14 QA',width:320,height:180,bg:'#050505',layers:[
        layer('type','#ffdd88',{id:'title',text:'FREQUENCY',scale:100,band:0,response:0})
      ]}
    }''')
    load_project(page, composition)
    page.set_input_files('#music', {'name':'phase-stereo.wav','mimeType':'audio/wav','buffer':stereo_fixture()})
    expect(page.locator('#track')).to_have_text('phase-stereo.wav')
    expect(page.locator('#format')).to_have_text('WAV · 00:04')
    print('Synthetic stereo fixture loaded', flush=True)
    # Phase 1.4 modulation and custom-band UI checks are below.
    bands = page.evaluate('''async()=>{
      const sound=await import('/sound.js')
      const measured=sound.spectrum(.25).features
      const pulse=sound.spectrum(.025).features
      return {rate:measured.sampleRate,bass:measured.bandAt(60,100),right:measured.bandAt(900,1100),empty:measured.bandAt(2500,3000),pulse:pulse.bandAt(60,100)}
    }''')
    assert bands['rate'] > 0 and bands['bass'] > bands['empty'] and bands['right'] > bands['empty'], bands
    assert bands['pulse'] > bands['bass'], bands
    print('Stereo FFT bands and bass pulse verified:', bands, flush=True)
    page.wait_for_selector('#audioModulations')
    page.select_option('#modParameter', 'scale')
    page.click('#addModulation')
    page.select_option('#mod-scale-source', 'range')
    def set_number(id, value):
        field = page.locator('#mod-scale-' + id)
        field.fill(str(value))
        field.dispatch_event('change')
    for key, value in [('low',60),('high',100),('min',30),('max',170),('attack',0),('release',0),('smoothing',0)]:
        set_number(key,value)
    # Custom frequency bands must use actual detailed spectral data and be editable.
    assert page.locator('#mod-scale-picker').count() == 1
    saved = saved_project(page)
    binding=saved['layers'][0]['modulations']['scale']
    assert (binding['source'],binding['low'],binding['high'],binding['min'],binding['max']) == ('range',60,100,30,170), binding
    assert (binding['attack'],binding['release'],binding['smoothing']) == (0,0,0), binding
    first=rendered_frame(page,.025)
    later=rendered_frame(page,.25)
    assert first!=later and first==rendered_frame(page,.025), 'Custom-band preview must react and seek deterministically'
    load_project(page,saved)
    assert page.locator('#mod-scale-source').input_value()=='range'
    assert page.locator('#mod-scale-low').input_value()=='60'
    assert page.locator('#mod-scale-high').input_value()=='100'
    assert rendered_frame(page,.025)==first
    print('Custom band binding: reaction, seek, JSON round-trip passed',flush=True)

    page.click('#mute')
    page.wait_for_selector('#duration:visible')
    page.fill('#duration','4')
    page.click('#silent')
    page.wait_for_function("document.querySelector('#track').textContent.includes('Без музыки')")
    page.select_option('#mod-scale-source','sine')
    set_number('rate',1)
    for key,value in [('min',30),('max',170),('attack',0),('release',0),('smoothing',0)]:
        set_number(key,value)
    page.locator('#mod-scale-invert').check()
    saved=saved_project(page)
    binding=saved['layers'][0]['modulations']['scale']
    assert (binding['source'],binding['rate'],binding['invert'])==('sine',1,True), binding
    peak=rendered_frame(page,.25)
    trough=rendered_frame(page,.75)
    assert peak!=trough and rendered_frame(page,.25)==peak,'No-music LFO must respond and seek deterministically'
    load_project(page,saved)
    assert page.locator('#mod-scale-source').input_value()=='sine'
    assert page.locator('#mod-scale-invert').is_checked()
    assert rendered_frame(page,.25)==peak and rendered_frame(page,.75)==trough
    assert not errors, errors
    print('No-music sine LFO: invert, seek, JSON round-trip passed',flush=True)
    browser.close()
