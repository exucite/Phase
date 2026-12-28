"""Chromium E2E for Phase 1.2/1.3. Start Vite at 127.0.0.1:5173 first."""
import json
import os
from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROME'),
                                 args=['--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    page = browser.new_page(viewport={'width': 1440, 'height': 960})
    page.set_default_timeout(60_000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto('http://127.0.0.1:5173/')
    page.wait_for_selector('#play:enabled')
    composition = page.evaluate('''async()=>{
      const {layer}=await import('/engine.js')
      return {name:'Phase 13 E2E',width:320,height:180,bg:'#050505',layers:[
        layer('wave','#ff0000',{id:'left',fx:[{id:'leftfx',name:'Invert',value:60}]}),
        layer('dust','#00ff00',{id:'right',fx:[{id:'rightfx',name:'Bloom',value:30}]})
      ]}
    }''')
    def load_project(data):
        page.set_input_files('#json', {'name': 'phase13.json', 'mimeType': 'application/json',
                                      'buffer': json.dumps(data).encode()})
        page.wait_for_function("document.querySelector('#json').value === '' && document.querySelector('#name').value === 'Phase 13 E2E'")
    def saved_project():
        page.click('#save')
        with page.expect_download() as save:
            page.click('#file')
        with open(save.value.path(),encoding='utf-8') as file:
            return json.load(file)
    def node(id):
        return page.locator(f'.unit[data-node-id="{id}"]')

    load_project(composition)
    print('Fixture loaded',flush=True)
    page.locator('#simple').press('Enter')
    page.wait_for_selector('#simpleControls:visible')
    print('Simple opened',flush=True)
    page.select_option('#simpleLayer','0')
    page.locator('#simplePower').fill('73')
    page.locator('#simplePower').dispatch_event('change')
    page.click('#view')
    assert page.get_by_role('slider', name='Сила', exact=True).input_value() == '73'
    print('Studio power preserved',flush=True)
    page.click('#graph')
    page.wait_for_selector('#graphMode:visible')
    if page.get_attribute('#graphMode','aria-pressed') == 'false':
        page.click('#graphMode')
    page.click('#fit')
    node('left').locator('.typed-out[data-port-type="color"]').click()
    node('right').locator('[data-input-type="color"]').click()
    page.wait_for_selector('.unit[data-node-id="right"] [aria-label="Сбросить Color"]')
    print('Typed Color connected',flush=True)
    # Group two effects with externally connected input and output ports.
    page.click('#graphSelect')
    node('leftfx').locator('button').first.click()
    node('rightfx').locator('button').first.click()
    page.get_by_label('Имя группы').fill('Collapsed test')
    page.click('#graphGroup')
    page.select_option('#graphGroups', label='Collapsed test')
    page.click('#graphCollapse')
    compound=page.locator('.graph-compound')
    compound.wait_for(state='visible')
    assert node('leftfx').is_hidden() and node('rightfx').is_hidden()
    input_row=compound.locator('[data-group-port-direction="inputs"][data-group-port-id="leftfx"]')
    output_row=compound.locator('[data-group-port-direction="outputs"][data-group-port-id="leftfx"]')
    input_row.locator('input').fill('Image in')
    input_row.locator('input').dispatch_event('change')
    output_row.locator('input').fill('Image out')
    output_row.locator('input').dispatch_event('change')
    assert compound.get_by_label('Вход группы Image in').is_visible()
    assert compound.get_by_label('Выход группы Image out').is_visible()
    page.locator('#simple').press('Enter')
    page.select_option('#simpleLayer','0')
    assert page.input_value('#simplePower') == '73'
    page.click('#graph')
    compound.wait_for(state='visible')
    saved=saved_project()
    assert saved['layers'][0]['power']==73 and saved['layers'][1]['colorFrom']=='left'
    group=saved['groups'][0]
    assert group['collapsed'] and group['ports']['inputs']['leftfx']=='Image in' and group['ports']['outputs']['leftfx']=='Image out', group
    print('Named collapsed ports saved',flush=True)
    load_project(saved)
    # Import returns to the canvas in some builds; reopen explicitly.
    if not page.is_visible('#nodes'):
        page.click('#graph')
    compound.wait_for(state='visible')
    assert compound.get_by_label('Вход группы Image in').is_visible()
    compound.locator('.graph-expand').click()
    compound.wait_for(state='detached')
    assert node('leftfx').is_visible()
    page.click('#view')
    print('Reimport and expand passed',flush=True)
    page.click('#toolLibrary')
    assert page.locator('#toolResults button').count()==60
    page.get_by_role('button',name='Генераторы',exact=True).click()
    assert page.locator('#toolResults button').count()==15
    page.get_by_label('Поиск инструмента').fill('Perlin')
    assert page.locator('#toolResults button').count()==1
    page.locator('#toolResults [data-tool-id="perlin"]').click()
    page.wait_for_selector('#layers .layer:nth-child(3)')
    page.click('#toolLibrary')
    page.get_by_role('button',name='Аналоговые эффекты',exact=True).click()
    assert page.locator('#toolResults button').count()==10
    page.get_by_label('Поиск инструмента').fill('Dithering')
    assert page.locator('#toolResults button').count()==1
    page.locator('#toolResults [data-tool-id="Dithering"]').click()
    page.wait_for_selector('#effects span:text-is("Dithering")')
    saved=saved_project()
    assert any(l['kind']=='perlin' and any(f['name']=='Dithering' for f in l['fx']) for l in saved['layers'])
    assert not errors, errors
    print('Phase 1.3 UI: shared Simple/Studio/Graph project, typed Color, persisted named compound ports, library counts and add actions passed',flush=True)
    browser.close()
