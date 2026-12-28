"""Run against Vite on port 5173 with Python Playwright and Chromium."""
import os

from playwright.sync_api import sync_playwright


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(
        executable_path=os.getenv("CHROME"),
        args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
    )
    page = browser.new_page()
    page.route("**/resource-test", lambda route: route.fulfill(
        content_type="text/html", body="<!doctype html><title>WebGL resources</title>"
    ))
    page.goto("http://127.0.0.1:5173/resource-test")
    page.evaluate("""async () => {
      const {shaderEffect, release, trimTextures, disposeResources, cache, resourceStats} = await import('/src/resources.js')
      const allocations = [], updates = []
      let gl
      function track(method, calls) {
        const prototype = WebGLRenderingContext.prototype
        const original = prototype[method]
        prototype[method] = function (...args) {
          gl = this
          calls.push(this.getParameter(this.TEXTURE_BINDING_2D))
          return original.apply(this, args)
        }
      }
      track('texImage2D', allocations)
      track('texSubImage2D', updates)

      function canvas(width, height) {
        const element = document.createElement('canvas')
        element.width = width
        element.height = height
        return element.getContext('2d')
      }
      const source = canvas(8, 6), map = canvas(5, 3), output = canvas(16, 16)
      const code = `precision mediump float;
        uniform sampler2D image, displacement;
        uniform int useMap;
        void main() {
          vec2 uv = vec2(0.5);
          gl_FragColor = useMap == 1 ? texture2D(displacement, uv) : texture2D(image, uv);
        }`
      function check(ok, message) {
        if (!ok) throw Error(message)
      }
      function draw(mapped, color) {
        shaderEffect(output, source.canvas, code, 0, 0, mapped ? map.canvas : null)
        check(gl.getError() === gl.NO_ERROR, 'WebGL error during draw')
        const pixel = output.getImageData(1, 1, 1, 1).data
        check(pixel.join() === color, 'Unexpected output pixel ' + pixel.join())
      }

      source.fillStyle = '#00ff00'
      source.fillRect(0, 0, 8, 6)
      map.fillStyle = '#ff0000'
      map.fillRect(0, 0, 5, 3)
      draw(false, '0,255,0,255')
      const sourceTexture = allocations[0]
      draw(true, '255,0,0,255')
      const mapTexture = allocations.find(texture => texture !== sourceTexture)
      check(sourceTexture && mapTexture && allocations.length === 2, 'Expected one allocation per texture')
      const stats = resourceStats()
      check(stats.textures === 2 && stats.estimatedBytes === 8*6*12 + 5*3*4 && stats.peakBytes >= stats.estimatedBytes, 'Incorrect surface accounting')
      let rejected = false
      try { shaderEffect(output, {width:stats.limits.texture+1, height:6}, code, 0, 0, null) }
      catch (error) { rejected = /WebGL/.test(error.message) }
      check(rejected && allocations.length === 2 && resourceStats().estimatedBytes === stats.estimatedBytes, 'Reject oversized resources before allocation')
      updates.length = 0
      map.fillStyle = '#0000ff'
      map.fillRect(0, 0, 5, 3)
      draw(true, '0,0,255,255')
      check(allocations.length === 2 && updates.length === 2 &&
            updates.includes(sourceTexture) && updates.includes(mapTexture), 'Same-size uploads must reuse both textures')

      source.canvas.width = 12
      source.fillStyle = '#ffffff'
      source.fillRect(0, 0, 12, 6)
      draw(true, '0,0,255,255')
      check(allocations.length === 3 && allocations[2] === sourceTexture, 'Resize source storage independently')
      map.canvas.height = 9
      map.fillStyle = '#ff0000'
      map.fillRect(0, 0, 5, 9)
      draw(true, '255,0,0,255')
      check(allocations.length === 4 && allocations[3] === mapTexture, 'Resize map storage independently')

      release({layers:[{kind:'shader', code, fx:[{name:'Displacement Map'}]}]})
      check(gl.isTexture(sourceTexture) && !gl.isTexture(mapTexture), 'Disconnecting a map must release its texture')
      draw(false, '255,255,255,255')
      draw(true, '255,0,0,255')
      check(allocations.length === 5 && allocations[4] !== mapTexture, 'Reconnected map needs fresh storage')
      const previousGl = gl
      const program = gl.getParameter(gl.CURRENT_PROGRAM)
      const buffer = gl.getVertexAttrib(0, gl.VERTEX_ATTRIB_ARRAY_BUFFER_BINDING)
      trimTextures()
      check(gl.canvas.width === 1 && gl.canvas.height === 1, 'Trimming must shrink the drawing buffer')
      check(resourceStats().estimatedBytes === 8 && resourceStats().textures === 0, 'Trim must update resource accounting')
      check(!gl.isTexture(sourceTexture) && !gl.isTexture(allocations[4]), 'Trimming must release both textures')
      check(gl.isProgram(program) && gl.isBuffer(buffer), 'Trimming must retain reusable programs and geometry')
      draw(true, '255,0,0,255')
      check(allocations.length === 7, 'Drawing after trimming must allocate both textures')
      cache.set('test-image', source.canvas)
      disposeResources()
      disposeResources()
      check(resourceStats().estimatedBytes === 0 && resourceStats().peakBytes === 0 && resourceStats().programs === 0, 'Dispose must clear accounting')
      check(!cache.size && !previousGl.isProgram(program) && !previousGl.isBuffer(buffer) &&
            !previousGl.isTexture(allocations[5]) && !previousGl.isTexture(allocations[6]), 'Incomplete disposal')
      draw(true, '255,0,0,255')
      check(allocations.length === 9, 'Drawing after disposal must allocate both textures')

      const extension = gl.getExtension('WEBGL_lose_context')
      if (!extension) return
      function event(target, name) {
        return new Promise((resolve, reject) => {
          const timer = setTimeout(() => reject(Error('Timed out waiting for ' + name)), 5000)
          target.addEventListener(name, () => {clearTimeout(timer); resolve()}, {once:true})
        })
      }
      const lost = event(gl.canvas, 'webglcontextlost')
      extension.loseContext()
      await lost
      const restored = event(window, 'faza-restore')
      await new Promise(resolve => setTimeout(resolve, 50))
      extension.restoreContext()
      await restored
      draw(true, '255,0,0,255')
      check(allocations.length === 11, 'Restored context must initialize fresh texture storage')
      disposeResources()
    }""")
    print("WebGL resource lifecycle passed")
    browser.close()
