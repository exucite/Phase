// One scratch pool per renderer. A parent surface remains live while its
// mask, displacement source or feedback sample is being rendered.
export function surfaces(){
 const pool=[]
 function get(index,w,h){
  const c=pool[index]??=document.createElement('canvas').getContext('2d')
  if(c.canvas.width!==w)c.canvas.width=w
  if(c.canvas.height!==h)c.canvas.height=h
  return c
 }
 function trim(count=0){
  while(pool.length>count){const c=pool.pop();if(c)c.canvas.width=0}
 }
 return {get,trim}
}
