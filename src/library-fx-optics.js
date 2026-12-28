// WebGL 1 fragment bodies. All sampler colors and intermediate results use
// premultiplied RGBA; modules.js converts back to straight alpha at output.
export const opticsSnippets={
 Warp:`
  vec2 p=u-.5;
  vec2 d=vec2(sin(6.283*p.y+t*.6)+.4*sin(17.*p.x-t),cos(6.283*p.x-t*.7)+.4*sin(14.*p.y+t));
  c=sampleAt(u+d*.078*v);
 `,
 Twist:`
  vec2 p=u-.5;
  float a=3.5*v*pow(max(0.,1.-length(p)*1.45),2.);
  float cs=cos(a),sn=sin(a);
  c=sampleAt(.5+mat2(cs,sn,-sn,cs)*p);
 `,
 Ripple:`
  vec2 p=u-.5;
  float r=length(p);
  float wave=sin(72.*r-t*5.)*exp(-r*1.6);
  c=sampleAt(u+p/max(r,.0001)*wave*.035*v*smoothstep(0.,.04,r));
 `,
 'Liquid Distortion':`
  vec2 p=u*6.;
  for(int i=1;i<=3;i++){
   float f=float(i);
   p+=.32*v*vec2(sin(p.y*1.7*f+t*.7/f),cos(p.x*1.5*f-t*.9/f));
  }
  c=sampleAt(p/6.);
 `,
 Fisheye:`
  vec2 p=u-.5;
  float r2=dot(p,p);
  c=sampleAt(.5+p*(1.+3.*v*r2));
 `,
 Stretch:`
  vec2 p=u-.5;
  float scale=1.+v*(1.6*exp(-p.y*p.y*9.)+.4);
  c=sampleAt(vec2(.5+p.x/scale,u.y));
 `,
 'Wave Distortion':`
  vec2 q=u;
  q.y+=.075*v*sin(18.*u.x-t*3.)*sin(3.14159*u.x);
  c=sampleAt(q);
 `,
 'Polar Coordinates':`
  vec2 p=u-.5;
  float r=length(p)*1.41421356;
  float a=(r>.00001?atan(p.y,p.x):0.)/6.2831853+.5;
  vec4 polar=sampleAt(vec2(a,r));
  c=mix(c,polar,v);
 `,
 Kaleidoscope:`
  vec2 p=u-.5;
  float theta=length(p)>.00001?atan(p.y,p.x):0.;
  float wedge=1.04719755;
  float folded=abs(mod(theta+wedge*.5,wedge)-wedge*.5);
  vec2 q=vec2(cos(folded),sin(folded))*length(p);
  c=mix(c,sampleAt(.5+q),v);
 `,
 Glow:`
  vec4 halo=vec4(0.);
  vec2 px=vec2(1./size.x,1./size.y);
  for(int i=0;i<20;i++){
   float a=2.39996323*float(i);
   float r=2.+40.*sqrt(float(i)/19.);
   halo+=sampleAt(u+vec2(cos(a),sin(a))*r*px);
  }
  halo/=20.;
  // Composite a diffuse silhouette behind the original (no bright threshold).
  c+=halo*(1.-c.a)*v*.95;
  c.rgb+=halo.rgb*v*.22*c.a;
 `,
 'Light Rays':`
  vec2 light=vec2(.5,.7);
  vec3 rays=vec3(0.);
  float cover=0.;
  for(int i=1;i<=18;i++){
   float f=float(i)/18.;
   vec4 b=sampleAt(mix(u,light,f*.85));
   float lum=dot(b.rgb,vec3(.2126,.7152,.0722))/max(b.a,.001);
   float w=smoothstep(.35,.8,lum)*(1.-f*.5);
   rays+=b.rgb*w;
   cover+=b.a*w;
  }
  c.rgb+=rays*v*.085;
  c.a=max(c.a,min(1.,cover*v*.085));
 `,
 'Lens Flare':`
  vec2 lamp=vec2(.5,.72);
  vec3 light=vec3(0.);
  for(int i=0;i<8;i++){
   float a=float(i)*.7853982;
   light+=sampleAt(lamp+.075*vec2(cos(a),sin(a))).rgb;
  }
  light+=sampleAt(lamp).rgb*2.;
  light/=10.;
  float strength=smoothstep(.13,.62,dot(light,vec3(.2126,.7152,.0722)));
  vec2 aspect=vec2(size.x/size.y,1.);
  vec2 q=(u-lamp)*aspect;
  float core=exp(-dot(q,q)*95.);
  float streak=exp(-abs(q.y)*130.)*exp(-abs(q.x)*8.);
  vec3 flare=vec3(1.,.79,.52)*(core+.55*streak);
  for(int i=1;i<=4;i++){
   float f=float(i);
   vec2 center=lamp+(vec2(.5)-lamp)*f*.73;
   vec2 g=(u-center)*aspect;
   float ringDist=(length(g)-.027*f)*125.;
   float ring=exp(-ringDist*ringDist);
   flare+=ring*mix(vec3(.25,.68,1.),vec3(1.,.45,.2),f/4.)*.18;
  }
  vec3 halo=flare*strength*v;
  c.rgb+=halo;
  c.a=max(c.a,clamp(max(halo.r,max(halo.g,halo.b)),0.,1.));
 `,
 'Chromatic Aberration':`
  vec2 radial=u-.5;
  vec2 d=radial*dot(radial,radial)*.25*v;
  vec4 a=sampleAt(u+d),b=sampleAt(u-d);
  c=vec4(a.r,c.g,b.b,max(c.a,max(a.a,b.a)));
 `,
 Refraction:`
  vec2 p=u-.5;
  float r=length(p);
  // Curvature of a circular glass lens; no change outside its boundary.
  float lens=1.-smoothstep(.24,.45,r);
  vec2 q=u-p*.55*lens*v;
  vec4 a=sampleAt(q);
  float rimDist=(r-.32)*40.;
  float rim=exp(-rimDist*rimDist)*.14*v;
  a.rgb=mix(a.rgb,a.a*vec3(.68,.9,1.),rim);
  c=a;
 `,
 Halation:`
  vec3 bleed=vec3(0.);
  float cover=0.;
  for(int i=0;i<16;i++){
   float a=float(i)*2.39996323;
   float r=.006+.036*sqrt(float(i)/15.);
   vec4 b=sampleAt(u+vec2(cos(a),sin(a))*r);
   float lum=dot(b.rgb,vec3(.2126,.7152,.0722))/max(.001,b.a);
   float h=smoothstep(.45,.86,lum)*b.a;
   bleed+=vec3(1.,.27,.065)*h;
   cover+=h;
  }
  float own=smoothstep(.45,.86,dot(c.rgb,vec3(.2126,.7152,.0722))/max(.001,c.a))*c.a;
  float edge=max(0.,cover/16.-own*.7);
  vec3 halo=bleed/16.*edge*v*.95;
  c.rgb+=halo;
  c.a=max(c.a,clamp(edge*v,0.,1.));
 `,
 'Light Leaks':`
  float sweep=.5+.5*sin(t*.4);
  vec2 p=u-vec2(-.06,.25+sweep*.45);
  float wash=exp(-dot(p,p)*3.8)*(.65+.35*sin(u.y*13.+t*.55));
  float edge=pow(1.-u.x,5.)*(.65+.35*cos(u.y*9.-t*.7));
  float leak=clamp((wash*.55+edge*.6)*v,0.,1.);
  vec3 tint=mix(vec3(1.,.16,.025),vec3(1.,.79,.23),smoothstep(.15,.85,u.y));
  c=vec4(c.rgb*(1.-leak)+tint*leak,c.a+(1.-c.a)*leak);
 `
}
