"""Exercise real 3D objects, materials, camera and local model import in Studio."""
import io
import json
import os
import struct
import subprocess
import wave
from playwright.sync_api import sync_playwright

fixture=io.BytesIO()
with wave.open(fixture,'wb') as wav:
    wav.setnchannels(1);wav.setsampwidth(2);wav.setframerate(16000);wav.writeframes(b'\x00\x00'*16000)
# Original synthetic triangle, no downloaded asset or external resource.
positions=struct.pack('<9f',-.8,-.6,0,.8,-.6,0,0,.8,0)
doc={'asset':{'version':'2.0'},'scene':0,'scenes':[{'nodes':[0]}],'nodes':[{'mesh':0}],
     'meshes':[{'primitives':[{'attributes':{'POSITION':0},'material':0}]}],
     'materials':[{'pbrMetallicRoughness':{'baseColorFactor':[.2,.8,.2,1],'metallicFactor':0,'roughnessFactor':.7},'doubleSided':True}],
     'buffers':[{'byteLength':len(positions)}],'bufferViews':[{'buffer':0,'byteOffset':0,'byteLength':len(positions),'target':34962}],
     'accessors':[{'bufferView':0,'componentType':5126,'count':3,'type':'VEC3','min':[-.8,-.6,0],'max':[.8,.8,0]}]}
chunk=json.dumps(doc,separators=(',',':')).encode();chunk+=b' '*((-len(chunk))%4)
body=struct.pack('<II',len(chunk),0x4e4f534a)+chunk+struct.pack('<II',len(positions),0x004e4942)+positions
model=struct.pack('<III',0x46546c67,2,len(body)+12)+body
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv('CHROME'),args=['--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    page=browser.new_page(viewport={'width':1366,'height':900});page.set_default_timeout(90000)
    errors=[];page.on('pageerror',lambda e: errors.append(str(e)))
    page.route('**/demo.wav',lambda r:r.fulfill(body=fixture.getvalue(),content_type='audio/wav'))
    page.goto('http://127.0.0.1:5173/');page.wait_for_selector('#play:enabled')
    empty={'name':'Three E2E','width':320,'height':180,'bg':'#050505','layers':[]}
    page.set_input_files('#json',{'name':'empty.json','mimeType':'application/json','buffer':json.dumps(empty).encode()})
    page.wait_for_function("document.querySelector('#name').value==='Three E2E'")
    def pixel():
        page.wait_for_timeout(200)
        return page.locator('#art').evaluate('(c)=>c.toDataURL()')
    blank=pixel()
    page.click('#threeLibrary');page.get_by_role('button',name='Sphere',exact=True).click()
    page.wait_for_selector('#threeControls:visible');chrome=pixel();assert chrome!=blank
    page.select_option('#three-material','wireframe');wire=pixel();assert wire!=chrome
    page.select_option('#three-material','matte');matte=pixel();assert matte!=wire
    page.select_option('#three-modifier','twist');page.locator('#three-modifierAmount').fill('85');page.locator('#three-modifierAmount').dispatch_event('change');twist=pixel();assert twist!=matte
    page.select_option('#three-camera','orthographic');orthographic=pixel();assert orthographic!=twist
    page.select_option('#parameter','rotationY');page.locator('#three-rotationY').fill('90');page.locator('#three-rotationY').dispatch_event('change');page.click('#key')
    page.wait_for_selector('.animation-key-row')
    page.set_input_files('#threeFiles',{'name':'triangle.glb','mimeType':'model/gltf-binary','buffer':model})
    page.wait_for_selector('#layers .layer:nth-child(2)');page.wait_for_function("document.querySelector('#three-material')?.value==='original'")
    imported=pixel();assert imported!=orthographic
    page.click('#save')
    with page.expect_download() as save:page.click('#file')
    with open(save.value.path(),encoding='utf-8') as file:project=json.load(file)
    assert len(project['layers'])==2,project
    sphere,loaded=project['layers'];assert sphere['kind']=='three-sphere' and sphere['modifier']=='twist' and sphere['camera']=='orthographic'
    assert sphere['keys']['rotationY'][0]['value']==90 and loaded['kind']=='three-model' and loaded['material']=='original'
    assert loaded['model']['format']=='glb' and loaded['model']['data'].startswith('data:')
    page.set_input_files('#json',{'name':'three.json','mimeType':'application/json','buffer':json.dumps(project).encode()})
    page.wait_for_function("document.querySelector('#json').value==='' && document.querySelectorAll('#layers .layer').length===2")
    assert pixel()==imported
    page.click('#mute');page.fill('#duration','0.25');page.click('#silent')
    page.click('#export');page.select_option('#resolution','480');page.select_option('#fps','24');page.select_option('#codec','vp8')
    page.wait_for_selector('#video:enabled')
    with page.expect_download(timeout=120000) as video:page.click('#video')
    path=video.value.path()
    streams=json.loads(subprocess.check_output(['ffprobe','-v','error','-count_frames','-show_streams','-of','json',str(path)]))['streams']
    assert len(streams)==1 and streams[0]['codec_type']=='video' and int(streams[0]['nb_read_frames'])==6,streams
    rgb=subprocess.check_output(['ffmpeg','-loglevel','error','-i',str(path),'-frames:v','1','-vf','scale=32:18','-pix_fmt','rgb24','-f','rawvideo','-'])
    assert max(rgb)>50,'Exported 3D frame is blank'
    assert not errors,errors
    print('Studio 3D: actual pixels, material/modifier/camera, 3D keyframe, GLB JSON round-trip and 6-frame video export passed',flush=True)
    browser.close()
