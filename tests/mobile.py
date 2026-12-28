"""Mobile-first Studio + Analog browser QA; run against Vite.

CHROME may specify a local Chromium executable. MOBILE_SCREENSHOTS chooses the
output folder (default /tmp/phase-mobile-qa). MOBILE_BASELINE=1 captures geometry
and screenshots without enforcing the improved layout (useful before redesign).
"""
import io
import json
import os
import re
import wave
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

URL=os.getenv('STUDIO_URL','http://127.0.0.1:5173').rstrip('/')
OUT=Path(os.getenv('MOBILE_SCREENSHOTS','/tmp/phase-mobile-qa'))
OUT.mkdir(parents=True,exist_ok=True)
BASELINE=os.getenv('MOBILE_BASELINE')=='1'
MOBILE=[(320,640),(375,812),(390,844),(430,932)]
LANDSCAPE=(844,390)
DESKTOP=(1440,900)
REPORT=[]


def pcm_wav(seconds=4,rate=24_000):
    out=io.BytesIO()
    with wave.open(out,'wb') as file:
        file.setnchannels(1);file.setsampwidth(2);file.setframerate(rate)
        file.writeframes(b'\x00\x00'*(seconds*rate))
    return out.getvalue()


def route_demo(page):
    page.route('**/demo*.wav',lambda route:route.fulfill(content_type='audio/wav',body=pcm_wav()))


def geometry(page,label,strict=True):
    result=page.evaluate('''()=>{
      const doc=document.documentElement,body=document.body
      return {viewport:innerWidth,height:innerHeight,client:doc.clientWidth,
       scrollWidth:Math.max(doc.scrollWidth,body.scrollWidth),scrollX,
       visual:visualViewport?.width||innerWidth,
       nav:document.querySelector('#mobileTools')?.getBoundingClientRect()?.toJSON(),
       headers:[...document.querySelectorAll('header button, #mobileTools button,.transport button')].map(e=>{
        const r=e.getBoundingClientRect(),s=getComputedStyle(e)
        return {id:e.id||e.getAttribute('aria-label')||e.textContent.trim(),x:r.x,y:r.y,w:r.width,h:r.height,shown:r.width>0&&r.height>0&&s.visibility!=='hidden'&&s.display!=='none'}
       }).filter(x=>x.shown)}}''')
    result['label']=label;REPORT.append(result)
    if strict and not BASELINE:
        assert result['scrollWidth']<=result['viewport']+1,(label,result)
        assert result['scrollX']==0,(label,result)
        assert abs(result['visual']-result['viewport'])<=1,(label,result)
    return result


def screenshot(page,label):
    page.screenshot(path=str(OUT/(label+'.png')),animations='disabled')


def target(page,selector,mobile=True):
    loc=page.locator(selector).first
    if not loc.evaluate('e=>{const r=e.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight}'):
        loc.scroll_into_view_if_needed()
    box=loc.bounding_box()
    assert box,selector
    if mobile and not BASELINE:
        assert box['width']>=43.5 and box['height']>=43.5,(selector,box)
    visible=page.evaluate('''selector=>{
      const e=document.querySelector(selector),r=e.getBoundingClientRect()
      const x=r.left+r.width/2,y=r.top+r.height/2,hit=document.elementFromPoint(x,y)
      return {x,y,inside:x>=0&&x<innerWidth&&y>=0&&y<innerHeight,hit:hit===e||e.contains(hit)}
    }''',selector)
    if not BASELINE:
        assert visible['inside'] and visible['hit'],(selector,visible,box)
    return loc


def nonoverlap(page,selectors):
    rects=page.evaluate('''selectors=>selectors.flatMap(q=>[...document.querySelectorAll(q)].map(e=>({q,r:e.getBoundingClientRect().toJSON()}))).filter(({r})=>r.width>0&&r.height>0)''',selectors)
    for i,a in enumerate(rects):
        for b in rects[i+1:]:
            x=min(a['r']['right'],b['r']['right'])-max(a['r']['left'],b['r']['left'])
            y=min(a['r']['bottom'],b['r']['bottom'])-max(a['r']['top'],b['r']['top'])
            assert x<=1 or y<=1,(a,b)


def input_font(page,selector):
    size=page.locator(selector).first.evaluate('e=>parseFloat(getComputedStyle(e).fontSize)')
    if not BASELINE:assert size>=16,(selector,size)
    return size


def modal_geometry(page,selector='dialog[open]'):
    dialog=page.locator(selector).first
    expect(dialog).to_be_visible()
    box=dialog.bounding_box();v=page.viewport_size
    if not BASELINE:
        assert box['x']>=-1 and box['x']+box['width']<=v['width']+1,(selector,box,v)
        assert box['y']>=-1 and box['y']+box['height']<=v['height']+1,(selector,box,v)
        if v['width']<=600 and selector=='dialog[open]':
            assert abs(box['y']+box['height']-v['height'])<=1 and abs(box['width']-v['width'])<=1,(selector,box,v)
    geometry(page,'modal',strict=not BASELINE)


def downloaded_project(page):
    page.locator('#save').tap()
    modal_geometry(page)
    input_font(page,'#title')
    with page.expect_download() as save:
        page.locator('#file').tap()
    with open(save.value.path(),encoding='utf-8') as file:
        return json.load(file)


def panel(page,name):
    """Use actual mobile controls; labels retained for accessibility."""
    labels={'Просмотр':'canvas','Слои':'layers','Настройки':'settings','Шаблоны':'library','Таймлайн':'timeline'}
    page.locator(f'#mobileTools [data-mobile-panel="{labels[name]}"]').tap()
    expect(page.locator(f'#mobileTools [data-mobile-panel="{labels[name]}"]')).to_have_attribute('aria-pressed','true')
    expect(page.locator('main')).to_have_attribute('data-panel',labels[name])


def studio_smoke(page):
    page.set_viewport_size(dict(width=390,height=844))
    page.evaluate('scrollTo(0,0)')
    # Header + main transport must remain tappable without zoom or overlap.
    for selector in ('#projects','#save','#export','#play','#jumpStart','#jumpEnd'):
        target(page,selector)
    nonoverlap(page,['header #projects','header #name','header #save','header #export','#play','#jumpStart','#jumpEnd','header .views button','header .canvas-actions button','header #ratio','header .history button','.volume-control','#monitorMute','#mute','#tempoToggle','#upload','#mark'])
    # shadcn Sheet must be a real keyboard-accessible modal, not a second toolbar.
    page.locator('#mobileMore').tap()
    expect(page.get_by_text('Команды студии',exact=True)).to_be_visible()
    screenshot(page,'studio-390-command-sheet')
    page.keyboard.press('Tab')
    assert page.evaluate("!!document.activeElement.closest('[role=dialog]')"),'Command sheet must keep keyboard focus inside'
    page.locator('[data-slot=sheet-content]').get_by_role('button',name=re.compile(r'^Закрыть(?: команды)?$')).tap()
    expect(page.get_by_text('Команды студии',exact=True)).not_to_be_visible()
    # Interface theme changes are persistent and do not recolor the clip itself.
    clip_before=page.locator('#art').evaluate('e=>e.toDataURL()')
    page.locator('#mobileMore').tap()
    page.get_by_role('button',name='Светлая тема',exact=True).tap()
    expect(page.locator('html')).to_have_attribute('data-theme','light')
    assert page.evaluate("localStorage.getItem('phase:theme')")=='light'
    assert page.locator('#art').evaluate('e=>e.toDataURL()')==clip_before
    screenshot(page,'studio-390-light')
    page.reload();page.wait_for_selector('#play:enabled')
    expect(page.locator('html')).to_have_attribute('data-theme','light')
    page.locator('#mobileMore').tap()
    page.get_by_role('button',name='Тёмная тема',exact=True).tap()
    expect(page.locator('html')).to_have_attribute('data-theme','dark')
    assert page.evaluate("localStorage.getItem('phase:theme')")=='dark'
    accent=page.locator('.phase-shader-accent')
    expect(accent).to_have_attribute('data-renderer','css')
    expect(accent.locator('canvas')).to_have_count(0)
    print('Studio sheet/theme/fallback passed',flush=True)
    # Studio business state must survive navigation and mode switching.
    panel(page,'Просмотр')
    before_name=page.input_value('#name')
    before_count=page.locator('#layers .layer').count()
    page.locator('#mobileMore').tap()
    page.locator('#simple').tap()
    expect(page.locator('#simpleControls')).to_be_visible()
    page.locator('#simplePower').fill('73');page.locator('#simplePower').dispatch_event('change')
    page.locator('#mobileMore').tap()
    page.locator('#view').tap()
    expect(page.locator('main')).to_have_attribute('data-panel','canvas')
    panel(page,'Настройки')
    expect(page.locator('#controls')).to_be_visible()
    assert page.get_by_role('slider',name='Сила',exact=True).input_value()=='73'
    screenshot(page,'studio-390-settings')
    page.locator('#mobileMore').tap()
    page.locator('#graph').tap()
    expect(page.locator('#nodes')).to_be_visible()
    screenshot(page,'studio-390-graph')
    page.locator('#mobileMore').tap()
    page.locator('#view').tap()
    expect(page.locator('main')).to_have_attribute('data-panel','canvas')
    assert page.input_value('#name')==before_name and page.locator('#layers .layer').count()==before_count
    print('Studio Simple/Studio/Graph shared state passed',flush=True)
    panel(page,'Слои');expect(page.locator('.stack')).to_be_visible()
    panel(page,'Таймлайн');expect(page.locator('#wave')).to_be_visible()
    lane=page.locator('#laneKeys').bounding_box()
    strip=page.locator('#wave').bounding_box()
    assert lane and lane['x']>=22 and lane['x']+lane['width']<=page.viewport_size['width']-22
    assert strip['x']==lane['x'] and strip['width']==lane['width']
    screenshot(page,'studio-390-timeline')
    box=page.locator('#wave').bounding_box();page.locator('#wave').tap(position={'x':box['width']*.56,'y':box['height']*.5})
    expect(page.locator('time')).to_contain_text('00:02')
    page.locator('#wave').press('ArrowRight')
    expect(page.locator('time')).to_contain_text('00:03')
    panel(page,'Настройки')
    page.get_by_role('slider',name='Сила',exact=True).focus()
    panel(page,'Шаблоны')
    assert not page.evaluate("!!document.activeElement.closest('.right')"),'Focus remained in hidden inspector';expect(page.locator('.library')).to_be_visible()
    page.locator('#toolLibrary').tap()
    modal_geometry(page)
    expect(page.locator('#toolResults button')).to_have_count(60)
    input_font(page,'#toolSearch')
    page.get_by_label('Поиск инструмента').fill('Perlin')
    expect(page.locator('#toolResults button')).to_have_count(1)
    screenshot(page,'studio-390-library-modal')
    # Chromium search inputs may consume the first Escape while a query is present.
    # Verify the explicit close (including the sticky button in a scrolled sheet),
    # then check keyboard Escape on the reopened native dialog.
    target(page,'#close').tap();expect(page.locator('dialog')).not_to_be_visible()
    page.locator('#toolLibrary').tap();expect(page.locator('dialog')).to_be_visible()
    page.locator('#close').focus();page.keyboard.press('Escape');expect(page.locator('dialog')).not_to_be_visible()
    print('Studio library/search/close passed',flush=True)
    # Focus and edit controls through a keyboard as well as touch.
    page.locator('#name').focus();input_font(page,'#name')
    assert page.locator('#name').evaluate('e=>document.activeElement===e')
    page.keyboard.press('End');page.keyboard.insert_text(' QA')
    page.locator('#name').blur()
    assert page.input_value('#name').endswith(' QA')
    project=downloaded_project(page)
    assert project['name'].endswith(' QA') and len(project['layers'])==before_count
    assert any(l['power']==73 for l in project['layers'])
    print('Studio project JSON passed',flush=True)
    panel(page,'Таймлайн')
    for selector in ('#upload','#tempoToggle','#mark','#mute','#monitorMute'):
        target(page,selector)
    page.locator('#tempoToggle').tap();expect(page.locator('#tempoPanel')).to_be_visible()
    box=page.locator('#tempoPanel').bounding_box()
    assert box and box['x']>=-1 and box['x']+box['width']<=391 and box['y']>=-1 and box['y']+box['height']<=845,box
    input_font(page,'#bpm');page.locator('#bpm').fill('125');page.locator('#bpm').press('Tab')
    expect(page.locator('#tempoToggle')).to_contain_text('125 BPM')
    screenshot(page,'studio-390-tempo')
    page.locator('#bpm').press('Escape');expect(page.locator('#tempoPanel')).not_to_be_visible()
    panel(page,'Просмотр')
    page.locator('#jumpStart').tap();page.locator('#play').tap()
    expect(page.locator('#play')).to_have_attribute('aria-label','Пауза')
    page.locator('#play').tap();expect(page.locator('#play')).to_have_attribute('aria-label','Воспроизвести')
    page.locator('#export').tap();modal_geometry(page);input_font(page,'#resolution')
    screenshot(page,'studio-390-export')
    target(page,'#close').tap();expect(page.locator('dialog')).not_to_be_visible()
    print('Studio tempo/transport/export passed',flush=True)
    geometry(page,'studio-390-after-interactions')


def analog_smoke(page,mobile=True):
    for selector in ('#edit','#play','#prev','#next','#save'):
        target(page,selector,mobile)
    page.locator('#edit').tap() if mobile else page.locator('#edit').click()
    modal_geometry(page,'#titles[open]');input_font(page,'#artist');input_font(page,'#song')
    page.locator('#artist').fill('QA artist')
    page.locator('#artist').press('Enter')
    expect(page.locator('#song')).to_be_focused()
    page.locator('#song').fill('QA song')
    page.locator('#titles button').tap() if mobile else page.locator('#titles button').click()
    expect(page.locator('#titles')).not_to_be_visible()
    page.locator('#edit').tap() if mobile else page.locator('#edit').click()
    assert page.input_value('#artist')=='QA artist' and page.input_value('#song')=='QA song'
    page.keyboard.press('Escape');expect(page.locator('#titles')).not_to_be_visible()
    page.locator('#play').tap() if mobile else page.locator('#play').click()
    expect(page.locator('#play')).to_have_class('pause')
    page.locator('#play').tap() if mobile else page.locator('#play').click()
    expect(page.locator('#play')).not_to_have_class('pause')
    page.locator('#save').tap() if mobile else page.locator('#save').click()
    modal_geometry(page,'#output[open]');input_font(page,'#duration');input_font(page,'#resolution')
    screenshot(page,('analog-mobile' if mobile else 'analog-desktop')+'-export')
    page.locator('#close').tap() if mobile else page.locator('#close').click()
    expect(page.locator('#output')).not_to_be_visible()


with sync_playwright() as pw:
    # Exercise the CSS fallback on CI without forcing a software WebGL context.
    browser=pw.chromium.launch(executable_path=os.getenv('CHROME'),args=['--disable-dev-shm-usage'])
    mobile=browser.new_context(viewport=dict(width=390,height=844),is_mobile=True,has_touch=True,device_scale_factor=1)
    page=mobile.new_page();page.set_default_timeout(60_000);errors=[]
    page.on('pageerror',lambda error:errors.append(str(error)))
    route_demo(page);page.goto(URL+'/');page.wait_for_selector('#play:enabled')
    if not BASELINE:
        expect(page.locator('main')).to_have_attribute('data-panel','canvas')
        page.set_viewport_size(dict(width=402,height=664))
        expect(page.locator('#wave')).to_be_visible()
        assert page.locator('#art').bounding_box()['height']>=390
        panel(page,'Слои')
        assert page.locator('#art').bounding_box()['height']>=210
        screenshot(page,'studio-402-layers')
        panel(page,'Просмотр')
    for w,h in (MOBILE[2:3] if os.getenv('MOBILE_QUICK')=='1' else MOBILE):
        page.set_viewport_size(dict(width=w,height=h));page.evaluate('scrollTo(0,0)')
        if not BASELINE:
            panel(page,'Просмотр')
            nav=page.locator('#mobileTools').bounding_box()
            assert nav and nav['y']>=0 and nav['y']+nav['height']<=h+1,(w,h,nav)
            for id in ('canvas','layers','settings','library','timeline'):
                target(page,f'#mobileTools [data-mobile-panel="{id}"]')
            target(page,'#mobileMore')
            target(page,'#mobileExpand button')
            # Keep the actual artwork prominent even with browser chrome.
            assert page.locator('#art').bounding_box()['height']>=h*.5
            for selector in ('#projects','#save','#export','#simple','#view','#graph','#transformMode','#full','#play','#jumpStart','#jumpEnd','#upload','#tempoToggle','#mark','#mute','#monitorMute'):
                if page.locator(selector).is_visible():target(page,selector)
            input_font(page,'#name')
            nonoverlap(page,['#mobileTools [data-mobile-panel]','#mobileMore','header #projects','header #name','header #save','header #export','header .views button','header .canvas-actions button','header #ratio','header .history button','.volume-control','#monitorMute','#mute','#tempoToggle','#upload','#mark'])
        geometry(page,f'studio-{w}');screenshot(page,f'studio-{w}')
        if not BASELINE:
            panel(page,'Таймлайн')
            nonoverlap(page,['#upload','#tempoToggle','#monitorMute','.volume-control','#mute','#mark'])
            panel(page,'Просмотр')
    page.set_viewport_size(dict(width=LANDSCAPE[0],height=LANDSCAPE[1]));page.evaluate('scrollTo(0,0)')
    if not BASELINE:
        panel(page,'Просмотр')
        nav=page.locator('#mobileTools').bounding_box()
        assert nav and nav['y']>=0 and nav['y']+nav['height']<=LANDSCAPE[1]+1,nav
        nonoverlap(page,['#mobileTools [data-mobile-panel]','#mobileMore','header #projects','header #name','header #save','header #export','header .views button','header .canvas-actions button','header #ratio','header .history button','.volume-control','#monitorMute','#mute','#tempoToggle','#upload','#mark'])
    geometry(page,'studio-landscape');screenshot(page,'studio-landscape')
    if not BASELINE:
        panel(page,'Таймлайн')
        nonoverlap(page,['article','.deck','#mobileTools'])
        screenshot(page,'studio-landscape-timeline')
        panel(page,'Просмотр')
    print('Studio viewport geometry passed',flush=True)
    if not BASELINE:studio_smoke(page)
    page.goto(URL+'/analog.html');page.wait_for_selector('#play')
    for w,h in MOBILE:
        page.set_viewport_size(dict(width=w,height=h));page.evaluate('scrollTo(0,0)')
        geometry(page,f'analog-{w}');screenshot(page,f'analog-{w}')
    if not BASELINE:
        target(page,'#palette').tap()
        target(page,'#colors button:last-child').tap()
        expect(page.locator('#colors button:last-child')).to_have_attribute('aria-pressed','true')
        dial=page.locator('.dial').first
        dial.press('ArrowUp')
        expect(page.locator('.dial-value').first).to_have_text(dial.get_attribute('aria-valuenow')+'%')
        analog_smoke(page)
    print('Analog phone smoke passed',flush=True)
    desktop=browser.new_context(viewport=dict(width=DESKTOP[0],height=DESKTOP[1]),device_scale_factor=1,reduced_motion='reduce')
    dp=desktop.new_page();dp.set_default_timeout(60_000);dp.on('pageerror',lambda e:errors.append(str(e)));route_demo(dp)
    dp.goto(URL+'/');dp.wait_for_selector('#play:enabled')
    if not BASELINE:
        accent=dp.locator('.phase-shader-accent')
        expect(accent).to_have_attribute('data-renderer','css')
        expect(accent.locator('canvas')).to_have_count(0)
    geometry(dp,'studio-desktop');screenshot(dp,'studio-desktop')
    dp.goto(URL+'/analog.html');dp.wait_for_selector('#play')
    geometry(dp,'analog-desktop');screenshot(dp,'analog-desktop')
    if not BASELINE:analog_smoke(dp,mobile=False)
    (OUT/'report.json').write_text(json.dumps(REPORT,ensure_ascii=False,indent=2))
    assert not errors,errors
    print('Mobile/desktop screenshots and QA report:',OUT,flush=True)
    browser.close()
