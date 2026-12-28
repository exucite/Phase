import test from 'node:test'
import assert from 'node:assert/strict'
import {layer} from '../src/templates.js'
import {migrate,move,history} from '../src/project.js'
import {nodeIndex,imageInput,imageOutput,connectImage,disconnectImage,connectOutput,disconnectOutput,validateGraph,pruneGraph,createGroup,removeGroup,cloneLayer} from '../src/node-graph.js'

const fx=(id,name='Bloom')=>({id,name,value:40})
const scene=()=>migrate({layers:[
 layer('flow','#fff000',{id:'a',fx:[fx('a1'),fx('a2','CRT')]}),
 layer('wave','#00ffff',{id:'b',fx:[fx('b1','VHS'),fx('b2','RGB Shift')]}),
 layer('dust','#ff00ff',{id:'c',fx:[fx('c1')]})
]})
const snapshot=p=>JSON.stringify(p)

test('implicit chains preserve legacy ordering and all nodes have unique typed entries',()=>{
 const p=scene(), index=nodeIndex(p)
 assert.equal(index.size,8)
 assert.equal(index.get('a').layer,p.layers[0])
 assert.equal(index.get('a').fx,null)
 assert.equal(index.get('a').index,-1)
 assert.equal(index.get('a').input,null)
 assert.equal(index.get('a2').fx,p.layers[0].fx[1])
 assert.equal(index.get('a2').index,1)
 assert.equal(index.get('a2').input,'a1')
 assert.equal(imageInput(p,'a1'),'a')
 assert.equal(imageInput(p,'a2'),'a1')
 assert.equal(imageOutput(p,'a'),'a2')
 assert.equal(imageOutput(p,'c'),'c1')
 assert.doesNotThrow(()=>validateGraph(p))
})

test('cross-layer fan-out does not move effects or destroy the original branch',()=>{
 const p=scene()
 assert.equal(connectImage(p,'a1','b1'),true)
 assert.equal(connectImage(p,'a1','c1'),true)
 assert.equal(imageInput(p,'b1'),'a1')
 assert.equal(imageInput(p,'c1'),'a1')
 assert.equal(imageInput(p,'a2'),'a1')
 assert.deepEqual(p.layers[1].fx.map(f=>f.id),['b1','b2'])
 assert.equal(imageInput(p,'b2'),'b1')
 assert.equal(imageOutput(p,'b'),'b2')
 assert.doesNotThrow(()=>validateGraph(p))
 assert.equal(disconnectImage(p,'b1'),true)
 assert.equal(imageInput(p,'b1'),'b')
 assert.equal(imageInput(p,'c1'),'a1')
})

test('cycle and unknown endpoints are rejected atomically including implicit chain edges',()=>{
 const p=scene()
 for(const [from,to] of [['a2','a1'],['a1','a1'],['missing','a1'],['a1','missing'],['a1','a']]){
  const before=snapshot(p)
  assert.equal(connectImage(p,from,to),false,`${from} -> ${to}`)
  assert.equal(snapshot(p),before)
 }
 assert.equal(connectImage(p,'a2','b1'),true)
 let before=snapshot(p)
 assert.equal(connectImage(p,'b2','a1'),false)
 assert.equal(snapshot(p),before)
 // Explicit override makes reverse order legal; disconnecting would restore a cycle.
 assert.equal(connectImage(p,'b','a2'),true)
 assert.equal(connectImage(p,'a2','a1'),true)
 before=snapshot(p)
 assert.equal(disconnectImage(p,'a2'),false)
 assert.equal(snapshot(p),before)
 assert.doesNotThrow(()=>validateGraph(p))
})

test('output can select an intermediate cross-layer image without changing effect ownership',()=>{
 const p=scene(),before=snapshot(p)
 assert.equal(connectOutput(p,'missing','b'),false)
 assert.equal(connectOutput(p,'a1','missing'),false)
 assert.equal(snapshot(p),before)
 assert.equal(connectOutput(p,'a1','b'),true)
 assert.equal(imageOutput(p,'b'),'a1')
 assert.equal(imageInput(p,'b2'),'b1')
 assert.equal(disconnectOutput(p,'b'),true)
 assert.equal(imageOutput(p,'b'),'b2')
})

test('JSON migration and history preserve graph connections and group metadata',()=>{
 const p=scene(),h=history()
 h.record(p)
 assert.equal(connectImage(p,'a1','b1'),true)
 assert.equal(connectOutput(p,'a1','c'),true)
 const group=createGroup(p,'Shared branch',['a1','b1'])
 assert.ok(group)
 assert.deepEqual(group.nodes,['a1','b1'])
 assert.ok(group.id)
 h.record(p)
 assert.deepEqual(migrate(JSON.parse(snapshot(p))),p)
 const undone=h.step(false)
 assert.equal(imageInput(undone,'b1'),'b')
 assert.equal(imageOutput(undone,'c'),'c1')
 assert.deepEqual(h.step(true),p)
 assert.equal(removeGroup(p,group.id),true)
 assert.equal((p.groups??[]).some(g=>g.id===group.id),false)
})

test('migration rejects broken explicit links and cycles in saved projects',()=>{
 const p=scene(); p.layers[0].fx[0].inputFrom='missing'
 assert.throws(()=>validateGraph(p))
 assert.throws(()=>migrate(p))
 const q=scene();q.layers[0].fx[0].inputFrom='a2'
 assert.throws(()=>migrate(q))
 const r=scene();r.layers[0].outputFrom='missing'
 assert.throws(()=>migrate(r))
})

test('deleting a source removes stale links, output override and group membership',()=>{
 const p=scene()
 assert.ok(connectImage(p,'a1','b1'))
 assert.ok(connectOutput(p,'a2','c'))
 assert.ok(createGroup(p,'Group',['a1','a2','b1']))
 p.layers.splice(0,1)
 pruneGraph(p)
 assert.equal(imageInput(p,'b1'),'b')
 assert.equal(imageOutput(p,'c'),'c1')
 assert.ok((p.groups??[]).every(g=>g.nodes.every(id=>nodeIndex(p).has(id))))
 assert.doesNotThrow(()=>validateGraph(p))
 assert.deepEqual(migrate(JSON.parse(snapshot(p))),p)
})

test('move does not introduce a cycle into the explicit DAG',()=>{
 const p=scene()
 assert.ok(connectImage(p,'b1','a2'))
 const before=snapshot(p)
 // Moving a2 before b1 would make b1 -> a2 -> b1.
 const ok=move(p,'a2','b')
 if(!ok)assert.equal(snapshot(p),before)
 assert.doesNotThrow(()=>validateGraph(p))
 assert.deepEqual(migrate(JSON.parse(snapshot(p))),p)
})


test('group membership is non-overlapping, duplicate IDs deduplicate, invalid names are atomic',()=>{
 const p=scene()
 const group=createGroup(p,'  Group  ',['a','a','a1'])
 assert.ok(group)
 assert.equal(group.name,'Group')
 assert.deepEqual(group.nodes,['a','a1'])
 const before=snapshot(p)
 assert.equal(createGroup(p,'another',['a1','b']),null)
 assert.equal(createGroup(p,'',['b']),null)
 assert.equal(createGroup(p,'unknown',['missing']),null)
 assert.equal(snapshot(p),before)
 assert.equal(removeGroup(p,'missing'),false)
 assert.equal(snapshot(p),before)
 const q=structuredClone(p)
 q.groups.push({id:'extra',name:'Overlap',nodes:['a']})
 assert.throws(()=>migrate(q))
})

test('cloning a layer remaps its own image references and preserves external references',()=>{
 const p=scene()
 assert.ok(connectImage(p,'b','a1'))
 assert.ok(connectImage(p,'a','a2'))
 assert.ok(connectOutput(p,'a1','a'))
 const a=cloneLayer(p,'a')
 assert.notEqual(a.id,'a')
 assert.notEqual(a.fx[0].id,'a1')
 assert.notEqual(a.fx[1].id,'a2')
 assert.equal(a.fx[0].inputFrom,'b')
 assert.equal(a.fx[1].inputFrom,a.id)
 assert.equal(a.outputFrom,a.fx[0].id)
 p.layers.push(a)
 assert.equal(nodeIndex(p).size,11)
 assert.doesNotThrow(()=>validateGraph(p))
 assert.deepEqual(migrate(JSON.parse(snapshot(p))),p)
})
