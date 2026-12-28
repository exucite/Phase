const KEY='phase:theme'
const valid=value=>value==='light'||value==='dark'
// FAZA's existing dark studio remains the default. Keep the chosen mode
// across reloads; errors from blocked storage must never block the editor.
export function getTheme(){
 try{const saved=localStorage.getItem(KEY);if(valid(saved))return saved}catch{}
 return 'dark'
}
export function setTheme(theme){
 if(!valid(theme))return getTheme()
 const root=document.documentElement
 root.classList.toggle('dark',theme==='dark')
 root.classList.toggle('light',theme==='light')
 root.dataset.theme=theme
 // Keep browser chrome aligned with Studio even when storage is blocked.
 let chrome=document.head.querySelector('meta[name="theme-color"]')
 if(!chrome){
  chrome=document.createElement('meta')
  chrome.name='theme-color'
  document.head.append(chrome)
 }
 chrome.content=getComputedStyle(root).getPropertyValue('--phase-surface').trim()
 try{localStorage.setItem(KEY,theme)}catch{}
 window.dispatchEvent(new CustomEvent('phase-theme-change',{detail:theme}))
 return theme
}
export function initTheme(){return setTheme(getTheme())}
export function toggleTheme(){return setTheme(document.documentElement.dataset.theme==='light'?'dark':'light')}
