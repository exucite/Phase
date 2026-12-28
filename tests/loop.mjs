import test from 'node:test'
import assert from 'node:assert/strict'
import {loopFrame,loopDuration,seamDifference} from '../src/loop.js'
const loop={enabled:true,start:2,end:6,blend:1}

test('cycle wraps end exclusively and preserves intro time',()=>{
 assert.equal(loopDuration(loop),4)
 assert.equal(loopFrame(loop,1.9).time,1.9)
 assert.equal(loopFrame(loop,1.9).active,false)
 assert.equal(loopFrame(loop,2).time,2)
 assert.equal(loopFrame(loop,6).time,2)
 assert.equal(loopFrame(loop,10).time,2)
 assert.equal(loopFrame(loop,10.25).time,2.25)
 assert.equal(loopFrame({...loop,enabled:false},10).time,10)
 assert.equal(loopFrame({...loop,end:2},10).time,10)
})
test('seam uses smoothstep toward head, excludes end and clamps blend',()=>{
 const mid=loopFrame(loop,5.5)
 assert.equal(mid.weight,.5)
 assert.equal(mid.headTime,2)
 assert.equal(loopFrame(loop,5).weight,0)
 const tail=loopFrame(loop,6-1/60)
 assert.ok(tail.time<6&&tail.time>5.9&&tail.weight>.99&&tail.weight<1)
 assert.equal(loopFrame(loop,6).weight,0)
 assert.equal(loopFrame({...loop,blend:200},4).weight,0)
 assert.equal(loopFrame({...loop,blend:0},5.99).weight,0)
 assert.deepEqual(loopFrame(loop,13.75),loopFrame(loop,5.75))
})
test('seam difference reports normalized pixel error',()=>{
 const same=Uint8Array.of(4,6,9,255)
 assert.deepEqual(seamDifference(same,same),{mean:0,max:0,pixels:1})
 assert.deepEqual(seamDifference(Uint8Array.of(255,0,0,255),Uint8Array.of(0,0,0,255)),{mean:.25,max:1,pixels:1})
 assert.throws(()=>seamDifference(same,[]),/matching/)
})
