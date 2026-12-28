"""Run against Vite on port 5173 with Python Playwright and Chromium.
Checks real browser pixels for DAG branch routing, and the graph editing UI.
"""
import os
import json
import io
import wave
from playwright.sync_api import sync_playwright, expect

with sync_playwright() as pw:
    browser = pw.chromium.launch(
        executable_path=os.getenv('CHROME'),
        args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    )
    page = browser.new_page(viewport={'width': 1366, 'height': 900})
    page.set_default_timeout(60_000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.route('**/dag-test', lambda r: r.fulfill(
        content_type='text/html', body='<!doctype html><title>DAG test</title>'))
    page.goto('http://127.0.0.1:5173/dag-test')
    values = page.evaluate('''async () => {
      const {renderer,layer,disposeResources}=await import('/engine.js')
      const {migrate}=await import('/src/project.js')
      const {connectImage,disconnectImage,connectOutput}=await import('/src/node-graph.js')
      const solid=(r,g,b)=>`precision mediump float; void main(){gl_FragColor=vec4(${r}.0,${g}.0,${b}.0,1.0);}`
      const p=migrate({layers:[
        layer('shader','#ff0000',{id:'a',hidden:true,code:solid(1,0,0)}),
        layer('shader','#00ff00',{id:'b',code:solid(0,1,0),fx:[{id:'b1',name:'Инверсия',value:100}]}),
        layer('shader','#0000ff',{id:'c',hidden:true,code:solid(0,0,1),fx:[{id:'c1',name:'Инверсия',value:100}]})
      ]})
      const canvas=document.createElement('canvas');canvas.width=canvas.height=32
      const draw=renderer(canvas), ctx=canvas.getContext('2d')
      const pixel=()=>Array.from(ctx.getImageData(16,16,1,1).data)
      try {
        draw(p,0);const implicit=pixel()
        if(!connectImage(p,'a','b1')||!connectImage(p,'a','c1'))throw Error('fan-out failed')
        draw(p,0);const branch=pixel()
        draw.renderNode(p,'c1',0,[]);const preview=pixel()
        if(!connectOutput(p,'c1','b'))throw Error('output route failed')
        draw(p,0);const output=pixel()
        if(!disconnectImage(p,'c1'))throw Error('reset failed')
        draw(p,0);const reset=pixel()
        return {implicit,branch,preview,output,reset}
      } finally {draw.dispose();disposeResources()}
    }''')
    assert values == {
        'implicit': [255, 0, 255, 255],
        'branch': [0, 255, 255, 255],
        'preview': [0, 255, 255, 255],
        'output': [0, 255, 255, 255],
        'reset': [255, 255, 0, 255],
    }, values
    print('DAG real pixels:', values, flush=True)
    composition = page.evaluate("""async () => {
      const {layer}=await import('/engine.js')
      return {name:'Graph E2E',width:320,height:180,bg:'#050505',layers:[
        layer('wave','#ff0000',{id:'left',fx:[{id:'leftfx',name:'Инверсия',value:100}]}),
        layer('dust','#00ff00',{id:'right',fx:[{id:'rightfx',name:'Инверсия',value:100}]})
      ]}
    }""")
    page.unroute('**/dag-test')
    # The graph test needs an enabled transport, not the bundled track. Using
    # a short synthetic silent WAV avoids expensive default FFT/tempo startup.
    wav=io.BytesIO()
    with wave.open(wav,'wb') as file:
        file.setnchannels(1); file.setsampwidth(2); file.setframerate(24000)
        file.writeframes(b'\x00\x00'*24000)
    page.route('**/demo.wav',lambda route:route.fulfill(content_type='audio/wav',body=wav.getvalue()))
    page.goto('http://127.0.0.1:5173/')
    page.wait_for_selector('#play:enabled')
    page.set_input_files('#json', {'name': 'graph.json', 'mimeType': 'application/json',
                                    'buffer': json.dumps(composition).encode()})
    page.wait_for_function("document.querySelector('#name').value === 'Graph E2E'")
    page.click('#graph')
    page.wait_for_selector('#nodes .unit[data-node-id="left"]')
    page.click('#graphMode')
    page.wait_for_selector('#graphMode[aria-pressed="true"]')
    page.click('#fit')
    def node(id):
        return page.locator(f'.unit[data-node-id="{id}"]')
    node('leftfx').locator('.out').click()
    node('rightfx').get_by_text('● Вход', exact=True).click()
    page.wait_for_selector('.unit[data-node-id="rightfx"] [aria-label="Сбросить Вход"]')
    # A reciprocal image link would close a cycle and must leave the graph unchanged.
    node('rightfx').locator('.out').click()
    node('leftfx').get_by_text('● Вход', exact=True).click()
    assert node('leftfx').locator('[aria-label="Сбросить Вход"]').count() == 0
    page.click('#view')
    page.click('#graph')
    assert node('rightfx').locator('[aria-label="Сбросить Вход"]').count() == 1
    page.click('#graphSelect')
    node('leftfx').locator('button').first.click()
    node('rightfx').locator('button').first.click()
    page.get_by_label('Имя группы').fill('Branch test')
    page.click('#graphGroup')
    page.wait_for_selector('.graph-group:text("Branch test")')
    page.select_option('#graphGroups', label='Branch test')
    page.click('#graphSaveGroup')
    # A toast is transient. Wait for the committed IndexedDB preset instead.
    page.wait_for_function("""()=>new Promise(resolve=>{
      const open=indexedDB.open('faza-studio',2)
      open.onerror=()=>resolve(false)
      open.onsuccess=()=>{
        const db=open.result
        const tx=db.transaction('groups','readonly')
        const request=tx.objectStore('groups').get('Branch test')
        tx.oncomplete=()=>{db.close();resolve(request.result?.name==='Branch test'&&request.result.kind==='layers')}
        tx.onerror=()=>{db.close();resolve(false)}
      }
    })""")
    page.click('#graphUngroup')
    assert page.locator('.graph-group').count() == 0
    before = page.locator('.unit[data-node-id]').count()
    page.click('#graphInsertGroup')
    page.get_by_role('button', name='Branch test · Группа слоёв').click()
    # Insertion prepares media asynchronously; test actual graph state.
    expect(page.locator('.unit[data-node-id]')).to_have_count(before + 4, timeout=60000)
    expect(page.locator('.graph-group')).to_have_count(1, timeout=60000)
    node('rightfx').get_by_label('Сбросить Вход').click()
    assert node('rightfx').locator('[aria-label="Сбросить Вход"]').count() == 0
    page.click('#graphAdd')
    page.get_by_label('Поиск узла').fill('Bloom')
    page.locator('.graph-picker button[data-kind="Bloom"]').click()
    page.wait_for_selector('.unit[data-node-id] button:text-is("Bloom")')
    print('DAG UI: link, cycle rejection, panel switch, grouping, saved group insertion, reset, node search passed', flush=True)
    assert not errors, errors
    browser.close()
