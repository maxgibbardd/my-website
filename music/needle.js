/*
 * needle.js: the record in 3D, for the view from the side.
 *
 * One fragment shader and no library. At u.t = 0 the camera sits straight above
 * and matches the flat drawing in music.js; at 1 it is down beside the needle,
 * looking along the grooves toward the arm's pivot. Units: the record's radius
 * is 1, x is right, z is toward the viewer, y is up.
 *
 *   var view = NeedleView(canvas);          null without WebGL 2
 *   view.face(canvas, isSong);              the record's top, as a picture
 *   view.draw({ t, spin, needle, week, hop });  needle = radius from the flat view;
 *                                           week = the year's groove, null for a song; hop = 1 clear of the vinyl
 */
window.NeedleView = function (canvas) {
  'use strict';
  var gl = canvas.getContext('webgl2', { alpha: true, antialias: false, premultipliedAlpha: true });
  if (!gl) return null;
  var STEP = (0.955 - 0.42) / 51, R_OUT = 0.955, P = { x: 1.12, z: -0.87 }, ARM = 1.5;
  var REACH = Math.hypot(P.x, P.z), HOME = Math.atan2(-P.z, -P.x);
  var FOV = 0.2867, TOP = 1.16 / FOV;       // half-height of the view at distance 1, and the matching height

  var VS = '#version 300 es\nin vec2 a;out vec2 q;void main(){q=a;gl_Position=vec4(a,0.,1.);}';
  var FS = `#version 300 es
precision highp float;
in vec2 q; out vec4 o;
uniform vec3 cam, R, U, F, tip, bg; uniform vec2 ax, off, piv; uniform float asp, t, spin, px, song, run, done; uniform sampler2D face;
const float STEP=${STEP.toFixed(8)}, ROUT=.955, ARM=1.5, WID=.0043, DEEP=.0046, BALL=.0012;

float wig(float n,float a){return .0012*(.62*sin(61.*a+n*1.7)+.3*sin(113.*a+n*4.1)+.08*sin(197.*a+n*2.3));}
float deep(float n,float a){return DEEP*(.86+.14*sin(97.*a+n*3.1));}
vec2 loc(vec2 p){float c=cos(spin),s=sin(spin);return vec2(c*p.x+s*p.y,-s*p.x+c*p.y);}
// Height of the vinyl. A song's grooves have run inward by "run", so the needle is always in one. k fades the grooves out where they are finer than a pixel.
float land(vec2 p,float k){
  float r=length(p); if(r<.41||r>.962) return 0.;
  vec2 l=loc(p); float a=atan(l.y,l.x), x=(ROUT-r)/STEP-run, n=clamp(floor(x+.5),ceil(-run),floor(51.-run));
  float D=deep(n,a), d=abs((x-n)*STEP+wig(n,a)); d=sqrt(d*d+6e-8);
  float h=1.-d/WID, e=.07; h=.5*(h+sqrt(h*h+e*e))-.5*e*exp(-abs(h)*6.);   // a clean V with a softened shoulder
  return -D*k*max(h,0.);
}
float smin(float a,float b,float k){float h=max(k-abs(a-b),0.)/k;return min(a,b)-h*h*k*.25;}
// A cone with round ends, exact, standing on y.
float rcone(vec3 p,float r1,float r2,float h){float b=(r1-r2)/h,a=sqrt(1.-b*b);vec2 w=vec2(length(p.xz),p.y);float k=dot(w,vec2(-b,a));if(k<0.)return length(w)-r1;if(k>a*h)return length(w-vec2(0.,h))-r2;return dot(w,vec2(a,b))-r1;}
float taper(vec3 p,vec3 a,vec3 b,float r1,float r2){vec3 d=b-a;float h=clamp(dot(p-a,d)/dot(d,d),0.,1.);return (length(p-a-d*h)-mix(r1,r2,h))*.97;}
float box(vec3 p,vec3 b,float r){vec3 d=abs(p)-b+r;return length(max(d,0.))+min(max(d.x,max(d.y,d.z)),0.)-r;}
float cap(vec3 p,vec3 a,vec3 b,float r){vec3 d=b-a;return length(p-a-d*clamp(dot(p-a,d)/dot(d,d),0.,1.))-r;}
// The arm. Local axes: x along it toward the pivot, y up, z across; the tip of the needle is the origin.
// It comes in four parts: the needle, the shell above it, the tube and weight, the pivot. Each has a box
// around it, and a ray only does the math for the parts whose box it passes through.
const vec3 NC=vec3(.026,.0142,0.), NB=vec3(.0345,.0165,.0078);  // needle: center, half size
const vec3 HC=vec3(.075,.0405,0.), HB=vec3(.0765,.0225,.0376);  // holder, cartridge and shell
const vec3 TC=vec3(.915,.061,0.), TB=vec3(.790,.037,.043);      // tube and weight
bvec4 use;
vec3 turn(vec3 d){return vec3(dot(d.xz,ax),d.y,dot(d.xz,vec2(-ax.y,ax.x)));}
vec2 span(vec3 a,vec3 iv,vec3 b){vec3 m=-a*iv,k=abs(iv)*b,n=m-k,f=m+k;return vec2(max(max(n.x,n.y),n.z),min(min(f.x,f.y),f.z));}
// Which parts a ray can touch between 0 and far, and where along it.
vec2 reach(vec3 a,vec3 d,float pad,float far){
  vec3 iv=1./(d+vec3(1e-7)), o=a-tip, l=turn(o), id=1./(turn(d)+vec3(1e-7)); vec2 all=vec2(1e3,-1e3);
  vec2 n=span(l-NC,id,NB+pad), h=span(l-HC,id,HB+pad), u=span(l-TC,id,TB+pad), c=span(a-vec3(piv.x,.018,piv.y),iv,vec3(.1,.08,.1)+pad);
  use=bvec4(n.x<n.y&&n.y>0.&&n.x<far,h.x<h.y&&h.y>0.&&h.x<far,u.x<u.y&&u.y>0.&&u.x<far,c.x<c.y&&c.y>0.&&c.x<far);
  if(use.x) all=vec2(min(all.x,n.x),max(all.y,n.y)); if(use.y) all=vec2(min(all.x,h.x),max(all.y,h.y)); if(use.z) all=vec2(min(all.x,u.x),max(all.y,u.y)); if(use.w) all=vec2(min(all.x,c.x),max(all.y,c.y));
  return vec2(max(all.x,0.),min(all.y,far));
}
vec2 arm(vec3 w){
  vec3 p=turn(w-tip);
  vec2 m=vec2(1e3,0.);
  #define ADD(D,I) {float D_=D; if(D_<m.x) m=vec2(D_,I);}
  // Still well clear of a part: the distance to its box will do.
  if(use.x){ float far=length(max(abs(p-NC)-NB,0.)); if(far>.03) m=vec2(far,0.); else {
  float e=clamp(1.-p.x/.05,0.,1.); vec3 s=p; vec2 of=vec2(dot(off,ax),dot(off,vec2(-ax.y,ax.x))); s.x-=of.x*e; s.z-=of.y*e;
  // The diamond: a round tip on a slim cone, then a shank set through the end of the cantilever.
  float tipD=rcone(s-vec3(0.,BALL,0.),BALL,.0021,.0056);
  tipD=min(tipD,max(length(s.xz)-.0021,abs(s.y-.0109)-.0041));
  ADD(tipD,1.)
  // The cantilever: a tapered aluminium tube, flattened where it holds the diamond.
  vec3 f=s; f.y=.0122+(f.y-.0122)*mix(1.7,1.,smoothstep(-.002,.018,f.x));
  float can=taper(f,vec3(-.0022,.0122,0.),vec3(.056,.0262,0.),.0029,.0034)*.58;
  ADD(can,2.)
  // The rubber ring it comes out of.
  vec3 c=p-vec3(.0455,.0236,0.); float q0=dot(c,normalize(vec3(.97,.243,0.)));
  ADD(max(length(c-q0*normalize(vec3(.97,.243,0.)))-.0052,abs(q0)-.004)-.0006,8.)
  } }
  if(use.y){ float far=length(max(abs(p-HC)-HB,0.)); if(far>.03){ ADD(far,0.) } else {
  // Needle holder with a sloped nose, cartridge body, shell.
  float slope=dot(p-vec3(.044,.02,0.),normalize(vec3(-.93,-.37,0.)));
  ADD(max(box(p-vec3(.066,.0275,0.),vec3(.026,.0085,mix(.0095,.0135,clamp((p.x-.04)/.05,0.,1.))),.0022),slope)*.93,3.)
  float body=box(p-vec3(.086,.0455,0.),vec3(.05,.0105,.0205),.0032); body=max(body,dot(p-vec3(.036,.047,0.),normalize(vec3(-.9,-.44,0.))));
  ADD(body*.9,4.)
  float w2=mix(.026,.036,clamp(p.x/.12,0.,1.));
  ADD(box(p-vec3(.075,.0585,0.),vec3(.075,.0036,w2),.003)*.9,p.x<.02?3.:5.)
  } }
  if(use.z){
  ADD(cap(p,vec3(.14,.061,0.),vec3(ARM+.1,.061,0.),.012),5.)
  ADD(box(p-vec3(ARM+.145,.061,0.),vec3(.055,.036,.042),.006),6.)
  }
  if(use.w){
  vec2 h=w.xz-piv; float r=length(h);
  ADD(max(r-.1,abs(w.y+.03)-.03),7.) ADD(max(r-.05,abs(w.y-.04)-.046),5.) ADD(max(r-.02,abs(w.y-.05)-.045),6.)
  }
  return m;
}
// The room: a wide soft light above and behind, a coral strip low on the right.
vec3 room(vec3 r){
  vec3 c=mix(vec3(.02,.012,.013),vec3(.16,.13,.12),smoothstep(-.1,1.,r.y));
  c+=vec3(1.,.94,.88)*1.25*smoothstep(.62,.9,dot(r,normalize(vec3(-.5,.8,-.1))));
  c+=vec3(.9,.88,.9)*.5*smoothstep(.05,.35,r.y)*smoothstep(.9,.6,abs(r.x+.2))*smoothstep(-.1,.5,-r.z);
  c+=vec3(1.,.38,.34)*.8*smoothstep(.72,.95,dot(r,normalize(vec3(.8,.3,-.45))));
  return c;
}
vec3 look(vec3 n,vec3 v,vec3 base,float metal,float shine,float sh){
  vec3 L=normalize(vec3(-.55,.75,.28)), K=normalize(vec3(.75,.32,-.5));
  float w=max(dot(n,L)*.85+.15,0.), fr=pow(1.-max(dot(n,v),0.),5.);
  vec3 c=base*(1.-metal*.75)*(.36+.86*w*sh+.2*max(dot(n,K),0.));
  vec3 f0=mix(vec3(.045),base,metal);
  return c+room(reflect(-v,n))*(f0+(1.-f0)*fr*.8)*shine*mix(.45,1.,sh);
}
void main(){
  vec3 rd=normalize(F+q.x*asp*${FOV}*R+q.y*${FOV}*U), col=bg; float al=t, best=1e4;
  // The arm, marched.
  vec2 lim=reach(cam,rd,.006,6.); bvec4 seen=use; float s=lim.x;
  vec2 m; bool hit=false; float edge=9.,es=0.,cover=1.,last=1e3;
  if(any(seen)) for(int i=0;i<120;i++){ m=arm(cam+rd*s); float u=m.x/(s*px);
    if(m.x<1.2e-5){hit=true;break;}
    if(u<edge){edge=u;es=s;}                      // how close the ray came, in pixels
    if(edge<1.&&u>edge+1.2){break;}
    s+=max(m.x*.94,s*px*.25); if(s>lim.y) break; }
  if(!hit&&edge<1.){hit=true;s=es;cover=1.-smoothstep(0.,1.,edge);}
  if(hit&&cover>=1.) best=s;
  // The record: straight to its top face, then a short walk down into the grooves.
  float g=-cam.y/rd.y; vec3 p; bool rec=false,rim=false;
  if(rd.y<0.&&g<best&&length((cam+rd*g).xz)<1.){
    float foot=g*px, k=1.-smoothstep(.0007,.0020,foot);
    // Down into the grooves: small steps until under the vinyl, then close in on the edge.
    if(k>.01){ float st=.0011/max(.07,-rd.y), a0=g;
      for(int i=0;i<60;i++){ p=cam+rd*g; if(p.y<land(p.xz,k)) break; a0=g; g+=st*.12; }
      float b0=g; for(int i=0;i<6;i++){ float c=(a0+b0)*.5; p=cam+rd*c; if(p.y<land(p.xz,k)) b0=c; else a0=c; } g=b0; }
    p=cam+rd*g; rec=g<best;
    if(rec&&hit&&s>g) hit=false;
    if(rec){
      best=g; float e=max(.00016,foot*.9); vec2 h=vec2(e,0.);
      vec3 n=vec3(0.,1.,0.); if(k>0.) n=normalize(vec3(land(p.xz-h.xy,k)-land(p.xz+h.xy,k),2.*e,land(p.xz-h.yx,k)-land(p.xz+h.yx,k)));
      vec2 l=loc(p.xz); float r=length(p.xz); vec3 b=texture(face,l/2.02+.5).rgb; float lit_=song*smoothstep(done-STEP*.3,done+STEP*.3,r)*step(r,ROUT)*step(done,ROUT-1e-4);
      b=mix(b,vec3(1.,.541,.525),.2*lit_); b*=b;                  // played so far
      float grv=step(.34,r); b=mix(b,mix(b,vec3(.012,.008,.009)+lit_*vec3(.075,.014,.013),song*t),grv);
      // Shadow of the needle and shell, soft with distance.
      vec3 L=normalize(vec3(-.55,.75,.28)); float sh=1.; vec2 sl=reach(p,L,.026,.23); float z=max(.0012,sl.x);
      if(any(use)) for(int i=0;i<22;i++){ float d=arm(p+L*z).x; sh=min(sh,9.*d/z); if(sh<.02||z>min(.2,sl.y)) break; z+=clamp(d,.0012,.03);} sh=mix(1.,.2+.8*clamp(sh,0.,1.),.35+.65*t);
      float ao=mix(1.,smoothstep(-DEEP*1.3,0.,p.y)*.88+.12,k);
      vec3 lit=look(n,-rd,b*mix(.82,1.25,grv)+.005*grv,0.,mix(.1,.5,t)*grv+.1*(1.-grv),sh)*ao;
      vec3 flat_=b*mix(.55,1.,sh); col=mix(flat_,lit+b*.5*ao*grv,t); al=1.;
    }
  }
  if(!rec){ // the edge of the record
    float A=dot(rd.xz,rd.xz),B=dot(cam.xz,rd.xz),C=dot(cam.xz,cam.xz)-1.,D=B*B-A*C;
    if(D>0.){ float h=(-B-sqrt(D))/A; if(h<0.) h=1e5; float y=cam.y+rd.y*h; if(y<0.&&y>-.022&&h<best){ best=h; vec3 e=cam+rd*h; col=look(normalize(vec3(e.x,.0,e.z)),-rd,vec3(.012,.008,.009),0.,.8,1.); al=1.; rec=true; } }
  }
  if(best<1e3) col=mix(col,bg,t*smoothstep(.22,1.1,best)*.95*clamp((1.+F.y)*1.6,0.,1.));
  if(hit){ use=seen;                               // the arm goes on last, over whatever is behind it
    p=cam+rd*s; float e=max(.00006,s*px*.6); vec2 h=vec2(1.,-1.); vec3 n=normalize(h.xyy*arm(p+h.xyy*e).x+h.yyx*arm(p+h.yyx*e).x+h.yxy*arm(p+h.yxy*e).x+h.xxx*arm(p+h.xxx*e).x);
    vec3 b=vec3(.69,.6,.54), v=-rd; float me=0.,shn=.8; int i=int(arm(p).y+.5);
    if(i==2){b=vec3(.74,.71,.69);me=1.;shn=1.25;} else if(i==3){b=vec3(1.,.25,.24);shn=.9;} else if(i==4){b=vec3(.022,.016,.018);shn=1.;} else if(i==6) b=vec3(.27,.21,.19); else if(i==7) b=vec3(.105,.07,.065); else if(i==8){b=vec3(.012);shn=.4;}
    vec3 c=look(n,v,b,me,shn,1.);
    if(i==1){                                      // diamond: clear at the middle, bright at the rim, lit from inside
      float fr=pow(1.-max(dot(n,v),0.),2.5); vec3 in_=room(refract(-v,n,.62)*vec3(1.,-1.,1.));
      c=mix(vec3(.20,.27,.34)+dot(in_,vec3(.33))*vec3(.8,.92,1.)*.8,vec3(.85,.94,1.),fr*.8)+room(reflect(-v,n))*.55; c*=mix(.45,1.,smoothstep(-.003,.004,p.y));
    }
    c=mix(b*1.02,c,max(t,.25)); c=mix(c,bg,t*smoothstep(.22,1.1,s)*.95*clamp((1.+F.y)*1.6,0.,1.));
    col=mix(col,c,cover); al=max(al,cover);
  }
  col=pow(max(col,0.),vec3(1./2.));
  float v=length(q*vec2(.9,1.)); col*=1.-t*.32*smoothstep(.75,1.4,v);
  o=vec4(col*al,al);
}`;
  function sh(type, src) { var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; }
  var pr = gl.createProgram();
  try { gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr); if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr)); } catch (e) { console.warn('needle.js', e.message); return null; }
  gl.useProgram(pr);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.bindAttribLocation(pr, 0, 'a'); gl.vertexAttribPointer(gl.getAttribLocation(pr, 'a'), 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  var at = {}; ['cam', 'R', 'U', 'F', 'tip', 'bg', 'ax', 'off', 'piv', 'asp', 't', 'spin', 'px', 'song', 'run', 'done'].forEach(function (n) { at[n] = gl.getUniformLocation(pr, n); });

  // The same two waves as in the shader, so the needle sits in the groove it's drawn in.
  function wig(n, a) { return 0.0012 * (0.62 * Math.sin(61 * a + n * 1.7) + 0.3 * Math.sin(113 * a + n * 4.1) + 0.08 * Math.sin(197 * a + n * 2.3)); }
  function deep(n, a) { return 0.0046 * (0.86 + 0.14 * Math.sin(97 * a + n * 3.1)); }
  function armAngle(r) { return HOME - Math.acos((REACH * REACH + ARM * ARM - r * r) / (2 * REACH * ARM)); }
  function mix(a, b, k) { return a + (b - a) * k; }
  function ease(k) { k = Math.min(1, Math.max(0, k)); return k * k * k * (k * (k * 6 - 15) + 10); }

  var song = 0;
  return {
    face: function (c, isSong) { song = isSong ? 1 : 0; gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); },
    size: function (w, h) { if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; } },
    draw: function (u) {
      var W = canvas.width, H = canvas.height, k = u.t, near = ease(k * 1.05), year = u.week !== null, GR = year ? u.week : 18, r = mix(u.needle, year ? R_OUT - GR * STEP : u.needle, ease(k * 3)), a = armAngle(r);
      var tx = P.x + ARM * Math.cos(a), tz = P.z + ARM * Math.sin(a), th = Math.atan2(tz, tx) - u.spin;
      var w = wig(Math.round(GR), th) * ease(k * 3), rr = Math.hypot(tx, tz);
      // Down the zoom, then over: distance leads, the tilt follows.
      var dist = Math.exp(mix(Math.log(TOP), Math.log(0.155), near)), el = mix(Math.PI / 2, 0.25, ease((k - 0.12) / 0.88)), yaw = (Math.atan2(Math.cos(a), Math.sin(a)) - 0.42) * ease((k - 0.1) / 0.9);
      var pan = 1 - (dist - 0.155) / (TOP - 0.155), hold = ease(k * 1.9);
      var gx = mix(0.07, tx, Math.max(pan * 0.6, hold)), gy = 0.0125 * near, gz = mix(-0.01, tz, Math.max(pan * 0.6, hold));
      var F = [-Math.cos(el) * Math.sin(yaw), -Math.sin(el), -Math.cos(el) * Math.cos(yaw)], R = [Math.cos(yaw), 0, -Math.sin(yaw)];
      var U = [R[1] * F[2] - R[2] * F[1], R[2] * F[0] - R[0] * F[2], R[0] * F[1] - R[1] * F[0]];
      gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform3f(at.cam, gx - F[0] * dist, gy - F[1] * dist, gz - F[2] * dist); gl.uniform3fv(at.R, R); gl.uniform3fv(at.U, U); gl.uniform3fv(at.F, F);
      // Down in the V: the round tip touches both walls, so it rides just clear of the bottom.
      gl.uniform3f(at.tip, tx, (mix(-deep(Math.round(GR), th) + 0.0006, 0.002, year ? u.hop : 0)) * ease(k * 3), tz); gl.uniform2f(at.ax, -Math.cos(a), -Math.sin(a)); gl.uniform2f(at.off, tx / rr * w, tz / rr * w); gl.uniform2f(at.piv, P.x, P.z);
      gl.uniform3f(at.bg, 0.0105, 0.0042, 0.0058); gl.uniform1f(at.asp, W / H); gl.uniform1f(at.t, ease(k * 1.6)); gl.uniform1f(at.spin, u.spin); gl.uniform1f(at.px, 2 * FOV / H); gl.uniform1f(at.song, song); gl.uniform1f(at.run, year ? 0 : (R_OUT - r) / STEP - GR); gl.uniform1f(at.done, u.needle);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
  };
};
