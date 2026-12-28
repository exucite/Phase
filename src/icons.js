import {createElement,Copy,Trash2,AudioLines,DiamondPlus,Eye,EyeOff,
 ChevronUp,ChevronDown,Layers,LayoutGrid,Plus,Orbit,Flag,Type,Image,Sparkles,AudioWaveform,Gauge,Power,X,FilePlus2} from 'lucide'

function icon(node,shape,only=false){
 if(only){
  node.title ||= node.textContent
  node.setAttribute('aria-label',node.title)
  node.replaceChildren()
 }
 const svg=createElement(shape)
 svg.classList.add('lucide')
 svg.setAttribute('aria-hidden','true')
 node.prepend(svg)
}
export function toolbar(){
 const mark=document.querySelector('#mark')
 mark.innerHTML='<span>Маркер</span>'
 mark.setAttribute('aria-label','Добавить маркер')
 icon(document.querySelector('#tempoToggle'),Gauge)
 const arrow=createElement(ChevronDown)
 arrow.classList.add('lucide')
 document.querySelector('#tempoToggle').append(arrow)
 const add=document.querySelector('#add')
 add.textContent='Добавить'
 add.setAttribute('aria-label','Добавить слой')
 icon(add,Plus)
 const create=document.querySelector('#new')
 create.textContent='Новый'
 icon(create,FilePlus2)
 icon(mark,Flag)
 icon(document.querySelector('#insert'),DiamondPlus,true)
 icon(document.querySelector('.trackTitle'),AudioLines)
 icon(document.querySelector('.library h2'),LayoutGrid)
 icon(document.querySelector('.stack h2'),Layers)
}
export function layerIcons(row,hidden,kind){
 const glyph={type:Type,image:Image,dust:Sparkles,knot:Orbit}[kind]||AudioWaveform
 icon(row.querySelector('i'),glyph)
 row.querySelector('button').title=hidden?'Показать слой':'Скрыть слой'
 row.querySelectorAll('button').forEach((b,i)=>icon(b,[hidden?EyeOff:Eye,ChevronUp,ChevronDown][i],true))
}
export function inspectorIcons(panel){
 icon(panel.querySelector('h2'),Orbit)
 icon(panel.querySelector('#copy'),Copy,true)
 icon(panel.querySelector('#remove'),Trash2,true)
 const add=panel.querySelector('#addFx')
 add.setAttribute('aria-label','Добавить эффект')
 add.textContent='Добавить'
 icon(add,Plus)
}

export function effectIcons(row,off){
 const [toggle,earlier,remove]=row.querySelectorAll('button')
 toggle.title=off?'Включить эффект':'Выключить эффект'
 toggle.setAttribute('aria-pressed',String(!off))
 icon(toggle,Power,true)
 icon(earlier,ChevronUp,true)
 icon(remove,X,true)
}
