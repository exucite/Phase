// Roadmap 1.3 procedural generators. All fields are pure functions of time,
// power/audio energy and normalized pixel position (no hidden frame history).
const header=`precision highp float;
uniform vec2 size;
uniform vec3 tint;
uniform float time,energy;
`
const noise=`
vec2 gradient(vec2 cell){
 float a=6.2831853*fract(sin(dot(cell,vec2(127.1,311.7)))*43758.5453);
 return vec2(cos(a),sin(a));
}
float perlin(vec2 pos){
 vec2 cell=floor(pos),f=fract(pos);
 vec2 u=f*f*f*(f*(f*6.-15.)+10.);
 float a=dot(gradient(cell),f);
 float b=dot(gradient(cell+vec2(1.,0.)),f-vec2(1.,0.));
 float c=dot(gradient(cell+vec2(0.,1.)),f-vec2(0.,1.));
 float d=dot(gradient(cell+vec2(1.,1.)),f-vec2(1.,1.));
 return mix(mix(a,b,u.x),mix(c,d,u.x),u.y);
}
float fbm(vec2 p){
 float value=0.,amp=.5;
 for(int i=0;i<5;i++){
  value+=amp*perlin(p);
  p=mat2(1.6,1.2,-1.2,1.6)*p;
  amp*=.5;
 }
 return value;
}
`
const shader=(body,helpers='')=>header+helpers+`
void main(){
 vec2 uv=gl_FragCoord.xy/size;
 vec2 p=uv-.5;
 float t=time,e=clamp(energy,0.,2.);
 float px=1./min(size.x,size.y);
 float v=0.;
 ${body}
 gl_FragColor=vec4(tint,clamp(v,0.,1.));
}`

// Explicit 3x5 pixel glyphs, encoded as integers exactly representable in float.
// Select a character by cell brightness, then unpack its pixel independently.
const glyphs=[
 ['   ','   ','   ','   ','   '], // space
 ['   ','   ','   ','   ',' # '], // .
 ['   ','   ',' # ','   ',' # '], // :
 ['   ',' # ','###',' # ','   '], // +
 ['# #','# #',' # ','# #','# #'], // X
 ['# #','###',' # ','###','# #'], // *
 ['# #','###','# #','###','# #'], // #
 ['###','# #','###','#  ','###']  // @
]
function glyphBits(rows){
 return rows.join('').split('').reduce((bits,pixel,i)=>pixel==='#'?bits+2**i:bits,0).toFixed(1)
}
const glyphCode=`
float glyph(float n,vec2 pixel){
 float bits=0.;
 ${glyphs.map((rows,i)=>`if(n>=${i.toFixed(1)})bits=${glyphBits(rows)};`).join('\n ')}
 float shift=pixel.y*3.+pixel.x;
 return mod(floor(bits/exp2(shift)),2.);
}
`
export const libraryFields={
 perlin:['Perlin Noise',shader(`
 vec2 q=uv*(3.5+e*5.)+vec2(t*.28,-t*.19);
 float n=fbm(q+1.6*vec2(fbm(q+17.),fbm(q-9.)));
 v=smoothstep(-.31,.27,n);
 v*=.65+.35*smoothstep(-.25,.25,perlin(q*.8));
 `,noise)],
 fractal:['Fractal',shader(`
 // Animated Julia set: the escape radius and iteration bands distinguish
 // closed filaments, interior silhouettes and the evolving exterior.
 float angle=t*.17;
 vec2 z=3.0*p/(1.+.42*e);
 z=mat2(cos(angle*.25),sin(angle*.25),-sin(angle*.25),cos(angle*.25))*z;
 vec2 c=vec2(-.745,.113)+(.10+.035*e)*vec2(cos(angle),sin(angle));
 float steps=0.;
 for(int i=0;i<50;i++){
  if(dot(z,z)>16.)break;
  z=vec2(z.x*z.x-z.y*z.y,2.*z.x*z.y)+c;
  steps+=1.;
 }
 if(steps>=49.9){v=.14+.25*e;}
 else{
  float smoothSteps=steps+1.-log2(max(.01,log2(max(2.,length(z)))));
  float bands=.5+.5*cos(smoothSteps*.78-t*.45);
  v=exp(-steps*.018)*(.16+.84*pow(bands,2.4));
 }
 `)],
 mandala:['Mandala',shader(`
 float a=atan(p.y,p.x),r=length(p);
 float petals=8.+2.*floor(e*2.);
 float rotation=t*.24;
 float blossom=.23+.073*cos(petals*(a+rotation))+.032*cos(2.*petals*(a-rotation));
 float ring=1.-smoothstep(.007,.007+px*1.6,abs(r-blossom));
 float innerRadius=.105+.043*cos(petals*(a-rotation*1.4));
 float inner=1.-smoothstep(.005,.005+px*1.6,abs(r-innerRadius));
 float outer=1.-smoothstep(.004,.004+px*1.6,abs(r-.385-.023*cos(petals*(a+rotation*.7))));
 float spoke=pow(abs(cos(petals*.5*(a+rotation))),24.);
 v=max(max(ring,inner),outer*.6);
 v=max(v,spoke*smoothstep(.04,.10,r)*(1.-smoothstep(.30,.39,r))*.62);
 `)],
 terrain:['Terrain',shader(`
 // Perspective height projection: curved cross sections advance toward
 // the foreground while longitudinal lines reveal the moving relief.
 float depth=max(.025,uv.y-.18);
 float z=1./depth;
 vec2 q=vec2(p.x*z,z+t*.35);
 float relief=fbm(q*.8)*(1.+e*1.7);
 float crossLine=abs(fract(q.y+relief+.5)-.5);
 float longLine=abs(fract(q.x+.34*relief+.5)-.5);
 float aa=clamp(px*z*z*1.4,.015,.32);
 float crossGrid=1.-smoothstep(.015,.015+aa,crossLine);
 float longGrid=1.-smoothstep(.018,.018+aa,longLine);
 float fade=smoothstep(.19,.42,uv.y);
 v=max(crossGrid,longGrid*.52)*fade*(.55+.45*smoothstep(-.35,.35,relief));
 `,noise)],
 tunnel:['Tunnel',shader(`
 // True reciprocal-depth projection of a scrolling tunnel texture.
 vec2 q=p+vec2(sin(t*.45),cos(t*.32))*.045;
 float radius=max(length(q),.028);
 float a=atan(q.y,q.x)/6.2831853;
 float z=.42/radius-t*(.45+.2*e);
 float stripe=abs(fract(z*2.7+.5)-.5);
 float seam=abs(fract(a*12.+.37*sin(z*.9+t)+.5)-.5);
 float aa=clamp(px*.9/(radius*radius),.016,.26);
 float rails=1.-smoothstep(.042,.042+aa,stripe);
 float walls=1.-smoothstep(.023,.023+aa,seam);
 float panels=.20*(.5+.5*cos(a*75.398+z*2.2));
 v=(panels+max(rails,walls*.64))*(1.-smoothstep(8.,13.,z))*smoothstep(.035,.13,radius);
 `)],
 ascii:['ASCII',shader(`
 // Maintain square glyph pixels with a 5x7 pixel cell (one-pixel border).
 float cells=max(12.,floor(26.+12.*e));
 vec2 cellSize=vec2(cells,cells*5./7.);
 vec2 cell=floor(uv*cellSize);
 vec2 pixel=floor(fract(uv*cellSize)*vec2(5.,7.));
 vec2 q=cell/cellSize;
 float n=.5+fbm(q*5.+vec2(t*.24,t*-.17))*.9;
 n+=.24*sin(q.y*13.+t+2.*sin(q.x*8.));
 float level=floor(clamp(n,0.,.9999)*8.);
 vec2 g=vec2(pixel.x-1.,5.-pixel.y);
 if(g.x>=0.&&g.x<3.&&g.y>=0.&&g.y<5.)
  v=glyph(level,g)*(.50+.50*n);
 `,noise+glyphCode)],
 waveform:['Waveform',shader(`
 // Synthetic harmonic waveform, modulated by the real engine energy.
 // This visual is not a trace of decoded PCM (roadmap 1.4).
 float x=uv.x;
 float envelope=.30+.70*pow(abs(sin(x*9.+t*.84)),2.);
 float signal=(.03+.16*e)*envelope*(.59*sin(6.2831853*(11.*x-t*.6))+
    .26*sin(6.2831853*(19.*x+t*.27))+
    .15*sin(6.2831853*(32.*x-t*.93)));
 float d=abs(p.y-signal);
 float trace=1.-smoothstep(.0018,.0018+px*1.9,d);
 float halo=.23*exp(-d/(.012+.006*e));
 v=max(trace+halo,(1.-smoothstep(px,px*2.,abs(p.y)))*.13);
 `)],
 spectrum:['Spectrum',shader(`
 // Discrete log-frequency-inspired columns with deterministic, time-varying
 // harmonic peaks. Individual FFT band values will be supplied by audio 1.4.
 float count=40.;
 float i=floor(uv.x*count);
 float f=i/(count-1.);
 float harmonic=pow(.5+.5*cos(i*.64+t*.85),3.);
 float detail=.25+.75*fract(sin(i*71.73)*43758.5453);
 float height=clamp(.035+(1.-.66*f)*(.12+.37*e)*(.38+.62*harmonic)*detail,.025,.94);
 float top=.09+height*.88;
 float withinBar=step(.16,fract(uv.x*count))*step(fract(uv.x*count),.84);
 float bar=withinBar*step(.09,uv.y)*(1.-smoothstep(top,top+px*1.5,uv.y));
 float led=.67+.33*step(.18,fract((uv.y-.09)*46.));
 float peak=withinBar*(1.-smoothstep(px,px*2.7,abs(uv.y-min(.97,top+.035))));
 v=max(bar*led*(.48+.40*uv.y),peak*.95);
 `)],
 oscilloscope:['Oscilloscope',shader(`
 // Analytic XY Lissajous (sin(a), sin(2a)); a rotating, vibrating
 // electron-beam trace. Its geometry is distinct from the waveform.
 float angle=.42*t;
 vec2 rotated=mat2(cos(angle),sin(angle),-sin(angle),cos(angle))*p;
 float amplitude=.28+.058*e;
 vec2 q=rotated/amplitude;
 float x=clamp(q.x,-1.,1.);
 float y=2.*x*sqrt(max(0.,1.-x*x));
 float distanceY=min(abs(q.y-y),abs(q.y+y));
 float overshoot=max(0.,abs(q.x)-1.);
 // Approximate normal-distance correction for nearly vertical segments.
 float slope=abs(2.-4.*x*x)/sqrt(max(.025,1.-x*x));
 float d=amplitude*length(vec2(distanceY/sqrt(1.+slope*slope),overshoot));
 float trace=1.-smoothstep(.0018,.0018+px*1.8,d);
 float persistence=.34*exp(-d/(.012+.004*e));
 vec2 grid=abs(fract(uv*vec2(12.,8.)+.5)-.5);
 float graticule=max(1.-smoothstep(.012,.012+px*12.,grid.x),1.-smoothstep(.012,.012+px*8.,grid.y));
 float axis=1.-smoothstep(px,px*2.5,min(abs(p.y),abs(p.x)));
 v=max(trace+persistence,max(graticule*.105,axis*.22));
 `)]
}
