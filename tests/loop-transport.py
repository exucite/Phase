"""Run against Vite; isolated real Web Audio transport (no music fixture)."""
import io
import os
import struct
import wave
from playwright.sync_api import sync_playwright

pcm = io.BytesIO()
with wave.open(pcm, "wb") as track:
    track.setparams((1, 2, 8000, 0, "NONE", "not compressed"))
    # Synthetic silence is enough to test real loop scheduling.
    track.writeframes(struct.pack("<h", 0) * 8000 * 3)
url = os.getenv("STUDIO_URL", "http://127.0.0.1:5173").rstrip("/")
with sync_playwright() as pw:
    browser = pw.chromium.launch(
        executable_path=os.getenv("CHROME"),
        args=["--autoplay-policy=no-user-gesture-required"],
    )
    page = browser.new_page()
    page.route("**/loop-transport-test", lambda route: route.fulfill(
        content_type="text/html", body="<!doctype html><title>Loop transport</title>"))
    page.goto(url + "/loop-transport-test")
    result = page.evaluate("""async bytes=>{
      const native=AudioContext.prototype.createBufferSource
      let node,created=0,context
      AudioContext.prototype.createBufferSource=function(){
        context=this;created++;node=native.call(this);return node
      }
      const sound=await import('/sound.js')
      const assert=(cond,message)=>{if(!cond)throw Error(message)}
      const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms))
      const eq=(x,y)=>Math.abs(x-y)<.002
      const inRegion=()=>sound.position()>=.2&&sound.position()<.5
      try{
        await sound.load(new File([new Uint8Array(bytes)],'test.wav',{type:'audio/wav'}))
        assert(eq(sound.length,3)&&!sound.silent,'real track loaded')
        assert(!sound.getLoop().enabled,'default loop off')
        sound.seek(2)
        sound.setLoop({enabled:true,start:.2,end:.5,blend:.9})
        assert(eq(sound.position(),2),'paused outside region allowed')
        assert(eq(sound.getLoop().blend,.15),'blend limited to half region')
        sound.play()
        await context.resume()
        assert(sound.playing()&&node.loop&&eq(node.loopStart,.2)&&eq(node.loopEnd,.5),'native PCM source loop configured')
        assert(inRegion(),'outside seek clamps on play')
        const before=context.currentTime, initial=sound.position()
        await delay(410)
        assert(sound.playing()&&inRegion(),'native loop continues beyond region boundary')
        const expected=.2+((initial-.2+context.currentTime-before)%.3+.3)%.3
        assert(Math.abs(sound.position()-expected)<.025,'position wraps using audio clock')
        const old=node,id=created
        sound.setLoop({enabled:true,start:.2,end:.5,blend:.15})
        sound.setLoop({enabled:true,start:.2,end:.5,blend:.04})
        assert(old===node&&id===created,'unchanged region and blend-only changes do not restart audio')
        sound.setLoop({enabled:true,start:.1,end:.8,blend:0})
        assert(sound.playing()&&old!==node&&eq(node.loopStart,.1)&&eq(node.loopEnd,.8),'region changes while playing')
        sound.seek(2)
        assert(sound.playing()&&sound.position()<.8,'seek during playback stays in loop')
        sound.pause()
        sound.seek(1.7)
        assert(eq(sound.position(),1.7),'paused seek remains unrestricted')
        sound.setSilent(true,.4)
        assert(eq(sound.getLoop().end,.4)&&sound.getLoop().enabled,'silent length clamps active loop')
        sound.setLoop({enabled:true,start:.1,end:3,blend:.01})
        sound.play()
        assert(sound.playing()&&node.loop&&node.buffer.length===1,'silent loop uses disconnected dummy')
        await delay(500)
        assert(sound.playing()&&sound.position()>=.1&&sound.position()<.4,'silent preview wraps')
        sound.pause()
        sound.setLoop({enabled:true,start:2,end:3,blend:10})
        assert(!sound.getLoop().enabled,'empty region safely disabled')
        sound.setSilent(false)
        assert(eq(sound.length,3)&&sound.getLoop().enabled&&eq(sound.getLoop().start,2),'effective region refreshed with new length')
        sound.setLoop()
        sound.seek(2.85)
        sound.play()
        await delay(260)
        assert(!sound.playing()&&eq(sound.position(),0),'nonlooping playback ends and resets')
        return 'loop transport checks passed'
      }finally{sound.pause();AudioContext.prototype.createBufferSource=native}
    }""", list(pcm.getvalue()))
    print(result)
    browser.close()
