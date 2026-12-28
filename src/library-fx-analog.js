// WebGL 1 fragment bodies for the 1.3 library. The common wrapper supplies
// premultiplied samples (c/sampleAt), pixel dimensions, time, and energy (v).
// Every effect preserves the original sample at zero strength.
export const analogSnippets={
 'Scanlines':`
  float phase=gl_FragCoord.y*2.0943951;
  float stripe=.5+.5*cos(phase);
  c.rgb*=1.-v*.65*pow(stripe,2.);`,
 'Bad TV':`
  float row=floor(u.y*45.);
  float rf=fract(sin(row*19.31+floor(t*8.)*3.1)*9182.19);
  float tear=step(.84,rf)*(rf-.82)*3.;
  vec2 q=vec2(fract(u.x+v*(.03*sin(u.y*22.+t*9.)+tear)),fract(u.y+v*.035*sin(t*2.)));
  vec4 shifted=sampleAt(q);
  shifted.rgb=clamp(shifted.rgb+(rf-.5)*.11*shifted.a,0.,shifted.a);
  c=mix(c,shifted,v);`,
 'Tape Distortion':`
  float tracking=exp(-pow((u.y-fract(t*.27+.15))*18.,2.));
  float sway=.013*sin(u.y*35.+t*.9)+.013*sin(u.y*94.-t*1.7);
  vec2 q=u+vec2((sway+.21*tracking*sin(u.y*85.+t*4.))*v,0.);
  vec4 shifted=sampleAt(q);
  vec4 smear=sampleAt(q-vec2(.045*v,0.));
  c=mix(shifted,smear,.35*v*tracking);`,
 'Analog Noise':`
  float line=floor(gl_FragCoord.y/3.);
  float lineNoise=fract(sin(line*13.19+floor(t*30.)*5.13)*4812.7);
  float speck=fract(sin(dot(floor(gl_FragCoord.xy/2.),vec2(12.81,91.7))+floor(t*24.))*4412.3);
  float burst=step(.97,lineNoise)*.42;
  vec3 grain=vec3((speck-.5)*.48+(lineNoise-.5)*.18+burst);
  c.rgb=clamp(c.rgb+grain*v*c.a,0.,c.a);`,
 'Film Burn':`
  vec2 center=vec2(.12+.08*sin(t*.71),.35+.25*sin(t*.47+1.));
  float d=length((u-center)*vec2(1.,.8));
  float bloom=exp(-d*d*6.5);
  float hotspot=exp(-d*d*24.);
  vec3 color=mix(vec3(1.,.24,.025),vec3(1.,.94,.37),hotspot);
  vec3 base=c.rgb/max(c.a,.001);
  vec3 exposed=1.-(1.-base)*(1.-color*bloom*.8);
  c.rgb=mix(base,exposed,v)*c.a;`,
 'Halftone':`
  float cell=max(3.,min(size.x,size.y)*.019);
  vec2 pixel=u*size;
  vec2 center=(floor(pixel/cell)+.5)*cell;
  vec4 tone=sampleAt(clamp(center/size,0.,1.));
  vec3 color=tone.rgb/max(tone.a,.001);
  float lum=dot(color,vec3(.2126,.7152,.0722));
  float radius=sqrt(max(0.,1.-lum))*.62;
  float d=length(fract(pixel/cell)-.5);
  float ink=1.-smoothstep(radius-.075,radius+.075,d);
  vec3 screen=mix(vec3(.94,.91,.85),color*.28,ink);
  c.rgb=mix(c.rgb/max(c.a,.001),screen,v)*c.a;`,
 'Dithering':`
  vec2 ij=floor(gl_FragCoord.xy);
  vec2 lo=mod(ij,2.);vec2 hi=mod(floor(ij/2.),2.);
  float b0=mod(lo.x+lo.y,2.)*2.+lo.y;
  float b1=mod(hi.x+hi.y,2.)*2.+hi.y;
  float threshold=(4.*b0+b1+.5)/16.;
  vec3 rgb=c.rgb/max(c.a,.001);
  vec3 dither=floor(clamp(rgb,0.,1.)*5.+threshold)/5.;
  c.rgb=mix(rgb,dither,v)*c.a;`,
 'Color Curves':`
  vec3 rgb=clamp(c.rgb/max(c.a,.001),0.,1.);
  vec3 curve=rgb*rgb*(3.-2.*rgb);
  c.rgb=mix(rgb,curve,v)*c.a;`,
 'Gradient Map':`
  vec3 rgb=c.rgb/max(c.a,.001);
  float lum=clamp(dot(rgb,vec3(.2126,.7152,.0722)),0.,1.);
  vec3 low=vec3(.035,.02,.20),mid=vec3(.67,.14,.53),high=vec3(1.,.86,.42);
  vec3 mapped=mix(low,mid,smoothstep(0.,.5,lum));
  mapped=mix(mapped,high,smoothstep(.5,1.,lum));
  c.rgb=mix(rgb,mapped,v)*c.a;`,
 'Duotone':`
  vec3 rgb=c.rgb/max(c.a,.001);
  float lum=clamp(dot(rgb,vec3(.2126,.7152,.0722)),0.,1.);
  vec3 mapped=mix(vec3(.02,.07,.17),vec3(.6,1.,.94),lum);
  c.rgb=mix(rgb,mapped,v)*c.a;`,
 'Hue Shift':`
  vec3 rgb=c.rgb/max(c.a,.001);
  float angle=v*3.14159265;
  float co=cos(angle),si=sin(angle);
  float y=dot(rgb,vec3(.299,.587,.114));
  float i=dot(rgb,vec3(.596,-.274,-.322));
  float q=dot(rgb,vec3(.211,-.523,.312));
  float ni=i*co-q*si,nq=i*si+q*co;
  vec3 shifted=vec3(y+.956*ni+.621*nq,y-.272*ni-.647*nq,y-1.106*ni+1.703*nq);
  c.rgb=mix(rgb,clamp(shifted,0.,1.),min(1.,v*10.))*c.a;`,
 'Posterize':`
  vec3 rgb=clamp(c.rgb/max(c.a,.001),0.,1.);
  float count=mix(48.,3.,v);
  vec3 reduced=floor(rgb*count+.5)/count;
  c.rgb=mix(rgb,reduced,v)*c.a;`,
 'Exposure':`
  vec3 rgb=c.rgb/max(c.a,.001);
  c.rgb=clamp(rgb*exp2(v*2.),0.,1.)*c.a;`,
 'Color Balance':`
  vec3 rgb=c.rgb/max(c.a,.001);
  float lum=clamp(dot(rgb,vec3(.2126,.7152,.0722)),0.,1.);
  vec3 shadows=vec3(-.12,.025,.18)*(1.-lum);
  vec3 highs=vec3(.18,.04,-.12)*lum;
  c.rgb=clamp(rgb+(shadows+highs)*v,0.,1.)*c.a;`,
 'Invert':`
  c.rgb=mix(c.rgb,vec3(c.a)-c.rgb,v);`,
 'Radial Blur':`
  vec2 q=(u-.5)*vec2(size.x/size.y,1.);
  vec4 sum=vec4(0.);
  for(int j=0;j<13;j++){
   float a=(float(j)/12.-.5)*v*.65;
   vec2 r=vec2(cos(a)*q.x-sin(a)*q.y,sin(a)*q.x+cos(a)*q.y);
   sum+=sampleAt(r/vec2(size.x/size.y,1.)+.5);
  }
  c=mix(c,sum/13.,v);`,
 'Zoom Blur':`
  vec2 direction=u-.5;
  vec4 sum=vec4(0.);
  for(int j=0;j<12;j++){
   float k=float(j)/11.;
   sum+=sampleAt(.5+direction*(1.-k*.43*v));
  }
  c=mix(c,sum/12.,v);`,
 'Mirror':`
  vec2 q=vec2(.5-abs(u.x-.5),u.y);
  c=mix(c,sampleAt(q),v);`,
 'Strobe':`
  float phase=fract(t*5.2+.65);
  float flash=step(phase,.42);
  c.rgb*=1.-v*.92*(1.-flash);`
}
