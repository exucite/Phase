import {isThreeKind,defaultThree} from './three-model.js'
const shaderCode=`precision highp float;
uniform vec2 size;
uniform float time, energy;
uniform vec3 tint;
void main(){
 vec2 p=(gl_FragCoord.xy-size*.5)/min(size.x,size.y);
 float r=length(p);
 float a=atan(p.y,p.x);
 float k=sin(40.*r-4.*time+4.*sin(6.*a+time));
 float v=smoothstep(.75,1.,k)*exp(-6.*abs(r-.3-energy*.1));
 gl_FragColor=vec4(tint,v);
}`
export function layer(kind,color='#ff6422',extra={}){
 return {kind,color,power:62,speed:44,response:60,x:50,y:50,scale:100,angle:0,opacity:100,blend:'source-over',band:1,target:'power',fx:[],text:'ФАЗА',...kind==='shader'?{code:shaderCode}:{},...isThreeKind(kind)?defaultThree(kind):{},...extra}
}
const specs=[
 ['Перигей','knot','#ff5e19','Свечение','dust'],
 ['Амплитуда','wave','#ff2849','Эхо','rings'],
 ['Полярис','dust','#72d9ff','Свечение','grid'],
 ['Глубина','rings','#bd8bff','Калейдоскоп','dust'],
 ['Дюны','grid','#ffbc66','Свечение','dust'],
 ['Лагуна','fluid','#30eac0','Эхо','wave'],
 ['Сигнал','bars','#deff4c','Растр','dust'],
 ['Призма','knot','#65aaff','Зеркало','rings'],
 ['Мираж','vortex','#ff4abc','Калейдоскоп','dust'],
 ['Радиус','rings','#ff8137','Волна','bars'],
 ['Разряд','wave','#b29aff','Сдвиг','grid'],
 ['Пульсар','bars','#f3faeb','Эхо','wave']
]
export const templates=specs.map(([name,kind,color,fx,back])=>({
 name,width:1080,height:1350,layers:[
 layer(back,color,{opacity:back==='dust'?55:18,scale:130}),
 layer(kind,color,{fx:[{name:fx,value:34}]}),
 layer('type','#fff7eb',{text:name,y:86,scale:87,band:0}),
 layer('type','#fff7eb',{text:'Л И Н И Я',y:10,scale:21,band:0})
 ]}))
for(const [name,kind,color,back,...chain] of [
 ['Liquid Mercury','flow','#accbe7','fluid','Displacement Map','Bloom'],
 ['Broken Television','bars','#b6edda','grid','VHS','CRT'],
 ['Particle Universe','dust','#82baff','rings','Feedback','Bloom'],
 ['Organic Matter','metaballs','#c2fc61','voronoi','Bloom'],
 ['Neon Frequency','wave','#ff3687','bars','RGB Shift','Bloom'],
 ['Digital Distortion','voronoi','#ff7731','flow','Displacement Map','Film Grain']
])templates.push({name,width:1080,height:1350,layers:[
 layer(back,color,{opacity:22}),layer(kind,color,{fx:chain.map(name=>({name,value:55}))}),
 layer('type','#fff7eb',{text:name,y:86,scale:78,band:0})
]})

// Keep the original orbit renderer for previously saved layouts.
templates[0].layers[1].filaments=true
