import {createElement,Folder,Save,Upload,Undo2,Redo2,Image,Workflow,Maximize,Scaling,
 Copy,Trash2,SkipBack,SkipForward,AudioLines,Music,DiamondPlus,Eye,EyeOff,
 ChevronUp,ChevronDown,Layers,LayoutGrid,Plus,Orbit,Flag} from 'lucide'

function icon(node,shape,only=false){
 if(only){
  node.title ||= node.textContent
  node.setAttribute('aria-label',node.title)
  node.replaceChildren()
 }
 node.prepend(createElement(shape))
}
export function toolbar(){
 const buttons={projects:Folder,save:Save,export:Upload,view:Image,graph:Workflow,upload:Music,mark:Flag}
 const tools={undo:Undo2,redo:Redo2,full:Maximize,transformMode:Scaling,jumpStart:SkipBack,jumpEnd:SkipForward,insert:DiamondPlus}
 for(const [id,shape] of Object.entries({...buttons,...tools})){
  const node=document.getElementById(id)
  if(id==='mark')node.textContent='Маркер'
  icon(node,shape,id in tools)
 }
 icon(document.querySelector('.trackTitle'),AudioLines)
 icon(document.querySelector('.library h2'),LayoutGrid)
 icon(document.querySelector('.left section:last-child h2'),Layers)
}
export function layerIcons(row,hidden){
 row.querySelectorAll('button').forEach((b,i)=>icon(b,[hidden?EyeOff:Eye,ChevronUp,ChevronDown][i],true))
}
export function inspectorIcons(panel){
 icon(panel.querySelector('h2'),Orbit)
 icon(panel.querySelector('#copy'),Copy,true)
 icon(panel.querySelector('#remove'),Trash2,true)
 icon(panel.querySelector('#addFx'),Plus,true)
}
