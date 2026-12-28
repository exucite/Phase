import test from 'node:test'
import assert from 'node:assert/strict'
import {cubicBezier,curveValue,easing,sample,evaluateEffect,evaluate} from '../src/animation.js'
import {layer} from '../engine.js'
const near=(a,b,tol=1e-8)=>assert.ok(Math.abs(a-b)<tol,`${a} != ${b}`)
const keys=(a,b,ease='Linear',bezier)=>[{time:0,value:a,ease,bezier},{time:2,value:b,ease:'Hold'}]

test('Cubic Bézier timing solves time x, preserves precise endpoints, and allows y overshoot',()=>{
 near(cubicBezier(.5,[.25,.1,.25,1]),.802403387584857,.00000001)
 for(const x of [1e-8,.1,.5,.9,1-1e-8])near(cubicBezier(x,[.42,.42,.58,.58]),x)
 near(cubicBezier(0,[0,3,1,-2]),0);near(cubicBezier(1,[0,3,1,-2]),1)
 assert.ok(cubicBezier(.35,[.2,3,.8,3])>1)
 assert.ok(cubicBezier(.35,[.2,-2,.8,-2])<0)
 near(easing['Cubic Bézier'](.5),cubicBezier(.5))
})
test('degenerate vertical tangent and flat midpoint are robust and finite',()=>{
 for(const x of [1e-12,1e-9,.001,.1,.5,.999999]){
  const u=Math.cbrt(x);near(cubicBezier(x,[0,0,0,1]),3*(1-u)*u*u+u**3,1e-8)
 }
 near(cubicBezier(.5,[1,0,0,1]),.5)
 for(const x of [.49999999,.50000001]){
  const u=.5+Math.cbrt((x-.5)/4);near(cubicBezier(x,[1,0,0,1]),3*(1-u)*u*u+u**3,1e-6)
 }
 assert.ok(Number.isFinite(cubicBezier(.5,[0,Infinity,1,1])))
})
test('sample uses outgoing curve, exact endpoints, binary search, hold and deterministic seek',()=>{
 const track=[{time:0,value:5,ease:'Hold'},{time:1,value:20,ease:'Cubic Bézier',bezier:[0,0,0,1]},{time:3,value:80,ease:'Linear'}]
 assert.equal(sample(track,-1),5);assert.equal(sample(track,.99),5);assert.equal(sample(track,1),20);assert.equal(sample(track,3),80);assert.equal(sample(track,Infinity),80)
 const expected=20+60*cubicBezier(.5,[0,0,0,1]),v=sample(track,2);near(v,expected);sample(track,0);assert.equal(sample(track,2),v)
 const long=Array.from({length:10000},(_,i)=>({time:i,value:i,ease:'Linear'}));near(sample(long,7567.25),7567.25)
 assert.equal(sample([],1),undefined)
 for(const name of ['Linear','Ease In','Ease Out','Ease In Out','Bounce','Elastic','Hold'])near(curveValue(name,.37),easing[name](.37))
})
test('effect independent mix/response animation applies before audio, explicit strength modulation overrides legacy',()=>{
 const f={name:'Bloom',value:10,band:1,response:0,mix:0,keys:keys(10,30),parameterKeys:{mix:keys(0,100),response:keys(0,100)}}
 const before=JSON.stringify(f),at=evaluateEffect(f,1,[.5]);near(at.mix,50);near(at.response,50);near(at.value,45)
 const mod={...f,modulation:{source:'timer',rate:1,min:5,max:10}};const out=evaluateEffect(mod,1,[1]);near(out.mix,50);near(out.response,50);near(out.value,10)
 assert.equal(JSON.stringify(f),before)
 const over={...f,parameterKeys:{mix:keys(-10,120),response:keys(120,-10)}};const clamped=evaluateEffect(over,2,[1]);assert.equal(clamped.mix,100);assert.equal(clamped.response,0)
 const old={name:'VHS',value:60};assert.equal(evaluateEffect(old,1),old)
})
test('layer Bézier key tracks interpolate then explicit modulation overrides as before',()=>{
 const l=layer('type','#fff',{id:'l',keys:{x:keys(0,100,'Cubic Bézier',[.25,.1,.25,1]),power:keys(10,80)},modulations:{power:{source:'timer',min:40,max:40}}})
 const [out]=evaluate({layers:[l]},1);near(out.x,100*cubicBezier(.5));assert.equal(out.power,40)
 assert.equal(l.x,50)
})
