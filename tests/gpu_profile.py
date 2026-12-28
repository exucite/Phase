"""Profile actual Phase rendering through its browser engine; print JSON only."""
import argparse
import json
import os
import sys
from playwright.sync_api import sync_playwright

PROFILE = r"""async ({origin, width, height, frames, warmup, template, backend}) => {
  // Observe the actual application's WebGL context, not a second probe canvas.
  const original = HTMLCanvasElement.prototype.getContext
  let gl
  HTMLCanvasElement.prototype.getContext = function(type, ...args) {
    const context = original.call(this, type, ...args)
    if (context && (type === 'webgl' || type === 'experimental-webgl')) gl = context
    return context
  }
  let teardown
  try {
    const {renderer, templates, resourceStats, disposeResources, prepare} = await import(origin+'/engine.js')
    const {migrate} = await import(origin+'/src/project.js')
    const selected = templates.find(item => item.name === template)
    if (!selected) throw Error('Unknown template: '+template)
    const project = migrate(structuredClone(selected))
    project.width = width
    project.height = height
    const canvas = document.createElement('canvas')
    canvas.width = width; canvas.height = height
    await prepare(project)
    const draw = renderer(canvas)
    teardown = () => { draw.dispose(); disposeResources(); canvas.width=0; canvas.height=0 }
    const bands = t => Array.from({length:8}, (_,i) => .45+.25*Math.sin(t*7+i))
    const renderFrame = i => { const t=i/60; draw(project,t,bands(t),bands) }
    // Warm shader programs, textures and Canvas2D before the samples.
    // Always perform at least one frame to identify the actual backend.
    for(let i=0;i<Math.max(1,warmup);i++) renderFrame(i)
    if(!gl || gl.isContextLost()) throw Error('Template must exercise a working WebGL context')
    gl.finish()
    const debug=gl.getExtension('WEBGL_debug_renderer_info')
    const vendor=debug ? gl.getParameter(debug.UNMASKED_VENDOR_WEBGL) : null
    const device=debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : null
    const info=[vendor,device].filter(Boolean).join(' ')
    const isSoftware = /swiftshader|llvmpipe|softpipe|software rasterizer|software adapter|microsoft basic render driver|lavapipe|warp/i.test(info)
    const isVirtual = /virtual|virgl|vmware|parallels|remote/i.test(info)
    const isHardwareNamed = /nvidia|radeon|amd|intel\(r\)|intel.*graphics|apple|adreno|mali|powervr/i.test(info)
    const classification=isSoftware?'software':(!isVirtual&&isHardwareNamed?'hardware-reported':'unknown')
    const timer=gl.getExtension('EXT_disjoint_timer_query')
    const queries=[], wall=[], submit=[]
    let disjoint=false
    const summary=values=>{
      if(!values.length)return null
      const sorted=values.slice().sort((a,b)=>a-b)
      const quantile=q=>sorted[Math.max(0,Math.ceil(q*sorted.length)-1)]
      const round=x=>Number(x.toFixed(3))
      return {count:sorted.length,mean_ms:round(values.reduce((a,b)=>a+b,0)/values.length),
        median_ms:round(quantile(.5)),p95_ms:round(quantile(.95)),max_ms:round(sorted.at(-1))}
    }
    try {
      for(let i=0;i<frames;i++){
        if(gl.isContextLost())throw Error('WebGL context lost during profile')
        let query=null
        if(timer){
          disjoint ||= !!gl.getParameter(timer.GPU_DISJOINT_EXT)
          query=timer.createQueryEXT()
          if(query){queries.push(query);timer.beginQueryEXT(timer.TIME_ELAPSED_EXT,query)}
        }
        const start=performance.now()
        try {
          renderFrame(warmup+i+1)
          submit.push(performance.now()-start)
        } finally {if(query)timer.endQueryEXT(timer.TIME_ELAPSED_EXT)}
        gl.finish()
        wall.push(performance.now()-start)
      }
      const gpu=[]
      let unavailable=false
      if(timer&&queries.length===frames){
        const deadline=performance.now()+8000
        while(queries.some(q=>!timer.getQueryObjectEXT(q,timer.QUERY_RESULT_AVAILABLE_EXT))&&performance.now()<deadline){
          disjoint ||= !!gl.getParameter(timer.GPU_DISJOINT_EXT)
          await new Promise(resolve=>setTimeout(resolve,16))
        }
        disjoint ||= !!gl.getParameter(timer.GPU_DISJOINT_EXT)
        unavailable=queries.some(q=>!timer.getQueryObjectEXT(q,timer.QUERY_RESULT_AVAILABLE_EXT))
        if(!disjoint&&!unavailable)for(const q of queries)gpu.push(timer.getQueryObjectEXT(q,timer.QUERY_RESULT_EXT)/1e6)
      }
      return {template,width,height,warmup_frames:Math.max(1,warmup),sample_frames:frames,
        backend:{requested:backend,classification,unmasked_vendor:vendor,unmasked_renderer:device,
          webgl_vendor:gl.getParameter(gl.VENDOR),webgl_renderer:gl.getParameter(gl.RENDERER),version:gl.getParameter(gl.VERSION)},
        frame_submit:summary(submit),frame_with_webgl_finish:summary(wall),
        gpu_timer:{extension_available:!!timer,disjoint,available:gpu.length===frames,
          reason:gpu.length===frames?null:(!timer?'extension unavailable':disjoint?'GPU clock disjoint':unavailable?'query timeout':'query allocation failed'),timing:summary(gpu)},
        resources:resourceStats()}
    }finally{if(timer&&!gl.isContextLost())for(const query of queries)timer.deleteQueryEXT(query)}
  } finally {try {if(teardown)teardown()}finally{HTMLCanvasElement.prototype.getContext=original}}
}"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default="http://127.0.0.1:5173")
    parser.add_argument("--width", type=int, default=1280)
    parser.add_argument("--height", type=int, default=720)
    parser.add_argument("--frames", type=int, default=30)
    parser.add_argument("--warmup", type=int, default=5)
    parser.add_argument("--template", default="Liquid Mercury", help="Name of a WebGL-enabled template")
    parser.add_argument("--backend", choices=("auto", "software"), default="auto")
    parser.add_argument("--require-hardware", action="store_true", help="Exit 2 if browser does not report a named hardware renderer")
    args = parser.parse_args()
    if not (1 <= args.frames <= 1000 and 1 <= args.warmup <= 1000 and
            args.width > 0 and args.height > 0 and args.width * args.height <= 33554432):
        parser.error("frames and warmup must be 1..1000; use positive dimensions up to 32 MiPixels")
    origin = args.url.rstrip("/")
    flags = ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] if args.backend == "software" else []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv("CHROME"), args=flags)
        try:
            page = browser.new_page()
            # Same-origin isolated tab prevents UI animation or audio work from
            # competing with the measured rendering function.
            page.route("**/gpu-profile", lambda route: route.fulfill(
                content_type="text/html", body="<!doctype html><title>Phase profile</title>"))
            page.goto(origin + "/gpu-profile")
            report = page.evaluate(PROFILE, dict(origin=origin, width=args.width, height=args.height,
                                                  frames=args.frames, warmup=args.warmup,
                                                  template=args.template, backend=args.backend))
            report["browser_version"] = browser.version
            print(json.dumps(report, ensure_ascii=False, indent=2))
        finally:
            browser.close()
    if args.require_hardware and report["backend"]["classification"] != "hardware-reported":
        print("Hardware renderer not identified; results cannot certify physical GPU performance.", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
