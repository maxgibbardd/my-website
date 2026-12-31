/*
 * deck.js: the turntable in 3D (WebGL 2, no library).
 *
 * Real geometry with one light and its shadows. needle.js takes over for the last
 * stretch down to the needle and shares these units: the record's radius is 1, its
 * top is y = 0, x is right, y is up, z is toward you.
 *
 *   var deck = DeckView(canvas);    null without WebGL 2 (use FlatDeck)
 *   deck.face(canvas, isSong);      the record's top, as a picture
 *   deck.project([x, y, z]);        a point on the deck, in CSS pixels on the canvas
 *   deck.pick(x, y);                CSS pixels to { r } on the record, or { button: true }
 *   deck.camera                     the last camera, for needle.js
 *   deck.draw({ ... });
 *     t               0 at the angle, 1 beside the needle
 *     el              added tilt, for the arrival
 *     needle, lift    the arm's place (as a radius) and height
 *     record, spin    whether a record is on, and its turn
 *     look            { hue, steel, floor, floorLight }: live color, metal and shelf, as linear RGB
 *     unseen          only move the camera, draw nothing
 *     year, played, power, hot, light
 */
window.DeckView = function (canvas) {
  'use strict';
  var gl = canvas.getContext('webgl2', {
    alpha: true,
    antialias: true,
    premultipliedAlpha: true,
    powerPreference: 'low-power'
  });
  if (!gl) return null;
  var P = [1.12, -0.87],
    ARM = 1.5,
    REACH = Math.hypot(P[0], P[1]),
    HOME = Math.atan2(-P[1], -P[0]),
    FOV = 0.2867;
  // The plinth: middle, half sizes. The record sits left of its center, as on a real deck.
  var TOPY = -0.115,
    PL = { x: 0.13, y: -0.275, z: 0, w: 1.45, h: 0.16, d: 1.29 },
    FLOOR = -0.505,
    BUTTON = [-1.1, 1.06];
  var WOOD = 1,
    METAL = 2,
    RUBBER = 3,
    RIM = 4,
    FACE = 5,
    LIVE = 6,
    BLACK = 7,
    SHELF = 8,
    LAMP = 9,
    EDGE = 10;

  /* Shapes: each vertex is a place, a direction and a material ------------- */
  function put(out, p, n, m) {
    out.push(p[0], p[1], p[2], n[0], n[1], n[2], m);
  }
  function tri(out, a, b, c, na, nb, nc, m) {
    put(out, a, na, m);
    put(out, b, nb, m);
    put(out, c, nc, m);
  }
  // A block with rounded edges. w2 narrows it toward its +x end.
  function block(out, c, h, r, m, w2) {
    var N = 4,
      u = [],
      v = [],
      F = [
        [0, 1, 2],
        [1, 2, 0],
        [2, 0, 1]
      ];
    function line(b) {
      var a = [];
      for (var i = 0; i <= N; i++) a.push(-b + (r * i) / N);
      for (i = 0; i <= N; i++) a.push(b - r + (r * i) / N);
      return a;
    }
    F.forEach(function (f) {
      [1, -1].forEach(function (s) {
        u = line(h[f[0]]);
        v = line(h[f[1]]);
        function at(i, j) {
          var p = [];
          p[f[0]] = u[i];
          p[f[1]] = v[j];
          p[f[2]] = s * h[f[2]];
          var q = p.map(function (x, k) {
              return Math.max(-(h[k] - r), Math.min(h[k] - r, x));
            }),
            n = p.map(function (x, k) {
              return x - q[k];
            }),
            l = Math.hypot(n[0], n[1], n[2]) || 1;
          n = n.map(function (x) {
            return x / l;
          });
          var o = q.map(function (x, k) {
            return x + n[k] * r;
          });
          if (w2) o[2] *= 1 + ((w2 - 1) * (o[0] + h[0])) / (2 * h[0]);
          return [[o[0] + c[0], o[1] + c[1], o[2] + c[2]], n];
        }
        for (var i = 0; i < u.length - 1; i++)
          for (var j = 0; j < v.length - 1; j++) {
            var a = at(i, j),
              b = at(i + 1, j),
              d = at(i + 1, j + 1),
              e = at(i, j + 1);
            tri(out, a[0], b[0], d[0], a[1], b[1], d[1], m);
            tri(out, a[0], d[0], e[0], a[1], d[1], e[1], m);
          }
      });
    });
  }
  // A turned part: an outline of [radius, height] spun round. along = 'x' lays it on its side.
  function turned(out, c, line, seg, m, along) {
    for (var i = 0; i < line.length - 1; i++) {
      var a = line[i],
        b = line[i + 1],
        nr = b[1] - a[1],
        ny = a[0] - b[0],
        l = Math.hypot(nr, ny) || 1,
        mat = b[2] || m;
      nr /= l;
      ny /= l;
      for (var j = 0; j < seg; j++) {
        var t = (j / seg) * Math.PI * 2,
          s = ((j + 1) / seg) * Math.PI * 2;
        var P4 = [
          [a, t],
          [a, s],
          [b, s],
          [b, t]
        ].map(function (q) {
          var C = Math.cos(q[1]),
            S = Math.sin(q[1]),
            p = [q[0][0] * C, q[0][1], q[0][0] * S],
            n = [nr * C, ny, nr * S];
          if (along) {
            p = [p[1], p[0], p[2]];
            n = [n[1], n[0], n[2]];
          }
          return [[p[0] + c[0], p[1] + c[1], p[2] + c[2]], n];
        });
        tri(out, P4[0][0], P4[1][0], P4[2][0], P4[0][1], P4[1][1], P4[2][1], mat);
        tri(out, P4[0][0], P4[2][0], P4[3][0], P4[0][1], P4[2][1], P4[3][1], mat);
      }
    }
  }
  function armAngle(r) {
    return HOME - Math.acos((REACH * REACH + ARM * ARM - r * r) / (2 * REACH * ARM));
  }

  var parts = {};
  (function () {
    var s = (parts.still = []),
      a,
      i;
    block(s, [PL.x, PL.y, PL.z], [PL.w, PL.h, PL.d], 0.035, WOOD);
    [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1]
    ].forEach(function (q) {
      turned(
        s,
        [PL.x + q[0] * (PL.w - 0.24), 0, q[1] * (PL.d - 0.24)],
        [
          [0.15, -0.43],
          [0.15, FLOOR + 0.02],
          [0.135, FLOOR]
        ],
        40,
        BLACK
      );
    });
    // Where the arm turns: a wide foot, a post, a cap.
    turned(
      s,
      [P[0], 0, P[1]],
      [
        [0.17, TOPY],
        [0.17, -0.085],
        [0.16, -0.075],
        [0.1, -0.075],
        [0.1, -0.008],
        [0.092, 0],
        [0.05, 0]
      ]
        .slice()
        .reverse()
        .reverse(),
      56,
      METAL
    );
    // The rest the arm lies in between records.
    a = armAngle(1.13);
    var rx = P[0] + Math.cos(a) * 0.86,
      rz = P[1] + Math.sin(a) * 0.86;
    turned(
      s,
      [rx, 0, rz],
      [
        [0.034, TOPY],
        [0.03, TOPY + 0.012],
        [0.014, TOPY + 0.016],
        [0.014, 0.03],
        [0, 0.03]
      ],
      24,
      METAL
    );
    [-1, 1].forEach(function (k) {
      block(s, [rx + k * 0.021, 0.05, rz], [0.005, 0.022, 0.012], 0.0045, BLACK);
    });
    block(s, [rx, 0.031, rz], [0.026, 0.006, 0.012], 0.005, BLACK);
    // Start and stop, in the front corner.
    turned(
      s,
      [BUTTON[0], 0, BUTTON[1]],
      [
        [0.125, TOPY],
        [0.125, TOPY + 0.008],
        [0.118, TOPY + 0.014],
        [0.1, TOPY + 0.014],
        [0.1, TOPY + 0.004]
      ],
      48,
      METAL
    );
    turned(
      (parts.button = []),
      [BUTTON[0], 0, BUTTON[1]],
      [
        [0.096, TOPY],
        [0.096, TOPY + 0.024],
        [0.088, TOPY + 0.032],
        [0.052, TOPY + 0.032],
        [0.052, TOPY + 0.032],
        [0.036, TOPY + 0.032, LAMP],
        [0, TOPY + 0.032, METAL]
      ],
      48,
      METAL
    );
    // The platter, its dotted rim and mat, and the spindle.
    turned(
      (parts.platter = []),
      [0, 0, 0],
      [
        [0.98, TOPY + 0.004],
        [1.035, TOPY + 0.012],
        [1.035, -0.03, RIM],
        [1.025, -0.02],
        [0.985, -0.02],
        [0.985, -0.019, RUBBER],
        [0, -0.019, RUBBER]
      ],
      128,
      METAL
    );
    turned(
      parts.platter,
      [0, 0, 0],
      [
        [0.019, -0.02],
        [0.019, 0.034],
        [0.012, 0.046],
        [0, 0.05]
      ],
      24,
      METAL
    );
    turned(
      (parts.record = []),
      [0, 0, 0],
      [
        [0.985, -0.018],
        [1, -0.0125],
        [1, -0.005],
        [0.99, 0],
        [0.955, 0, FACE],
        [0, 0, FACE]
      ],
      160,
      EDGE
    );
    // The arm, lying along x from its pivot: x = ARM is the needle.
    var m = (parts.arm = []);
    turned(
      m,
      [0, 0.061, 0],
      [
        [0.012, 0.0],
        [0.012, ARM - 0.14]
      ],
      20,
      METAL,
      'x'
    );
    turned(
      m,
      [0, 0.061, 0],
      [
        [0, -0.235],
        [0.04, -0.235],
        [0.046, -0.228],
        [0.046, -0.13],
        [0.04, -0.122],
        [0.016, -0.122],
        [0.016, 0]
      ],
      40,
      BLACK,
      'x'
    );
    turned(
      m,
      [0, 0.061, 0],
      [
        [0.0465, -0.165],
        [0.0475, -0.163],
        [0.0475, -0.147],
        [0.0465, -0.145]
      ],
      40,
      METAL,
      'x'
    );
    turned(
      m,
      [0, 0, 0],
      [
        [0.05, 0.01],
        [0.05, 0.082],
        [0.044, 0.088],
        [0.02, 0.088],
        [0.02, 0.095],
        [0, 0.095]
      ],
      40,
      METAL
    );
    turned(
      m,
      [0, 0.061, 0],
      [
        [0.012, ARM - 0.17],
        [0.019, ARM - 0.168],
        [0.019, ARM - 0.143],
        [0.012, ARM - 0.141]
      ],
      24,
      BLACK,
      'x'
    );
    block(m, [ARM - 0.075, 0.0585, 0], [0.075, 0.0036, 0.036], 0.003, METAL, 0.72);
    block(m, [ARM - 0.0095, 0.0586, 0], [0.0098, 0.0039, 0.0268], 0.003, LIVE);
    block(m, [ARM - 0.02, 0.061, 0.042], [0.0065, 0.0022, 0.024], 0.002, METAL); // the lift for a finger
    block(m, [ARM - 0.086, 0.0455, 0], [0.05, 0.0105, 0.0205], 0.003, BLACK);
    block(m, [ARM - 0.066, 0.0275, 0], [0.026, 0.0085, 0.0118], 0.002, LIVE);
    var thin = [];
    block(thin, [ARM - 0.027, 0.0122, 0], [0.029, 0.0026, 0.0026], 0.002, METAL);
    for (i = 0; i < thin.length; i += 7) thin[i + 1] += (ARM - thin[i]) * 0.25;
    thin.forEach(function (x) {
      m.push(x);
    });
    turned(
      m,
      [ARM, 0, 0],
      [
        [0.0004, 0],
        [0.0021, 0.006],
        [0.0021, 0.015],
        [0, 0.015]
      ],
      10,
      METAL
    );
    // What it all stands on.
    var f = 9;
    tri((parts.floor = []), [-f, FLOOR, -f], [f, FLOOR, -f], [f, FLOOR, f], [0, 1, 0], [0, 1, 0], [0, 1, 0], SHELF);
    tri(parts.floor, [-f, FLOOR, -f], [f, FLOOR, f], [-f, FLOOR, f], [0, 1, 0], [0, 1, 0], [0, 1, 0], SHELF);
  })();

  /* Shaders ---------------------------------------------------------------- */
  var MOVE = `uniform int kind; uniform float spin, arm, tip, press; uniform vec2 piv;
void place(inout vec3 p,inout vec3 n){
  if(kind==1){float c=cos(spin),s=sin(spin);p.xz=mat2(c,s,-s,c)*p.xz;n.xz=mat2(c,s,-s,c)*n.xz;}
  else if(kind==2){float c=cos(tip),s=sin(tip);mat2 l=mat2(c,s,-s,c);if(p.x>.051||p.x<-.051){p.xy=l*(p.xy-vec2(0.,.061))+vec2(0.,.061);n.xy=l*n.xy;}
    float C=cos(arm),S=sin(arm);p.xz=vec2(C*p.x-S*p.z,S*p.x+C*p.z)+piv;n.xz=vec2(C*n.x-S*n.z,S*n.x+C*n.z);}
  else if(kind==3){p.y-=press*.014;}
}`;
  var VS = `#version 300 es
precision highp float; layout(location=0) in vec3 p; layout(location=1) in vec3 n; layout(location=2) in float m;
${MOVE}
uniform vec3 cam,R,U,F; uniform float asp; uniform mat4 sun; out vec3 w,N,l; flat out int M; out vec4 q;
void main(){ w=p;N=n;l=p; place(w,N); M=int(m+.5); q=sun*vec4(w+N*.012,1.); vec3 d=w-cam; float z=dot(d,F);
  gl_Position=vec4(dot(d,R)/(asp*${FOV}),dot(d,U)/${FOV},(z*20.03-.6*2.)/19.97,z); }`;
  var SVS = `#version 300 es
precision highp float; layout(location=0) in vec3 p; layout(location=1) in vec3 n; layout(location=2) in float m;
${MOVE}
uniform mat4 sun; void main(){ vec3 a=p,b=n; place(a,b); gl_Position=sun*vec4(a,1.); }`;
  var SFS = '#version 300 es\nprecision mediump float; void main(){}';
  var FS = `#version 300 es
precision highp float; precision highp sampler2DShadow;
in vec3 w,N,l; flat in int M; in vec4 q; out vec4 o;
uniform vec3 cam, wood, floorc, hue, steel; uniform float spin, needle, song, year, played, power, hot, dim; uniform sampler2D face; uniform sampler2DShadow shade;
const vec3 L=normalize(vec3(-.55,.75,.28)), K=normalize(vec3(.75,.32,-.5));
float h2(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
// Walnut: long, slightly wandering bands, with fine pores that fade where a pixel can't hold them.
vec3 grain(vec2 p,vec3 c){
  float a=ns(p*vec2(.55,2.1))+.5*ns(p*vec2(1.3,5.3)+7.); float y=p.y*3.2+a*1.9, b=.5+.5*sin(y*6.283);
  float far=clamp(fwidth(p.y)*42.,0.,1.), f=mix(ns(p*vec2(5.,120.))*.6+ns(p*vec2(11.,260.))*.4,.5,far);
  float line=smoothstep(.75,1.,.5+.5*sin(y*6.283*3.+a*4.))*(1.-clamp(fwidth(y)*7.,0.,1.));
  return c*(.78+.26*smoothstep(.1,.95,b)*(.6+.4*a)+.42*(f-.5)+.14*(a-.7)-.16*line);
}
float lit(){ vec3 s=q.xyz/q.w*.5+.5; if(any(greaterThan(abs(s-.5),vec3(.5)))) return 1.; float a=0.; for(int i=-1;i<2;i++) for(int j=-1;j<2;j++) a+=texture(shade,vec3(s.xy+vec2(i,j)*1.4/1536.,s.z-.0016)); return a/9.; }
vec3 room(vec3 r,float b){       // the same soft light and blue strip as beside the needle, blurred by b
  vec3 c=mix(vec3(.02,.012,.013),vec3(.16,.13,.12),smoothstep(-.1-b,1.,r.y));
  c+=vec3(1.,.94,.88)*1.25*mix(1.,.45,b)*smoothstep(.62-b*.8,.9+b*.3,dot(r,normalize(vec3(-.5,.8,-.1))));
  c+=vec3(.9,.88,.9)*.5*(1.-b)*smoothstep(.05,.35,r.y)*smoothstep(.9,.6,abs(r.x+.2))*smoothstep(-.1,.5,-r.z);
  c+=min(hue+.12,vec3(1.))*.8*mix(1.,.4,b)*smoothstep(.72-b*.6,.95+b*.2,dot(r,normalize(vec3(.8,.3,-.45))));
  return c;
}
void main(){
  vec3 n=normalize(N), v=normalize(cam-w); if(dot(n,v)<0.&&M!=${SHELF}) n=-n;
  float sh=lit(), d=max(dot(n,L),0.), up=.5+.5*n.y, fr=pow(1.-max(dot(n,v),0.),5.);
  vec3 base=vec3(.3), glow=vec3(0.); float metal=0., rough=.5, shine=1., al=1.; vec3 extra=vec3(0.); float r=length(w.xz);
  if(M==${WOOD}){
    vec3 a=abs(N); base=a.y>.7?grain(l.xz,wood):a.z>.7?grain(vec2(l.x,l.y+3.7),wood*.92):grain(vec2(l.z*.6,l.y*1.6+9.),wood*.8); rough=.42; shine=.55;
    if(a.y>.7){ base*=mix(.42,1.,smoothstep(1.03,1.17,r)); vec2 b=w.xz-vec2(${P[0]},${P[1]}); base*=mix(.55,1.,smoothstep(.16,.24,length(b))); }
  } else if(M==${SHELF}){
    base=mix(floorc,grain(w.xz*vec2(.8,1.1)+vec2(2.,5.5),floorc),.4); rough=.5; shine=.3;
    vec2 e=abs(w.xz-vec2(${PL.x},${PL.z}))-vec2(${PL.w - 0.05},${PL.d - 0.05}); float k=length(max(e,0.))+min(max(e.x,e.y),0.); base*=mix(.16,1.,smoothstep(-.12,.42,k));
    al=smoothstep(-3.6,-1.1,w.z)*smoothstep(4.6,2.2,abs(w.x-.13));
  } else if(M==${METAL}){ base=steel; metal=1.; rough=.3; }
  else if(M==${RIM}){       // dots cut in the platter's edge, so you can see it turn
    base=vec3(.6,.53,.48); metal=1.; rough=.3; float a=atan(l.z,l.x)*180./6.2832, y=(l.y+.0665)/.0365; float px=clamp(fwidth(a)*1.6,0.,1.);
    vec2 c=vec2(fract(a)-.5,(fract(y*1.+.5)-.5)*1.0); float dot_=1.-smoothstep(.26,.36,length(c*vec2(1.,.95))); base*=mix(1.-.86*dot_,.72,px); }
  else if(M==${RUBBER}){ base=vec3(.028,.021,.021)*(1.+.5*sin(r*190.)*(1.-clamp(fwidth(r)*70.,0.,1.))); rough=.9; shine=.15; }
  else if(M==${LIVE}){ base=hue; rough=.3; shine=.8; }
  else if(M==${BLACK}){ base=vec3(.026,.019,.02); rough=.35; }
  else if(M==${LAMP}){ base=hue*.1; glow=hue*power*1.3; rough=.3; shine=.4; }
  else if(M==${EDGE}){ base=vec3(.012,.008,.009); rough=.25; }
  else if(M==${FACE}){
    vec3 b=texture(face,l.xz/2.02+.5).rgb; float grv=step(.335,r);
    float on=song*smoothstep(needle-.004,needle+.004,r)*(1.-smoothstep(.954-fwidth(r),.956+fwidth(r),r))*smoothstep(0.,.0105,.955-needle)*played; b=mix(b,(hue*.6+.4),.2*on); b*=b;
    float here=year*(1.-smoothstep(.0045,.0075,abs(r-needle)))*step(.41,r); b=mix(b,b*1.7+hue*.09,here);
    base=b; rough=.24; shine=mix(.35,.8,grv); glow=b*mix(.12,.55,year)*grv;
    // Light on grooves: a bright bow tie that stays put while the record turns under it.
    vec3 T=normalize(vec3(-w.z,0.,w.x)); vec3 h=normalize(L+v), h2_=normalize(normalize(vec3(.35,.8,-.75))+v); float t1=dot(T,h), t2=dot(T,h2_);
    float ring=.8+.2*sin(r*430.)*(1.-clamp(fwidth(r)*160.,0.,1.));
    extra=grv*ring*(vec3(1.,.9,.83)*.17*pow(max(1.-t1*t1,0.),90.)*mix(.4,1.,sh)+(hue*.4+.6)*.10*pow(max(1.-t2*t2,0.),160.))*mix(1.,.45,year);
  }
  vec3 amb=mix(vec3(.13,.095,.09),vec3(.36,.31,.29),up);
  vec3 c=base*(1.-metal*.68)*(amb+1.12*d*sh+.16*max(dot(n,K),0.));
  vec3 f0=mix(vec3(.04),base,metal);
  float sp=pow(max(dot(n,normalize(L+v)),0.),mix(220.,18.,rough))*mix(2.2,.35,rough)*sh;
  c+=(room(reflect(-v,n),rough)*mix(.5,.86,sh)+sp)*(f0+(1.-f0)*fr*(1.-rough)*.8)*shine;
  c+=glow+extra;
  if(M==${RIM}||M==${EDGE}) c+=hue*hot*.8;
  c*=dim; c=c/(1.+max(max(c.r,max(c.g,c.b))-.8,0.)*.6);
  o=vec4(sqrt(max(c,0.))*al,al);
}`;

  var S = 1536,
    prog,
    dark,
    at,
    dat,
    vao = {},
    count = {},
    tex,
    sunTex,
    sunFb,
    song = 0,
    pic = null,
    dead = false;
  function sh(type, src) {
    var s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }
  function link(v, f) {
    var p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, v));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, f));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
    return p;
  }
  function where(p) {
    var m = {},
      n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0;
    for (var i = 0; i < n; i++) {
      var u = gl.getActiveUniform(p, i).name;
      m[u] = gl.getUniformLocation(p, u);
    }
    return m;
  }
  function init() {
    prog = link(VS, FS);
    dark = link(SVS, SFS);
    at = where(prog);
    dat = where(dark);
    for (var k in parts) {
      vao[k] = gl.createVertexArray();
      gl.bindVertexArray(vao[k]);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(parts[k]), gl.STATIC_DRAW);
      count[k] = parts[k].length / 7;
      [
        [0, 3, 0],
        [1, 3, 12],
        [2, 1, 24]
      ].forEach(function (a) {
        gl.enableVertexAttribArray(a[0]);
        gl.vertexAttribPointer(a[0], a[1], gl.FLOAT, false, 28, a[2]);
      });
    }
    tex = gl.createTexture();
    sunTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, sunTex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, S, S);
    [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE],
      [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]
    ].forEach(function (q) {
      gl.texParameteri(gl.TEXTURE_2D, q[0], q[1]);
    });
    sunFb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, sunFb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, sunTex, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (pic) me.face(pic, song);
  }

  /* The light's own view of the deck, for shadows -------------------------- */
  var SUN = (function () {
    var L = [-0.55, 0.75, 0.28],
      n = Math.hypot(L[0], L[1], L[2]);
    L = L.map(function (x) {
      return x / n;
    });
    var X = [L[2], 0, -L[0]],
      k = Math.hypot(X[0], X[2]);
    X = [X[0] / k, 0, X[2] / k];
    var Y = [L[1] * X[2] - L[2] * X[1], L[2] * X[0] - L[0] * X[2], L[0] * X[1] - L[1] * X[0]],
      c = [0.17, -0.25, 0],
      q = 1 / 2.35,
      z = 1 / 3;
    function dot(a) {
      return a[0] * c[0] + a[1] * c[1] + a[2] * c[2];
    }
    return new Float32Array([
      X[0] * q,
      Y[0] * q,
      -L[0] * z,
      0,
      X[1] * q,
      Y[1] * q,
      -L[1] * z,
      0,
      X[2] * q,
      Y[2] * q,
      -L[2] * z,
      0,
      -dot(X) * q,
      -dot(Y) * q,
      dot(L) * z,
      1
    ]);
  })();

  /* The camera ------------------------------------------------------------- */
  function mix(a, b, k) {
    return a + (b - a) * k;
  }
  function ease(k) {
    k = Math.min(1, Math.max(0, k));
    return k * k * k * (k * (k * 6 - 15) + 10);
  }
  var EL = 0.8; // the angle you look down at it from: about 46 degrees
  function aim(u, asp) {
    // Far enough back for the whole plinth to fit, then in and down to the needle.
    var far = Math.max(1.58 / (FOV * asp) + 0.98, 1.22 / FOV + 0.1),
      k = u.t,
      near = ease(k * 1.05),
      a = armAngle(u.needle),
      tx = P[0] + ARM * Math.cos(a),
      tz = P[1] + ARM * Math.sin(a);
    var dist = Math.exp(mix(Math.log(far), Math.log(0.155), near)),
      el = mix(EL + (u.el || 0), 0.25, ease((k - 0.12) / 0.88)),
      yaw = (Math.atan2(Math.cos(a), Math.sin(a)) - 0.42) * ease((k - 0.1) / 0.9);
    var hold = Math.max((1 - (dist - 0.155) / (far - 0.155)) * 0.6, ease(k * 1.9));
    var g = [mix(PL.x, tx, hold), mix(-0.2, 0.0125, hold), mix(0.03, tz, hold)];
    var F = [-Math.cos(el) * Math.sin(yaw), -Math.sin(el), -Math.cos(el) * Math.cos(yaw)],
      R = [Math.cos(yaw), 0, -Math.sin(yaw)],
      U = [R[1] * F[2] - R[2] * F[1], R[2] * F[0] - R[0] * F[2], R[0] * F[1] - R[1] * F[0]];
    return { cam: [g[0] - F[0] * dist, g[1] - F[1] * dist, g[2] - F[2] * dist], R: R, U: U, F: F, asp: asp };
  }

  function parts_(uni, u, a, lift) {
    function go(k, kind) {
      gl.uniform1i(uni.kind, kind);
      gl.bindVertexArray(vao[k]);
      gl.drawArrays(gl.TRIANGLES, 0, count[k]);
    }
    gl.uniform1f(uni.spin, u.spin);
    gl.uniform1f(uni.arm, a);
    gl.uniform1f(uni.tip, lift);
    gl.uniform1f(uni.press, u.power);
    gl.uniform2f(uni.piv, P[0], P[1]);
    go('still', 0);
    go('platter', 1);
    if (u.record) go('record', 1);
    go('arm', 2);
    go('button', 3);
    return go;
  }
  var LIGHTS = {
    dark: [[0.205, 0.098, 0.052], [0.034, 0.0165, 0.0155], 1],
    light: [[0.36, 0.2, 0.115], [0.5, 0.335, 0.25], 1.06]
  };
  var me = {
    camera: null,
    face: function (c, isSong) {
      pic = c;
      song = isSong ? 1 : 0;
      if (dead) return;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      var x = gl.getExtension('EXT_texture_filter_anisotropic');
      if (x)
        gl.texParameterf(
          gl.TEXTURE_2D,
          x.TEXTURE_MAX_ANISOTROPY_EXT,
          Math.min(8, gl.getParameter(x.MAX_TEXTURE_MAX_ANISOTROPY_EXT))
        );
    },
    draw: function (u) {
      var W = canvas.width,
        H = canvas.height,
        a = armAngle(u.needle),
        lift = u.lift * 0.075,
        C = (me.camera = aim(u, W / H));
      if (dead || !W || u.unseen) return;
      gl.enable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      gl.useProgram(dark);
      gl.bindFramebuffer(gl.FRAMEBUFFER, sunFb);
      gl.viewport(0, 0, S, S);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.uniformMatrix4fv(dat.sun, false, SUN);
      parts_(dat, u, a, lift);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, W, H);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.useProgram(prog);
      gl.uniformMatrix4fv(at.sun, false, SUN);
      gl.uniform3fv(at.cam, C.cam);
      gl.uniform3fv(at.R, C.R);
      gl.uniform3fv(at.U, C.U);
      gl.uniform3fv(at.F, C.F);
      gl.uniform1f(at.asp, C.asp);
      var T = LIGHTS[u.light ? 'light' : 'dark'];
      gl.uniform3fv(at.wood, T[0]);
      gl.uniform3fv(at.floorc, u.light ? u.look.floorLight : u.look.floor);
      gl.uniform3fv(at.hue, u.look.hue);
      gl.uniform3fv(at.steel, u.look.steel);
      gl.uniform1f(at.dim, T[2]);
      gl.uniform1f(at.needle, u.needle);
      gl.uniform1f(at.song, song);
      gl.uniform1f(at.year, u.year ? 1 : 0);
      gl.uniform1f(at.played, u.played ? 1 : 0);
      gl.uniform1f(at.power, u.power);
      gl.uniform1f(at.hot, u.hot ? 1 : 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, sunTex);
      gl.uniform1i(at.shade, 1);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(at.face, 0);
      var go = parts_(at, u, a, lift);
      go('floor', 0);
      gl.bindVertexArray(null);
    },
    project: function (p) {
      var C = me.camera,
        d = [p[0] - C.cam[0], p[1] - C.cam[1], p[2] - C.cam[2]],
        f = function (v) {
          return d[0] * v[0] + d[1] * v[1] + d[2] * v[2];
        },
        z = f(C.F);
      return [
        ((f(C.R) / (z * C.asp * FOV) + 1) / 2) * canvas.clientWidth,
        ((1 - f(C.U) / (z * FOV)) / 2) * canvas.clientHeight
      ];
    },
    pick: function (x, y) {
      var C = me.camera;
      if (!C) return {};
      var X = ((x / canvas.clientWidth) * 2 - 1) * C.asp * FOV,
        Y = (1 - (y / canvas.clientHeight) * 2) * FOV,
        d = [0, 1, 2].map(function (i) {
          return C.F[i] + X * C.R[i] + Y * C.U[i];
        });
      function hit(h) {
        var k = (h - C.cam[1]) / d[1];
        return [C.cam[0] + d[0] * k, C.cam[2] + d[2] * k];
      }
      var p = hit(0),
        b = hit(TOPY),
        r = Math.hypot(p[0], p[1]);
      return Math.hypot(b[0] - BUTTON[0], b[1] - BUTTON[1]) < 0.19 ? { button: true } : { r: r };
    }
  };
  try {
    init();
  } catch (e) {
    console.warn('deck.js', e.message);
    return null;
  }
  canvas.addEventListener('webglcontextlost', function (e) {
    e.preventDefault();
    dead = true;
  });
  canvas.addEventListener('webglcontextrestored', function () {
    dead = false;
    init();
    if (me.again) me.again();
  });
  return me;
};

/* The same deck drawn flat from above, for a browser without WebGL 2. */
window.FlatDeck = function (canvas) {
  'use strict';
  var g = canvas.getContext('2d'),
    P = [1.12, -0.87],
    ARM = 1.5,
    REACH = Math.hypot(P[0], P[1]),
    HOME = Math.atan2(-P[1], -P[0]),
    pic = null;
  function scale(px) {
    return Math.min(px, (canvas.clientHeight / canvas.clientWidth) * px * 1.16) / 3.1;
  }
  function disc(r, c) {
    g.beginPath();
    g.arc(0, 0, r, 0, 7);
    g.fillStyle = c;
    g.fill();
  }
  return {
    camera: true,
    face: function (c) {
      pic = c;
    },
    draw: function (u) {
      var W = canvas.width,
        H = canvas.height,
        k = scale(W),
        a = HOME - Math.acos((REACH * REACH + ARM * ARM - u.needle * u.needle) / (2 * REACH * ARM));
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, W, H);
      g.setTransform(k, 0, 0, k, W / 2 - 0.13 * k, H / 2);
      g.fillStyle = '#6b4630';
      g.fillRect(-1.32, -1.29, 2.9, 2.58);
      disc(1.035, u.hot ? '#8ecbff' : '#b7a79c');
      disc(0.985, '#241a1b');
      if (u.record) {
        g.save();
        g.rotate(u.spin);
        if (pic) g.drawImage(pic, -1.01, -1.01, 2.02, 2.02);
        g.restore();
        if (u.played) {
          g.beginPath();
          g.arc(0, 0, 0.955, 0, 7);
          g.arc(0, 0, u.needle, 7, 0, true);
          g.fillStyle = 'rgba(142,203,255,.2)';
          g.fill();
        }
      }
      g.save();
      g.translate(P[0], P[1]);
      g.rotate(a);
      g.strokeStyle = '#d9cbc2';
      g.lineWidth = 0.024;
      g.beginPath();
      g.moveTo(-0.2, 0);
      g.lineTo(ARM - 0.1, 0);
      g.stroke();
      g.fillStyle = '#d9cbc2';
      g.fillRect(ARM - 0.15, -0.032, 0.13, 0.064);
      g.fillStyle = '#8ecbff';
      g.fillRect(ARM - 0.02, -0.027, 0.02, 0.054);
      g.restore();
      g.save();
      g.translate(P[0], P[1]);
      disc(0.1, '#5b4a48');
      disc(0.05, '#f0e4db');
      g.restore();
      g.save();
      g.translate(-1.1, 1.06);
      disc(0.12, '#d9cbc2');
      disc(0.045, u.power > 0.5 ? '#8ecbff' : '#5b4a48');
      g.restore();
    },
    project: function (p) {
      var k = scale(canvas.clientWidth);
      return [canvas.clientWidth / 2 + (p[0] - 0.13) * k, canvas.clientHeight / 2 + p[2] * k];
    },
    pick: function (x, y) {
      var k = scale(canvas.clientWidth),
        X = (x - canvas.clientWidth / 2) / k + 0.13,
        Y = (y - canvas.clientHeight / 2) / k;
      return Math.hypot(X + 1.1, Y - 1.06) < 0.19 ? { button: true } : { r: Math.hypot(X, Y) };
    }
  };
};
