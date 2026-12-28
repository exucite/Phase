import test from 'node:test'
import assert from 'node:assert/strict'
import {GPU_BUDGET,estimateGpuBytes,checkGpuBudget} from '../src/gpu-budget.js'
const limits={texture:16384,renderbuffer:8192,viewport:[8192,8192]}
const frame={width:3840,height:2160}
const small={width:8,height:6}
test('budget accounts for two independent textures and a preserved drawing buffer',()=>{
 assert.equal(estimateGpuBytes(small,small,{width:5,height:3}),8*6*12+5*3*4)
 assert.equal(checkGpuBudget({drawing:frame,source:frame,map:frame,limits}),3840*2160*16)
 assert.ok(checkGpuBudget({drawing:frame,source:frame,map:frame,limits})<GPU_BUDGET)
})
test('hardware dimensions and aggregate budget are checked separately',()=>{
 assert.throws(()=>checkGpuBudget({drawing:{width:8193,height:1},limits}),/WebGL/)
 assert.throws(()=>checkGpuBudget({drawing:small,source:{width:16385,height:1},limits}),/WebGL/)
 assert.throws(()=>checkGpuBudget({drawing:small,map:{width:0,height:1},limits}),/WebGL/)
 assert.throws(()=>checkGpuBudget({drawing:frame,source:frame,map:frame,limits,budget:100}),/бюджет/)
})
