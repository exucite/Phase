import test from 'node:test'
import assert from 'node:assert/strict'
import {curveModes,curvePoints,normalizeBezier} from '../src/curve-editor.js'
import {curveValue} from '../src/animation.js'

test('curve preview uses exact engine easing including cubic handles',()=>{
 const handles=[.12,1.8,.7,-.5]
 for(const ease of curveModes.filter(e=>e!=='Hold')){
  const points=curvePoints(ease,handles,24)
  assert.equal(points.length,25)
  assert.deepEqual(points[0],[0,0]);assert.deepEqual(points.at(-1),[1,1])
  for(const [x,y] of points)assert.ok(Math.abs(y-curveValue(ease,x,handles))<1e-10,ease)
 }
})
test('hold jumps only at next key and numeric handles respect domain',()=>{
 assert.deepEqual(curvePoints('Hold'),[[0,0],[1,0],[1,1]])
 assert.deepEqual(normalizeBezier([-8,-10,5,20]),[0,-2,1,3])
 assert.deepEqual(normalizeBezier([NaN,undefined,Infinity]),[.25,.1,.25,1])
})
