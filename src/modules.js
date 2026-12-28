import {libraryFields} from './library-generators.js'
import {opticsSnippets} from './library-fx-optics.js'
import {analogSnippets} from './library-fx-analog.js'
// Fragment programs share one context and a single reusable sampler.
const field=`precision highp float;
uniform vec2 size;
uniform vec3 tint;
uniform float time,energy;
void main(){
 vec2 uv=gl_FragCoord.xy/size;
 vec2 p=uv-.5;
 float t=time;
 float v=0.;
`
const end='gl_FragColor=vec4(tint,v);}'
export const fields={
 metaballs:['Metaballs',field+`
 for(int i=1;i<=9;i++){
  float f=float(i);
  vec2 q=p-.31*vec2(sin(t*.61+f*7.),cos(t*.8+f*3.1));
  v+=(.003+.004*energy)/(.0001+dot(q,q));
 }
 v=smoothstep(.86,1.,v)*(.4+.6*cos(3./max(v,.1)-2.));`+end],
 voronoi:['Voronoi',field+`
 vec2 q=uv*7.; float a=3.;float b=3.;
 for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){
  vec2 offset=vec2(float(i),float(j));
  vec2 cell=floor(q)+offset;
  float r=dot(cell,vec2(34.1,71.3));
  float d=length(offset+.5+.42*sin(t+vec2(r,r*2.7))-fract(q));
  b=min(b,max(d,a));a=min(a,d);
 }
 v=exp(-(b-a)*22./(.6+energy));`+end],
 flow:['Flow Field',field+`
 for(int i=1;i<=5;i++){
  float f=float(i);
  p+=.045*(.5+energy)*vec2(sin(9.*p.y*f+t),cos(8.*p.x*f-t));
 }
 v=pow(.5+.5*cos(p.x*190.+t),8.)*(.55+.45*sin(p.y*44.+t));`+end]
}
Object.assign(fields,libraryFields)
const snippets={
 ...opticsSnippets,
 ...analogSnippets,
 'Displacement Map':'vec2 d=useMap?2.*texture2D(displacement,u).rg-1.:vec2(sin(18.*u.y+t),cos(13.*u.x-t));c=sampleAt(u+d*.055*v);',
 'RGB Shift':'vec2 d=vec2(v*.035,0.);vec4 a=sampleAt(u-d),b=sampleAt(u+d);c=vec4(a.r,c.g,b.b,max(c.a,max(a.a,b.a)));',
 'Film Grain':'c.rgb+=(noise-.5)*v*.65*c.a;',
 VHS:'float line=floor(u.y*90.);u.x+=v*(.008*sin(40.*u.y+t)+.06*pow(.5+.5*sin(line*37.+floor(t*9.)),14.));c=sampleAt(u);c.r=sampleAt(u+vec2(.01*v,0.)).r;c.rgb+=(noise-.5)*.24*v*c.a;',
 CRT:'vec2 q=u-.5;u+=q*dot(q,q)*.42*v;c=sampleAt(u);c.rgb*=1.-v*(.28+.28*sin(u.y*size.y*2.1)+dot(q,q));',
 Bloom:'vec4 glow=vec4(0.);for(int i=0;i<16;i++){float a=float(i)*2.39996;vec4 b=sampleAt(u+vec2(cos(a),sin(a))*.008*sqrt(float(i))*v);glow+=b*smoothstep(.28,.65,max(b.r,max(b.g,b.b)));}c+=glow*v*.16;'
}
export const shaders=Object.fromEntries(Object.entries(snippets).map(([name,body])=>[name,`
precision highp float;
uniform sampler2D image,displacement;
uniform bool useMap;
uniform vec2 size;
uniform float time,energy;
vec4 sampleAt(vec2 q){
 if(any(lessThan(q,vec2(0.)))||any(greaterThan(q,vec2(1.))))return vec4(0.);
 return texture2D(image,q);
}
void main(){
 vec2 u=gl_FragCoord.xy/size;
 float v=energy,t=time;
 float noise=fract(sin(dot(floor(u*size),vec2(41.3,17.1))+floor(t*60.))*4375.5);
 vec4 c=sampleAt(u);
 ${body}
 gl_FragColor=vec4(c.rgb/max(.001,c.a),c.a);
}`]))
