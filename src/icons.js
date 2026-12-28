import {createElement,Copy,Trash2,AudioLines,DiamondPlus,Eye,EyeOff,
 ChevronUp,ChevronDown,Layers,LayoutGrid,Plus,Orbit,Flag,Type,Image,Sparkles,AudioWaveform} from 'lucide'

function icon(node,shape,only=false){
 if(only){
  node.title ||= node.textContent
  node.setAttribute('aria-label',node.title)
  node.replaceChildren()
 }
 node.prepend(createElement(shape))
}
export function toolbar(){
 const mark=document.querySelector('#mark')
 mark.textContent='Маркер'
 icon(mark,Flag)
 icon(document.querySelector('#insert'),DiamondPlus,true)
 icon(document.querySelector('.trackTitle'),AudioLines)
 icon(document.querySelector('.library h2'),LayoutGrid)
 icon(document.querySelector('.stack h2'),Layers)
}
export function layerIcons(row,hidden,kind){
 const glyph={type:Type,image:Image,dust:Sparkles,knot:Orbit}[kind]||AudioWaveform
 icon(row.querySelector('i'),glyph)
 row.querySelectorAll('button').forEach((b,i)=>icon(b,[hidden?EyeOff:Eye,ChevronUp,ChevronDown][i],true))
}
export function inspectorIcons(panel){
 icon(panel.querySelector('h2'),Orbit)
 icon(panel.querySelector('#copy'),Copy,true)
 icon(panel.querySelector('#remove'),Trash2,true)
 icon(panel.querySelector('#addFx'),Plus,true)
}
