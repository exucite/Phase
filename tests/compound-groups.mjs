import test from 'node:test'
import assert from 'node:assert/strict'
import {migrate} from '../src/project.js'
import {layer} from '../src/templates.js'
import {createGroup,groupPorts,renameGroupPort,setGroupCollapsed,connectGroupInput,connectImage,connectOutput,pruneGraph,validateGraph,imageInput} from '../src/node-graph.js'
import {captureGroup,instantiateGroup} from '../src/group-presets.js'
import {connectTyped} from '../src/typed-ports.js'

const fx=(id,name='Bloom')=>({id,name,value:40})
const scene=()=>migrate({layers:[
 layer('flow','#ffffff',{id:'a',fx:[fx('a1'),fx('a2','VHS')]}),
 layer('wave','#ffffff',{id:'b',fx:[fx('b1','CRT'),fx('b2','RGB Shift')]}),
 layer('dust','#ffffff',{id:'c',fx:[fx('c1')]})
]})

test('boundary ports are stable, typed, and internal ports can be exposed by naming',()=>{
 const p=scene(),g=createGroup(p,'Effect chain',['a1','a2'])
 assert.ok(g)
 assert.deepEqual(groupPorts(p,g.id).inputs.map(x=>[x.id,x.nodeId,x.sourceId]),[['a1','a1','a']])
 assert.deepEqual(groupPorts(p,g.id).outputs.map(x=>x.id),['a2'])
 assert.ok(renameGroupPort(p,g.id,'inputs','a1','Video In'))
 assert.ok(renameGroupPort(p,g.id,'inputs','a2','Alternate In'))
 assert.ok(renameGroupPort(p,g.id,'outputs','a1','Internal Tap'))
 assert.ok(setGroupCollapsed(p,g.id,true))
 const before=JSON.stringify(p)
 assert.equal(renameGroupPort(p,g.id,'outputs','b1','Invalid'),false)
 assert.equal(renameGroupPort(p,g.id,'inputs','a1',''),false)
 assert.equal(setGroupCollapsed(p,g.id,'yes'),false)
 assert.equal(JSON.stringify(p),before)
 const q=migrate(JSON.parse(before))
 assert.equal(q.groups[0].collapsed,true)
 assert.deepEqual(groupPorts(q,g.id).inputs.map(x=>[x.id,x.name]),[['a1','Video In'],['a2','Alternate In']])
 assert.deepEqual(groupPorts(q,g.id).outputs[0],{id:'a1',nodeId:'a1',name:'Internal Tap'})
})

test('compound input connects to actual DAG and rejects cycles atomically',()=>{
 const p=scene(),g=createGroup(p,'Chain',['a1','a2'])
 assert.ok(connectGroupInput(p,g.id,'a1','b1'))
 assert.equal(imageInput(p,'a1'),'b1')
 assert.equal(groupPorts(p,g.id).inputs[0].sourceId,'b1')
 const before=JSON.stringify(p)
 assert.equal(connectGroupInput(p,g.id,'a1','a2'),false)
 assert.equal(connectGroupInput(p,g.id,'missing','b1'),false)
 assert.equal(JSON.stringify(p),before)
 assert.ok(renameGroupPort(p,g.id,'input','a2','Alt'))
 assert.ok(connectGroupInput(p,g.id,'a2','c1'))
 assert.equal(imageInput(p,'a2'),'c1')
 assert.ok(connectGroupInput(p,g.id,'a2','a1'))
 assert.equal(groupPorts(p,g.id).inputs.find(x=>x.id==='a2').sourceId,'a1')
})

test('effect preset preserves collapsed state and remaps named ports on a new target',()=>{
 const p=scene(),g=createGroup(p,'Reusable',['a1','a2'])
 renameGroupPort(p,g.id,'input','a1','Signal')
 renameGroupPort(p,g.id,'output','a1','Tap')
 renameGroupPort(p,g.id,'output','a2','Processed')
 setGroupCollapsed(p,g.id,true)
 const preset=JSON.parse(JSON.stringify(captureGroup(p,g.id)))
 assert.equal(preset.kind,'effects')
 const result=instantiateGroup(p,preset,'b')
 const added=result.project.layers[1].fx.slice(2)
 const restored=result.project.groups.find(x=>x.id===result.groupId)
 assert.ok(restored.collapsed)
 assert.deepEqual(restored.ports.inputs,{[added[0].id]:'Signal'})
 assert.deepEqual(groupPorts(result.project,restored.id).outputs.map(x=>[x.id,x.name]),[[added[0].id,'Tap'],[added[1].id,'Processed']])
 assert.equal(imageInput(result.project,added[0].id),'b2')
 assert.equal(imageInput(result.project,added[1].id),added[0].id)
 assert.equal(p.layers[1].fx.length,2)
})

test('branched groups preserve dependencies, typed links and raw node identities on paste',()=>{
 const p=scene()
 assert.ok(connectImage(p,'c1','a1'))
 assert.ok(connectImage(p,'a1','b1'))
 assert.ok(connectTyped(p,'color','c','b'))
 assert.ok(connectOutput(p,'a1','b'))
 const g=createGroup(p,'Branch',['a1','a2','b1'])
 renameGroupPort(p,g.id,'inputs','a1','External source')
 renameGroupPort(p,g.id,'outputs','a1','Split')
 setGroupCollapsed(p,g.id,true)
 const preset=captureGroup(p,g.id)
 assert.equal(preset.kind,'layers')
 const {project,groupId}=instantiateGroup(p,preset,'b')
 const [a,b,c]=project.layers.slice(3)
 const ports=groupPorts(project,groupId)
 assert.equal(b.colorFrom,c.id)
 assert.equal(b.outputFrom,a.fx[0].id)
 assert.equal(b.fx[0].inputFrom,a.fx[0].id)
 assert.equal(a.fx[0].inputFrom,c.fx[0].id)
 assert.equal(ports.inputs.find(x=>x.name==='External source').sourceId,c.fx[0].id)
 assert.equal(ports.outputs.find(x=>x.name==='Split').nodeId,a.fx[0].id)
 assert.doesNotThrow(()=>validateGraph(project))
})

test('invalid compound metadata fails import, deleted ports prune without damaging survivors',()=>{
 const p=scene(),g=createGroup(p,'Compound',['a','a1','a2'])
 assert.equal(renameGroupPort(p,g.id,'inputs','a','Invalid'),false)
 renameGroupPort(p,g.id,'inputs','a1','Entry')
 renameGroupPort(p,g.id,'outputs','a2','Finish')
 const q=structuredClone(p);q.groups[0].ports.inputs.a='Invalid'
 assert.throws(()=>validateGraph(q))
 const r=structuredClone(p);r.groups[0].collapsed='yes'
 assert.throws(()=>migrate(r))
 p.layers[0].fx.shift();pruneGraph(p)
 assert.deepEqual(g.nodes,['a','a1','a2']) // pruner replaces metadata, not external references
 assert.deepEqual(p.groups[0].nodes,['a','a2'])
 assert.deepEqual(p.groups[0].ports.inputs,{})
 assert.deepEqual(p.groups[0].ports.outputs,{a2:'Finish'})
 assert.doesNotThrow(()=>migrate(p))
})
