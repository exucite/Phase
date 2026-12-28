// Mobile viewport and focus management only. Studio owns panel selection and
// all project state; this shell never duplicates or reparents live controls.
const breakpoint=matchMedia('(max-width:950px)')
export const mobileLayout=()=>breakpoint.matches
export function subscribeMobileLayout(listener){
 breakpoint.addEventListener('change',listener)
 return ()=>breakpoint.removeEventListener('change',listener)
}

export function installMobileShell(actions){
 const main=document.querySelector('main')
 if(!main||main.dataset.mobileShell==='ready')return
 main.dataset.mobileShell='ready'
 const exit=document.getElementById('mobileFullscreenExit')
 exit?.addEventListener('click',()=>actions.fullscreen())
 document.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&main.classList.contains('mobile-fullscreen')){event.preventDefault();actions.fullscreen();document.querySelector('#mobileExpand button')?.focus({preventScroll:true})}
 })
 const viewport=window.visualViewport
 let keyboardOpen=false,visibleHeight=0,frame=0,stableHeight=0,lastWidth=0,lastEditable=null
 const editable=el=>el?.matches('textarea,[contenteditable=true],input:not([type=button]):not([type=checkbox]):not([type=radio]):not([type=range]):not([type=color]):not([type=file])')
 function update(){
  frame=0
  if(!breakpoint.matches){
   document.documentElement.style.removeProperty('--phase-mobile-height')
   document.documentElement.style.removeProperty('--phase-mobile-offset-top')
   delete main.dataset.mobileKeyboard;keyboardOpen=false;stableHeight=0;lastWidth=0;lastEditable=null;return
  }
  const height=viewport&&Math.abs(viewport.scale-1)<.01?viewport.height:window.innerHeight
  document.documentElement.style.setProperty('--phase-mobile-height',`${Math.round(height)}px`)
  document.documentElement.style.setProperty('--phase-mobile-offset-top',`${Math.round(viewport?.offsetTop||0)}px`)
  const focused=document.activeElement,width=window.innerWidth,isEditable=editable(focused)
  // Some mobile browsers reduce innerHeight itself on virtual keyboard open;
  // retain the most recent unoccluded height for this orientation.
  if(!isEditable||Math.abs(width-lastWidth)>64||!stableHeight)stableHeight=Math.max(height,window.innerHeight)
  else stableHeight=Math.max(stableHeight,height,window.innerHeight)
  lastWidth=width
  const open=isEditable&&stableHeight-height>100
  if(open)main.dataset.mobileKeyboard='true';else delete main.dataset.mobileKeyboard
  if(open&&(!keyboardOpen||focused!==lastEditable||height!==visibleHeight))requestAnimationFrame(()=>{
   if(focused===document.activeElement&&editable(focused))focused.scrollIntoView({block:'nearest',inline:'nearest',behavior:'auto'})
  })
  visibleHeight=height;keyboardOpen=open;lastEditable=isEditable?focused:null
 }
 const queue=()=>{if(!frame)frame=requestAnimationFrame(update)}
 breakpoint.addEventListener('change',queue)
 window.addEventListener('resize',queue)
 viewport?.addEventListener('resize',queue)
 viewport?.addEventListener('scroll',queue)
 document.addEventListener('focusin',queue)
 document.addEventListener('focusout',queue)
 // If Studio switches panels in response to a layer action, avoid keeping
 // keyboard focus in the old now-hidden pane. User clicks on tab buttons
 // already carry their own focus and native dialogs retain focus ownership.
 const observer=new MutationObserver(()=>{
  if(!breakpoint.matches||document.querySelector('dialog[open]'))return
  const focused=document.activeElement
  if(focused?.closest('main')&&focused.getClientRects().length===0){
   const tab=main.querySelector(`#mobileTools [data-mobile-panel="${main.dataset.panel}"]`)
   tab?.focus({preventScroll:true})
  }
 })
 observer.observe(main,{attributes:true,attributeFilter:['data-panel']})
 queue()
}
