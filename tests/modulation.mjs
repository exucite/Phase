import test from 'node:test'
import assert from 'node:assert/strict'
import {evaluateModulation,cachedSpectrum} from '../src/modulation.js'
import {evaluate,evaluateEffect} from '../src/animation.js'
import {compositionOpacity,connectTyped} from '../src/typed-ports.js'
import {renderer,layer} from '../engine.js'
const near=(a,b,tol=1e-8)=>assert.ok(Math.abs(a-b)<tol,`${a} != ${b}`)
const m=(source,extra={})=>({source,min:0,max:100,sensitivity:100,attack:0,release:0,smoothing:0,rate:1,...extra})
const features=Object.assign([.2,.7],{features:{bandAt:(lo,hi)=>lo===60&&hi===120?.35:0,beat:.4,half:.2,quarter:.7,eighth:.6,sixteenth:.8,kick:.9,snare:.5,hihat:.3}})

test('audio sources read normalized actual feature data; sensitivity, inversion and units',()=>{
 const ctx={time:1,levels:features}
 near(evaluateModulation(m('band',{band:2}),ctx),70)
 near(evaluateModulation(m('range',{low:60,high:120,min:-180,max:180}),ctx),-54)
 near(evaluateModulation(m('beat',{division:8}),ctx),60)
 near(evaluateModulation(m('kick'),ctx),90);near(evaluateModulation(m('snare'),ctx),50);near(evaluateModulation(m('hihat'),ctx),30)
 near(evaluateModulation(m('band',{band:2,sensitivity:50,invert:true,min:-10,max:10}),ctx),3)
 near(evaluateModulation(m('range'),{time:1,levels:[]}),0)
})
test('silent oscillators and seeded random/noise are seek deterministic',()=>{
 const at=(source,time,extra)=>evaluateModulation(m(source,extra),{time,seed:123})
 near(at('sine',0),50);near(at('sine',.25),100);near(at('triangle',.5),100);near(at('saw',.75),75);near(at('timer',1.5),100)
 for(const source of ['random','noise']){const a=at(source,3.456);at(source,17.1);assert.equal(at(source,3.456),a);assert.notEqual(at(source,3.456,{seed:999}),a)}
 assert.equal(at('random',3.1),at('random',3.9));near(at('noise',4),at('random',4))
})
test('recorded pointer/keyboard held values use exact timestamp order, fields and key',()=>{
 const events=[{time:1,type:'pointer',x:.2,y:.8},{time:2,type:'keyboard',key:'Space',down:true},{time:2,type:'pointer',x:.4,y:.7},{time:3,type:'keyboard',key:'Space',down:false}]
 near(evaluateModulation(m('pointer',{axis:'y'}),{time:1.5,events}),80)
 near(evaluateModulation(m('pointer'),{time:2,events}),40)
 near(evaluateModulation(m('keyboard'),{time:2.5,events}),100)
 near(evaluateModulation(m('keyboard'),{time:3,events}),0)
 near(evaluateModulation(m('keyboard',{key:'A'}),{time:2.5,events}),0)
})
test('attack/release/smoothing use bounded reconstruction independent of frame order',()=>{
 const signal=t=>[t>=1&&t<2?1:0]
 const mod=m('band',{attack:300,release:500,smoothing:30})
 const value=t=>evaluateModulation(mod,{time:t,levels:signal(t),spectrum:signal})
 assert.ok(value(1.05)<value(1.5));assert.ok(value(2.05)>value(3));assert.ok(value(1.5)>20&&value(1.5)<100)
 const a=value(2.3);value(0);assert.equal(value(2.3),a)
 let calls=0;const slow=evaluateModulation(m('band',{attack:60000}),{time:60,levels:[1],spectrum:()=>{calls++;return [1]}})
 near(slow,100*(1-Math.exp(-1)),.001);assert.ok(calls<=121)
 let n=0;const provider=cachedSpectrum(0,[.1],()=>{n++;return [.7]});assert.equal(provider(0)[0],.1);provider(.1);provider(.1);assert.equal(n,1)
})
test('layer parameters and effect intensity override keyframes and legacy drive; typed source routes evaluated value',()=>{
 const p={layers:[layer('type','#fff',{id:'a',target:'opacity',band:1,response:100,modulations:{opacity:m('timer',{min:20,max:20}),x:m('timer',{min:30,max:30})},keys:{x:[{time:0,value:80,ease:'Hold'}]}}),layer('type','#fff',{id:'b'})]}
 assert.ok(connectTyped(p,'vector','a','b'))
 const before=JSON.stringify(p),[a,b]=evaluate(p,1,[1])
 near(a.x,30);near(b.x,30);near(compositionOpacity(a,[1]),.2)
 const f={name:'Bloom',value:80,band:1,response:100,modulation:m('timer',{min:10,max:20})};near(evaluateEffect(f,.5,[1]).value,15)
 assert.equal(JSON.stringify(p),before)
})

test('legacy frame and image DAG use explicit transform modulation without double old audio modulation',t=>{
 const old=globalThis.document,seen=[]
 function canvas(){const el={width:64,height:32},c={canvas:el,save(){},restore(){},translate(...v){seen.push(['translate',...v])},rotate(){},scale(...v){seen.push(['scale',...v])},clearRect(){},fillRect(){},drawImage(){},fillText(){}};el.getContext=()=>c;return el}
 globalThis.document={createElement:()=>canvas()};t.after(()=>{if(old===undefined)delete globalThis.document;else globalThis.document=old})
 const p={layers:[layer('type','#fff',{id:'source',target:'scale',response:100,band:1,modulations:{scale:m('timer',{min:150,max:150}),x:m('timer',{min:25,max:25})}})]}
 const r=renderer(canvas())
 r(p,1,[1]);assert.deepEqual(seen,[['translate',16,16],['scale',.048,.048]])
 seen.length=0;p.layers[0].outputFrom='source';r(p,1,[1]);assert.deepEqual(seen,[['translate',16,16],['scale',.048,.048]])
 r.dispose()
})
