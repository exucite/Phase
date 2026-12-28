import test from 'node:test'
import assert from 'node:assert/strict'
import {libraryFields} from '../src/library-generators.js'

test('nine new library generators expose separate, deterministic shader definitions',()=>{
 const ids=['perlin','fractal','mandala','terrain','tunnel','ascii','waveform','spectrum','oscilloscope']
 assert.deepEqual(Object.keys(libraryFields),ids)
 assert.equal(new Set(Object.values(libraryFields).map(([label])=>label)).size,ids.length)
 assert.equal(new Set(Object.values(libraryFields).map(([,code])=>code)).size,ids.length)
 for(const [label,code] of Object.values(libraryFields)){
  assert.match(code,/uniform vec2 size;/,label)
  assert.match(code,/uniform vec3 tint;/,label)
  assert.match(code,/uniform float time,energy;/,label)
  assert.match(code,/gl_FragColor=vec4\(tint,clamp\(v,0\.,1\.\)\);/,label)
 }
})
