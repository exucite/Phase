import test from 'node:test'
import assert from 'node:assert/strict'
import {migrate} from '../src/project.js'
import {layer} from '../src/templates.js'
import {createGroup,connectImage,connectOutput,validateGraph} from '../src/node-graph.js'
import {captureGroup,instantiateGroup} from '../src/group-presets.js'
const fx=(id,name='Bloom')=>({id,name,value:40})
const scene=()=>migrate({name:'Test',width:320,height:180,layers:[layer('wave','#ffffff',{id:'a',fx:[fx('a1'),fx('a2','VHS')]}),layer('flow','#ffffff',{id:'b',fx:[fx('b1','Displacement Map')]})]})

test('a contiguous effect group is reusable on another layer and keeps its output',()=>{
 const p=scene(),g=createGroup(p,'Analog',['a1','a2'])
 const preset=captureGroup(p,g.id)
 assert.equal(preset.kind,'effects')
 assert.ok(connectOutput(p,'a','b'))
 const before=JSON.stringify(p)
 const {project,groupId}=instantiateGroup(p,preset,'b')
 assert.equal(JSON.stringify(p),before)
 const b=project.layers[1]
 assert.equal(b.fx.length,3); assert.equal(b.fx[1].inputFrom,'a'); assert.equal(b.outputFrom,b.fx.at(-1).id)
 assert.deepEqual(project.groups.find(g=>g.id===groupId).nodes,b.fx.slice(1).map(f=>f.id))
 assert.doesNotThrow(()=>validateGraph(project))
})
test('branch group carries complete dependencies, remaps image links and does not change originals',()=>{
 const p=scene();assert.ok(connectImage(p,'a1','b1'));p.layers[1].fx[0].mapFrom='a'
 const g=createGroup(p,'Cross',['b1']);const preset=captureGroup(p,g.id)
 assert.equal(preset.kind,'layers');assert.equal(preset.layers.length,2)
 const result=instantiateGroup(p,preset,'b')
 assert.equal(result.project.layers.length,4);assert.equal(p.layers.length,2)
 const [a,b]=result.project.layers.slice(2)
 assert.notEqual(a.id,'a');assert.notEqual(b.id,'b');assert.equal(b.fx[0].inputFrom,a.fx[0].id);assert.equal(b.fx[0].mapFrom,a.id)
 assert.doesNotThrow(()=>validateGraph(result.project))
})
