// Adapt the native Studio forms in place. The editor owns their event handlers
// and rebuilds some lists; this module never replaces a control or its state.
const textInput=new Set(['text','search','number','password','email','tel','url'])
const rootSelectors='input,select,textarea,button,dialog,#errors,#toolCategories,#toolResults,#layers,.layer'
function hasName(el){
 return el.hasAttribute('aria-label')||el.hasAttribute('aria-labelledby')||
  (el.labels&&el.labels.length)||el.closest('label')
}
function field(el){
 if(el.matches('input')){
  if(textInput.has(el.type)){
   if(!el.hasAttribute('autocomplete'))el.autocomplete='off'
   if(!el.hasAttribute('enterkeyhint'))el.enterKeyHint=el.type==='search'?'search':'done'
   if(!el.hasAttribute('inputmode')){
    const decimal=el.step==='any'||/[.,]/.test(el.step||'')||Number(el.step)>0&&Number(el.step)<1
    el.inputMode=el.type==='number'?(decimal?'decimal':'numeric'):el.type==='search'?'search':'text'
   }
   if(el.type==='search'&&!el.hasAttribute('spellcheck'))el.spellcheck=false
  }
  if(!hasName(el)&&el.placeholder)el.setAttribute('aria-label',el.placeholder)
 }
 if(el.matches('textarea')){
  if(!el.hasAttribute('autocomplete'))el.autocomplete='off'
  if(!el.hasAttribute('spellcheck')&&el.id==='code')el.spellcheck=false
 }
 if(el.matches('button')){
  if(!hasName(el)&&!el.textContent.trim()&&el.title)el.setAttribute('aria-label',el.title)
 }
 if(el.matches('dialog')){
  const heading=el.querySelector('#body h2')
  if(heading){
   heading.id='phaseDialogHeading'
   el.setAttribute('aria-labelledby',heading.id)
  }
 }
 if(el.id==='errors')el.setAttribute('role','status')
 if(el.id==='toolCategories'){
  el.setAttribute('role','group')
  el.setAttribute('aria-label','Категории инструментов')
 }
 if(el.id==='toolResults'){
  if(!el.previousElementSibling?.classList.contains('tool-count')){
   const counter=document.createElement('span')
   counter.className='tool-count'
   counter.setAttribute('role','status')
   el.before(counter)
   reportMatches(el)
  }
  el.setAttribute('role','region')
  el.setAttribute('aria-label','Результаты поиска инструментов')
 }
 if(el.id==='layers'){
  el.setAttribute('role','region')
  el.setAttribute('aria-label',el.querySelector('.layer')?'Слои проекта':'Слоёв пока нет. Добавьте слой.')
 }
 if(el.classList.contains('layer')){
  const name=el.querySelector('span')?.textContent?.trim()
  if(name){
   el.setAttribute('role','group')
   el.setAttribute('aria-label','Слой: '+name)
   if(el.classList.contains('selected'))el.setAttribute('aria-current','true')
   else el.removeAttribute('aria-current')
  }
 }
}
function reportMatches(results){
 const counter=results.previousElementSibling
 if(!counter?.classList.contains('tool-count'))return
 counter.textContent=results.childElementCount
  ? 'Найдено: '+results.childElementCount
  : 'Измените запрос или категорию'
 results.scrollTop=0
}
function adapt(node){
 if(!(node instanceof Element))return
 if(node.matches(rootSelectors))field(node)
 node.querySelectorAll(rootSelectors).forEach(field)
 const dialog=node.closest('dialog')
 if(dialog)field(dialog)
 const layers=node.closest('#layers')
 if(layers)field(layers)
}
function updateSearchEmpty(search){
 const body=search.closest('#body')
 // The basic choose() modal filters direct-child buttons; the catalogue
 // and graph use their own result containers and status text.
 if(!body||search.id==='toolSearch'||body.querySelector('#toolResults'))return
 const items=Array.from(body.children).filter(el=>el.matches('button'))
 if(!items.length)return
 let empty=body.querySelector('.mobile-empty')
 if(items.some(el=>!el.hidden)){empty?.remove();return}
 if(!empty){
  empty=document.createElement('p');empty.className='mobile-empty'
  empty.setAttribute('role','status');empty.textContent='Ничего не найдено. Попробуйте другое название.'
  body.append(empty)
 }
}
export function mountMobileControls(){
 // Guard against accidental duplicate mounts during development reloads.
 if(document.documentElement.dataset.mobileControls==='ready')return
 document.documentElement.dataset.mobileControls='ready'
 adapt(document.body)
 const observer=new MutationObserver(records=>{
  // One render may replace all 60 buttons. Update the live count once.
  const changed=records.find(record=>record.target.id==='toolResults')
  if(changed)reportMatches(changed.target)
  for(const record of records){
   if(record.target.nodeType===1&&record.target.matches('dialog,#layers,#errors'))field(record.target)
   for(const node of record.addedNodes)adapt(node)
   if(record.target.nodeType===1&&record.target.id==='body'){
    const parent=record.target.closest('dialog')
    if(parent)field(parent)
   }
  }
 })
 observer.observe(document.body,{childList:true,subtree:true})
 document.addEventListener('input',event=>{
  if(event.target.matches('#body input[type=search]'))queueMicrotask(()=>updateSearchEmpty(event.target))
 })
 document.addEventListener('keydown',event=>{
  const target=event.target
  if(event.key===' '&&target.matches('.layer[tabindex]')){
   event.preventDefault();target.click()
  }
  if(event.key==='Enter'&&!event.isComposing&&target.matches('#body input[type=search]:not(#toolSearch)')){
   // Match graph search behavior: select the first visible result.
   const button=Array.from(target.closest('#body').children).find(el=>el.matches('button:not([hidden]):not(:disabled)'))
   if(button){event.preventDefault();button.click()}
  }
 })
 window.addEventListener('pagehide',event=>{if(!event.persisted)observer.disconnect()},{once:true})
}
