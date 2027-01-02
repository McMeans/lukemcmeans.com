import { PREVIEW } from '../preview';
import { createCreature } from './creature';
import { createPost, FILM_CURVE } from './film';
import { createFindsRuntime, FIND, MOOR, PLANE, SECRETS } from './finds';
import { GHOST, GLOW, SHOWS } from './holidays';
import { hydrateMeshes, MESH_CONST } from './meshRuntime';
import { hydrateWorld, mkRng, WORLD_CONST } from './worldRuntime';

// Extra find materials in laFS, grouped by season and holiday so production omits unreachable branches.
const FIND_MATS = {
  winter: [20, 21, 27, 43, 45],
  fall: [22, 23, 27, 30, 31, 32, 33, 34, 38],
  summer: [28, 29, 31, 36],
  spring: [28, 31, 37, 42, 44],
  newyear: [28, 40, 47, 48],
  july4: [28, 31],
  halloween: [22, 23, 49],
  christmas: [28, 31, 46, 47, 50],
};

/* The canvas's graphics context, or null where the island would not run: no WebGL2, or a computer that draws it without a
   graphics card (a remote desktop, a virtual machine), where the page would freeze for half a minute and then crawl. */
export function openGL(canvas) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance' });
  if (!gl) return null;
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const renderer = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(renderer) ? null : gl;
}

/* Pre-warms WebGL2 shaders, GPU-generated procedural textures, and render targets
   asynchronously while the background worker shapes the island and meshes. */
export function prewarmScene3D(gl, opts = {}) {
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic'),
    maxAniso = aniso ? Math.max(1, Number(gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)) || 1) : 1,
    setAniso = (n) => aniso && gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(n, maxAniso));
  gl.getExtension('OES_texture_float_linear');
  const lite = matchMedia('(pointer: coarse)').matches || Math.min(screen.width, screen.height) < 700;

  // --- Shared frame block ---
  const NC = 30,
    FR_FLOATS = 16 * 3 + 4 * 18 + 4 * NC;
  const FRAME = `layout(std140) uniform Frame {
    mat4 VP; mat4 SM; mat4 TM;
    vec4 cam; vec4 fwd; vec4 rgt; vec4 upv; vec4 sun; vec4 sunCol; vec4 ambSky; vec4 ambGnd;
    vec4 skyTop; vec4 skyMid; vec4 skyHor; vec4 orbA; vec4 orbB; vec4 cloud; vec4 glow; vec4 misc; vec4 misc2; vec4 pulse;
    vec4 P[${NC}];
  };`; // misc: time motion phase dusk; misc2: reflectPass fogDensity veil snow; sun.w: starVis; cam.w: aspect-tan; pulse: xyz + strength of the light that travels past the lm
  const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2DShadow;
${FRAME}
`;
  const LIB =
    HEAD +
    `
uniform sampler2D uPaint; uniform sampler2DShadow uShS; uniform sampler2DShadow uShT;
const vec2 PD[8]=vec2[8](vec2(-.33,-.9),vec2(.8,-.5),vec2(-.86,.1),vec2(.25,.1),vec2(-.2,.85),vec2(.75,.62),vec2(-.4,-.3),vec2(.1,-.45));
float shadowAt(vec3 p, vec3 n){
  vec3 q=p+n*.07; vec4 a=SM*vec4(q,1.); vec3 s=a.xyz*.5+.5; vec4 b=TM*vec4(q,1.); vec3 t=b.xyz*.5+.5;
  bool inS=all(greaterThan(s,vec3(0.)))&&all(lessThan(s,vec3(1.))),inT=all(greaterThan(t,vec3(0.)))&&all(lessThan(t,vec3(1.)));
  if(!inS&&!inT) return 1.;
  if(misc2.x>.5){ float v=inS?texture(uShS,vec3(s.xy,s.z-.0011)):1.; if(inT) v=min(v,texture(uShT,vec3(t.xy,t.z-.0022))); return v; }
  float an=fract(52.98*fract(dot(floor(gl_FragCoord.xy),vec2(.0671,.00584))))*6.283; mat2 R=mat2(cos(an),sin(an),-sin(an),cos(an));
  float v=1.;
  if(inS){ v=0.; for(int i=0;i<8;i++) v+=texture(uShS,vec3(s.xy+R*PD[i]*.00062,s.z-.0011)); v*=.125; }
  if(inT){ float w=0.; for(int i=0;i<4;i++) w+=texture(uShT,vec3(t.xy+R*PD[i]*.0011,t.z-.0022)); v=min(v,w*.25); }
  return v; }
float cloudSh(vec2 x){ vec2 u=x*.011+vec2(misc.x*.0035,misc.x*.0012); float c=texture(uPaint,u).b*.6+texture(uPaint,u*2.3+.4).b*.4; return mix(.72,1.,smoothstep(.64,.40,c)); }
vec3 tone(vec3 c){ c=max(vec3(0.),c); c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14); return pow(clamp(c,0.,1.),vec3(1./2.2)); }
vec3 skyBase(vec3 d){ float e=max(d.y,0.); vec3 c=mix(skyHor.rgb,skyMid.rgb,smoothstep(0.,.10,e)); c=mix(c,skyTop.rgb,smoothstep(.06,.30,e)); return c; }
vec3 aerial(vec3 c, vec3 p, float k){ vec3 v=p-cam.xyz; float d=length(v); v/=d; float g=pow(max(0.,dot(normalize(vec3(v.x,0.,v.z)),normalize(vec3(glow.w,0.,misc2.w)))),6.);
  vec3 h=mix(skyHor.rgb,skyMid.rgb,.45)+glow.rgb*g*.16; float dens=misc2.y, hz=exp(-max(0.,p.y)*.10);
  float f=1.-exp(-max(0.,min(d,150.)-18.)*dens*(.45+.75*hz)); c=mix(c,h,clamp(f*k,0.,1.)); return c; }
vec3 finish(vec3 lin, vec3 p, float k){ vec3 c=aerial(tone(lin),p,k); c+=(texture(uPaint,gl_FragCoord.xy/256.).r-.5)*mix(.034,.018,misc.z); return c; }
vec3 light(vec3 al, vec3 N, vec3 p, float ao, float wrap, out float sh){ float nl=(dot(N,sun.xyz)+wrap)/(1.+wrap); sh=nl>0.?shadowAt(p,N):-1.;
  float d=smoothstep(-.04,1.,nl)*.55+max(nl,0.)*.45; vec3 am=mix(ambGnd.rgb,ambSky.rgb,N.y*.5+.5);
  vec3 bounce=ambGnd.rgb*max(0.,dot(N,-vec3(sun.x,-.25,sun.z)))*.35;
  vec3 lit=sunCol.rgb*d*max(sh,0.)*cloudSh(p.xz)+(am+bounce)*ao;
  if(pulse.w>0.){ vec3 L=pulse.xyz-p; float q=dot(L,L); if(q<60.) lit+=mix(P[29].rgb,vec3(1.,.72,.45),.25)*pulse.w*max(0.,dot(N,L/sqrt(q))*.85+.15)/(q*.42+.9)*(1.-smoothstep(30.,60.,q)); }
  return al*lit; }
vec3 light(vec3 al, vec3 N, vec3 p, float ao, float wrap){ float sh; return light(al,N,p,ao,wrap,sh); }
// Snow comes down the mountain as the amount rises, and lies on whatever faces up
float snowOn(float h, float up){ float a=P[11].a,l=mix(12.,-1.6,a); return min(1.,a*6.)*smoothstep(l,l+2.2,h)*up; }
vec3 bump(vec3 p, vec3 N, float h, float k){ vec3 dx=dFdx(p),dy=dFdy(p); vec3 r1=cross(dy,N),r2=cross(N,dx); float det=dot(dx,r1); vec3 g=sign(det)*(dFdx(h)*r1+dFdy(h)*r2); vec3 q=abs(det)*N-k*g; float l=length(q); return l>1e-9?q/l:N; }
uniform sampler2D uRock;
// triplanar relief from a precomputed gradient texture: smooth at any distance, no screen-space blocks
vec3 relief(vec3 p, vec3 N, vec3 s, float k, out vec2 hc){ vec3 w=pow(abs(N),vec3(4.)); w/=w.x+w.y+w.z; vec3 q=p*s; vec4 a=texture(uRock,q.zy),b=texture(uRock,q.xz),c=texture(uRock,q.xy); hc=a.zw*w.x+b.zw*w.y+c.zw*w.z; vec3 g=vec3(0.,a.y-.5,a.x-.5)*w.x+vec3(b.x-.5,0.,b.y-.5)*w.y+vec3(c.x-.5,c.y-.5,0.)*w.z; g-=dot(g,N)*N; return normalize(N-g*k*2.); }
float tri(vec3 p, vec3 n, float s, int c){ vec3 w=pow(abs(n),vec3(4.)); w/=w.x+w.y+w.z; vec3 q=p*s; return texture(uPaint,q.zy)[c]*w.x+texture(uPaint,q.xz)[c]*w.y+texture(uPaint,q.xy)[c]*w.z; }
void clipRefl(vec3 p){ if(misc2.x>.5&&p.y<-.03) discard; }
float h21(vec2 p){ p=fract(p*vec2(127.1,311.7)); p+=dot(p,p+19.19); return fract(p.x*p.y); }
`;
  const allP = [];
  const prog = (vs, fs, label, rawVS = false, queue = true) => {
    const mk = (t, s) => {
      const o = gl.createShader(t);
      gl.shaderSource(o, s);
      gl.compileShader(o);
      return o;
    };
    const p = gl.createProgram(),
      a = mk(gl.VERTEX_SHADER, rawVS ? vs : HEAD + 'invariant gl_Position;\n' + vs),
      b = mk(gl.FRAGMENT_SHADER, fs);
    gl.attachShader(p, a);
    gl.attachShader(p, b);
    gl.linkProgram(p);
    const o = { p, u: {}, a, b, label, settled: false };
    if (queue) allP.push(o);
    return o;
  };
  let settled = false;
  const settle = (o) => {
    if (o.settled) return o;
    o.settled = true;
    if (!gl.isContextLost() && !gl.getProgramParameter(o.p, gl.LINK_STATUS))
      throw new Error(o.label + ': ' + (gl.getShaderInfoLog(o.a) || '') + (gl.getShaderInfoLog(o.b) || '') + gl.getProgramInfoLog(o.p));
    gl.deleteShader(o.a);
    gl.deleteShader(o.b);
    const bi = gl.getUniformBlockIndex(o.p, 'Frame');
    if (bi !== gl.INVALID_INDEX) gl.uniformBlockBinding(o.p, bi, 0);
    gl.useProgram(o.p);
    const n = gl.getProgramParameter(o.p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const f = gl.getActiveUniform(o.p, i),
        nm = f.name.replace(/\[0\]$/, ''),
        l = gl.getUniformLocation(o.p, f.name);
      if (l) o.u[nm] = l;
    }
    const units = {
      uPaint: 0,
      uShS: 1,
      uShT: 2,
      uLeaf: 3,
      uLogo: 4,
      uRefl: 5,
      uHgt: 6,
      uRock: 7,
      uScn: 8,
      uCpy: 9,
      uCpD: 10,
      uA: 11,
      uB: 12,
      uTn: 13,
      uMark: 14,
      uTitle: 15,
      uShL: 11,
      uShH: 12,
      uShM: 13,
    };
    for (const k in units) if (o.u[k]) gl.uniform1i(o.u[k], units[k]);
    return o;
  };
  const lazy = (vs, fs, label, eager = false) => {
    let built = eager ? prog(vs, fs, label) : null;
    const get = () => settle((built ||= prog(vs, fs, label, false, false)));
    get.warm = () => (built ||= prog(vs, fs, label, false, false));
    get.ready = () => (built && built.settled ? built : null);
    return get;
  };
  const texParam = (t, w, mn, mg) => {
    gl.texParameteri(t, gl.TEXTURE_WRAP_S, w);
    gl.texParameteri(t, gl.TEXTURE_WRAP_T, w);
    gl.texParameteri(t, gl.TEXTURE_MIN_FILTER, mn);
    gl.texParameteri(t, gl.TEXTURE_MAG_FILTER, mg);
  };
  const unit = (u, t) => {
    gl.activeTexture(gl.TEXTURE0 + u);
    gl.bindTexture(gl.TEXTURE_2D, t);
  };
  const vao = (v, i, sizes, inst) => {
    const a = gl.createVertexArray();
    gl.bindVertexArray(a);
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW);
    const st = sizes.reduce((x, y) => x + y, 0) * 4;
    let o = 0;
    sizes.forEach((s, k) => {
      gl.enableVertexAttribArray(k);
      gl.vertexAttribPointer(k, s, gl.FLOAT, false, st, o);
      o += s * 4;
    });
    let n = 0,
      ibuf = null;
    if (inst) {
      ibuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, ibuf);
      gl.bufferData(gl.ARRAY_BUFFER, inst.d, inst.dyn ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
      const is = inst.s.reduce((x, y) => x + y, 0) * 4;
      let io = 0;
      inst.s.forEach((s, k) => {
        const l = sizes.length + k;
        gl.enableVertexAttribArray(l);
        gl.vertexAttribPointer(l, s, gl.FLOAT, false, is, io);
        gl.vertexAttribDivisor(l, 1);
        io += s * 4;
      });
      n = (inst.d.length * 4) / is;
    }
    let c = (v.length * 4) / st;
    if (i) {
      const e = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, e);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, i, gl.STATIC_DRAW);
      c = i.length;
    }
    gl.bindVertexArray(null);
    return { a, c, n, idx: !!i, ibuf };
  };
  const draw = (v, n) => {
    gl.bindVertexArray(v.a);
    const c = v.n ? Math.max(1, Math.round(v.n * (n || 1))) : 0;
    if (v.n) v.idx ? gl.drawElementsInstanced(gl.TRIANGLES, v.c, gl.UNSIGNED_INT, 0, c) : gl.drawArraysInstanced(gl.TRIANGLES, 0, v.c, c);
    else v.idx ? gl.drawElements(gl.TRIANGLES, v.c, gl.UNSIGNED_INT, 0) : gl.drawArrays(gl.TRIANGLES, 0, v.c);
  };
  const quadV = vao(new Float32Array([-1, -1, 3, -1, -1, 3]), null, [2]);
  const sizeTarget = (T, w, h) => {
    if (T.w === w && T.h === h) return;
    T.w = w;
    T.h = h;
    unit(T.u, T.t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    texParam(gl.TEXTURE_2D, gl.CLAMP_TO_EDGE, gl.LINEAR, gl.LINEAR);
    gl.bindFramebuffer(gl.FRAMEBUFFER, T.f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, T.t, 0);
    if (T.d) {
      unit(T.du, T.d);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, w, h, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
      texParam(gl.TEXTURE_2D, gl.CLAMP_TO_EDGE, gl.NEAREST, gl.NEAREST);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, T.d, 0);
      unit(T.du, null);
    }
    if (T.rb) {
      gl.bindRenderbuffer(gl.RENDERBUFFER, T.rb);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, T.rb);
    }
    unit(T.u, null);
  };
  const makeTarget = (u, depthUnit) => ({
    u,
    f: gl.createFramebuffer(),
    t: gl.createTexture(),
    d: depthUnit ? gl.createTexture() : null,
    du: depthUnit,
    w: 0,
    h: 0,
  });
  const depthTarget = (u, n, m = n) => {
    const t = gl.createTexture();
    unit(u, t);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, n, m);
    texParam(gl.TEXTURE_2D, gl.CLAMP_TO_EDGE, gl.LINEAR, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    const f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    unit(u, null);
    return { f, n, t };
  };
  const LB = 6,
    LN = LB + SECRETS.length;

  // Palette slots
  const C = {
    grass: 0,
    dry: 1,
    conA: 2,
    conB: 3,
    leafA: 4,
    leafB: 5,
    leafC: 6,
    rockL: 7,
    rockD: 8,
    sand: 9,
    soil: 10,
    snow: 11,
    stone: 12,
    stoneD: 13,
    shallow: 14,
    deep: 15,
    foam: 16,
    flower: 17,
    loco: 18,
    accent: 19,
    roof: 20,
    monument: 21,
    liv0: 22,
    liv1: 23,
    liv2: 24,
    liv3: 25,
    liv4: 26,
    timber: 27,
    board: 28,
    run: 29,
  };
  const AMT = { snow: 'snow', leafA: 'bare', leafC: 'third', soil: 'litter', flower: 'bloom' }; // the season's amounts ride along in the alpha of these colours
  const CK = Object.keys(C);

  /* ---------- Programs ---------- */
  // Anti-aliasing runs once over the finished picture. Multisampling would reshade every tiny leaf edge.
  const aaP = prog(
    `layout(location=0) in vec2 a; out vec2 v; void main(){ v=a*.5+.5; gl_Position=vec4(a,0.,1.); }`,
    `#version 300 es
precision highp float; uniform sampler2D uScn; uniform vec2 uPx; in vec2 v; out vec4 o;
float L(vec2 u){ return dot(textureLod(uScn,u,0.).rgb,vec3(.299,.587,.114)); }
void main(){ vec3 c=textureLod(uScn,v,0.).rgb; float m=dot(c,vec3(.299,.587,.114)); vec2 X=vec2(uPx.x,0.),Y=vec2(0.,uPx.y);
  float n=L(v+Y),s=L(v-Y),e=L(v+X),w=L(v-X),lo=min(m,min(min(n,s),min(e,w))),hi=max(m,max(max(n,s),max(e,w))),r=hi-lo; if(r<max(.028,hi*.10)){ o=textureLod(uScn,v,0.); return; }
  float ne=L(v+X+Y),nw=L(v-X+Y),se=L(v+X-Y),sw=L(v-X-Y);
  float eh=abs(nw+sw-2.*w)+2.*abs(n+s-2.*m)+abs(ne+se-2.*e),ev=abs(nw+ne-2.*n)+2.*abs(w+e-2.*m)+abs(sw+se-2.*s); bool hz=eh>=ev;
  float l1=hz?s:w,l2=hz?n:e,g1=abs(l1-m),g2=abs(l2-m); vec2 st=hz?Y:X; float la; if(g1>=g2){ st=-st; la=.5*(l1+m); } else la=.5*(l2+m); float g=.25*max(g1,g2);
  vec2 p=v+st*.5,d=hz?X:Y,a=p-d,b=p+d; float ea=L(a)-la,eb=L(b)-la; bool da=abs(ea)>=g,db=abs(eb)>=g; float k=1.5;
  for(int i=0;i<7&&!(da&&db);i++){ if(!da){ a-=d*k; ea=L(a)-la; da=abs(ea)>=g; } if(!db){ b+=d*k; eb=L(b)-la; db=abs(eb)>=g; } k=i<3?2.:4.; }
  float A=hz?v.x-a.x:v.y-a.y,B=hz?b.x-v.x:b.y-v.y; bool near=A<B; float off=((near?ea:eb)<0.)!=(m-la<0.)?.5-min(A,B)/(A+B):0.;
  float sub=clamp(abs((2.*(n+s+e+w)+ne+nw+se+sw)/12.-m)/r,0.,1.); sub=sub*sub*(3.-2.*sub); off=max(off,sub*sub*.70); o=textureLod(uScn,v+st*off,0.); }`,
    'antialias',
  );

  const skyP = prog(
    `layout(location=0) in vec2 a; out vec2 v; void main(){ v=a; gl_Position=vec4(a,.99999,1.); }`,
    LIB +
      `
in vec2 v; out vec4 o; uniform vec3 uSunV,uMoonV,uGlowV; uniform vec2 uVis;
float ridge0(float az,float f,float s){ float x=az*f+s; return textureLod(uPaint,vec2(x*.05,.37+s*.1),0.).b*.62+textureLod(uPaint,vec2(x*.17,.71+s*.1),0.).b*.27+textureLod(uPaint,vec2(x*.6,.13),1.5).b*.11; }
// angle wraps due south: fade between both ends so nothing breaks there
float wrapW(float az){ return .5*smoothstep(2.3,3.14159,abs(az)); }
float ridge(float az,float f,float s){ float w=wrapW(az),r=ridge0(az,f,s); return w>0.?mix(r,ridge0(az-sign(az)*6.283185,f,s),w):r; }
vec2 clouds(float az,float e,float sx){ vec2 u=vec2(az*.62+misc.x*.0011,e*2.1/(.35+e)); vec2 wq=vec2(textureLod(uPaint,u*.7+.2,0.).b,textureLod(uPaint,u*.7+.61,0.).b)-.5; float hi=textureLod(uPaint,u*4.3,0.).b*.15;
  return vec2(textureLod(uPaint,u*.52+wq*.16,0.).b*.58+textureLod(uPaint,u*1.45+wq*.22,0.).b*.27,textureLod(uPaint,(u+vec2(.035*sx,.05))*.52+wq*.16,0.).b*.58+textureLod(uPaint,(u+vec2(.035,.05))*1.45+wq*.22,0.).b*.27)+hi; }
void main(){
  vec3 d=normalize(fwd.xyz+rgt.xyz*v.x*cam.w+upv.xyz*v.y*upv.w); if(misc2.x>.5) d.y=-d.y; d.y=misc2.x>.5?abs(d.y):d.y; float ph=misc.z,e=d.y,az=atan(d.x,-d.z);
  vec4 pt=textureLod(uPaint,vec2(az*.477465,e*1.3),0.); vec3 dd=normalize(vec3(d.x,max(e,0.)+(pt.b-.5)*.03*smoothstep(0.,.1,e),d.z)); vec3 c=skyBase(dd);
  vec3 ov=normalize(uGlowV); float s=max(0.,dot(d,ov)); c=mix(c,min(vec3(1.),glow.rgb*1.04),(pow(s,7.)*.22+pow(s,60.)*.34)*mix(1.,.27,ph));
  if(ph>.04&&e>.02){ vec2 g=vec2(az*15.27887,asin(e)*24.),id=floor(g); float r=h21(id); if(r>.84){ vec2 q=fract(g)-.5-(vec2(h21(id+7.),h21(id+13.))-.5)*.6; float w=.04+.05*fract(r*41.); c=mix(c,vec3(.93,.95,.98),smoothstep(w,0.,length(q))*smoothstep(.1,.8,ph)*smoothstep(.02,.16,e)*(.68+.3*sin(misc.x*1.6+r*60.))); } }
  // sun and moon
  float R=.036; for(int k=0;k<2;k++){ vec3 q=k==0?uSunV:uMoonV; float vis=k==0?uVis.x:uVis.y; if(vis<.01) continue; float a=acos(clamp(dot(d,q),-1.,1.)); float m=1.-smoothstep(R-.0014,R+.0014,a); if(misc2.x>.5){ if(a<.3){ vec3 rt=normalize(cross(q,vec3(0.,1.,0.))); vec2 l=vec2(dot(d,rt),dot(d,cross(rt,q)))/R; float w=.62+.10*abs(l.y),e=exp(-l.x*l.x/(w*w)*1.5)*smoothstep(4.6,.2,abs(l.y)),b=smoothstep(.34,.66,texture(uPaint,vec2(l.x*.07+misc.x*.006,l.y*.42-misc.x*.012)).g); c=mix(c,orbA.rgb,e*mix(.30,.85,b)*vis); } continue; } // on water: a long soft streak in broken bands, not a second disc
    if(m>0.){ vec3 rt=normalize(cross(q,vec3(0.,1.,0.))),u2=cross(rt,q); vec2 l=vec2(dot(d,rt),dot(d,u2))/R; vec3 oc=mix(orbB.rgb,orbA.rgb,clamp(l.y*.5+.55,0.,1.)); if(k==1){ float cr=texture(uPaint,l*.22+.3).b; oc=mix(orbA.rgb,orbB.rgb,smoothstep(.42,.62,cr)*.8); oc*=mix(1.,.86,length(l)*length(l)); } else oc+=(texture(uPaint,l*.5+.5).g-.5)*.07; c=mix(c,oc,m*vis); } }
  // painted cumulus: domain-warped, lit from the sun side, flat-bottomed
  if(e>.015){ float cw=wrapW(az); vec2 cn=clouds(az,e,sign(ov.x)); if(cw>0.) cn=mix(cn,clouds(az-sign(az)*6.283185,e,sign(ov.x)),cw); float n=cn.x,n2=cn.y;
    float cov=smoothstep(.53,.62,n)*smoothstep(.015,.10,e)*(1.-smoothstep(.34,.7,e)*.7); float lit=clamp(.5+(n-n2)*7.,0.,1.);
    vec3 cc=mix(mix(skyTop.rgb,cloud.rgb,.45)*mix(.93,1.,1.-ph),cloud.rgb,lit); cc=mix(cc,glow.rgb,pow(s,8.)*.22); c=mix(c,cc,cov*mix(.86,.34,ph)); }
  // receding blue ridges on the horizon
  for(int i=0;i<3;i++){ float f=float(i); float hgt=(ridge(az,7.+f*4.,f*3.7+1.)-.40)*(.13-.026*f)+(.012-.007*f); hgt*=smoothstep(.15,.9,abs(sin(az*.5+.55+f*.35)))*1.1; float m=smoothstep(-.0009,.0009,hgt-e); vec3 rc=mix(mix(skyMid.rgb,skyTop.rgb,.6)*mix(.82,1.5,ph*.4),skyHor.rgb,.62-.19*f); rc=mix(rc,skyHor.rgb,smoothstep(.016,-.002,e)*.42); c=mix(c,rc,m*.92); }
  c=mix(c,mix(skyHor.rgb,skyMid.rgb,.25),smoothstep(.0035,-.001,e)*.85); c=mix(c,skyTop.rgb*.62,smoothstep(.10,.30,e)*misc2.z*.5);
  c+=(texture(uPaint,gl_FragCoord.xy/256.).r-.5)*mix(.038,.02,ph); o=vec4(c,1.); }`,
    'sky',
  );

  const BORE_GLSL = `uniform vec4 uPp[4]; uniform vec4 uPd[4];
bool inBore(vec3 p){ for(int i=0;i<4;i++){ vec3 q=p-uPp[i].xyz; float a=dot(q,uPd[i].xyz); if(a<-1.2||a>4.6) continue; float l=abs(q.x*uPd[i].z-q.z*uPd[i].x); float y=q.y; if(l<${MESH_CONST.BW.toFixed(2)}+.05&&y>-.9&&y<${MESH_CONST.SPR.toFixed(2)}+sqrt(max(0.,1.-l*l/1.37))*1.34) return true; } return false; }`;
  const terrVS = `layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec4 aA; out vec3 vP; out vec3 vN; out vec4 vA; void main(){ vP=aP; vN=aN; vA=aA; gl_Position=VP*vec4(aP,1.); }`;
  const terrP = prog(
    terrVS,
    LIB +
      BORE_GLSL +
      `
#define TX ${WORLD_CONST.TARN.x.toFixed(2)},${WORLD_CONST.TARN.z.toFixed(2)}
#define TY ${WORLD_CONST.TARN.y.toFixed(2)}
#define RX ${WORLD_CONST.ROTUNDA.x.toFixed(2)},${WORLD_CONST.ROTUNDA.z.toFixed(2)}
#define RC ${Math.cos(WORLD_CONST.ROTUNDA.yaw).toFixed(4)}
#define RS (${Math.sin(WORLD_CONST.ROTUNDA.yaw).toFixed(4)})
in vec3 vP; in vec3 vN; in vec4 vA; out vec4 o; // vA: occlusion, canopy, distance to the rails, nearness to the shoulder below the Rotunda
void main(){ clipRefl(vP); if(inBore(vP)) discard; vec3 N0=normalize(vN),N=N0; float h=vP.y,dist=length(vP-cam.xyz);
  float g1=texture(uPaint,vP.xz*.055).b,g2=texture(uPaint,vP.xz*.31).a,br=tri(vP,N0,.22,1),fine=tri(vP,N0,.9,0);
  // rock: tilted strata, fractures and grain drive both colour and relief (water reflection skips heavy triplanar relief)
  float rk=.55+(br-.5)*.25,crack=0.,cr=.5;
  float slope=1.-smoothstep(.58,.80,N0.y+(g2-.5)*.22+(br-.5)*.12); slope=max(slope,smoothstep(10.6,13.2,h+(g2-.5)*3.)*.85);
  slope*=1.-.80*smoothstep(.12,.62,vA.w+(g2-.5)*.45+(br-.5)*.25)*smoothstep(.55,.70,N0.y); // turf holds on the shoulder
  float shore=1.-smoothstep(.22,.62,h+(g2-.5)*.45);
  if(misc2.x<.5){
    vec2 hA,hB,hC; float near=1.-smoothstep(60.,130.,dist); vec3 sp=vec3(vP.x,vP.y+vP.x*.20-vP.z*.12+(g1-.5)*1.1,vP.z);
    vec3 nA=relief(sp,N0,vec3(.060,.17,.060),1.15,hA),nB=relief(sp,N0,vec3(.13,.24,.13),.95,hB),nC=relief(vP,N0,vec3(.47),.6*near,hC);
    rk=hA.x*.52+hB.x*.42+hC.x*.22+(br-.5)*.25; crack=max(smoothstep(.35,1.,hB.y)*.55,smoothstep(.35,1.,hA.y)*.8); cr=hA.x;
    N=normalize(mix(normalize(N0+(nC-N0)*.55),normalize(nA+nB+nC-N0*1.6),slope));
  }
  vec3 rock=mix(P[8].rgb,P[7].rgb,clamp((rk-.30)*1.5,0.,1.)); rock*=mix(1.,.48,crack); rock=mix(rock,rock*vec3(1.13,.97,.80),smoothstep(.42,.7,g1)*.75); rock=mix(rock,rock*vec3(.84,.95,1.06),smoothstep(.5,.3,g1)*.7); rock=mix(rock,P[10].rgb,smoothstep(.56,.74,cr)*.30); rock=mix(rock,P[0].rgb*.8,smoothstep(.6,.86,N0.y+(br-.5)*.3)*.35);
  vec3 grass=mix(P[0].rgb,P[1].rgb,smoothstep(.38,.66,g1*.7+g2*.4-.08)); grass*=.80+.42*br; grass=mix(grass,P[10].rgb,smoothstep(.60,.74,g2+(.5-g1)*.5)*.45);
  grass=mix(grass,mix(P[2].rgb,P[10].rgb,.5)*.8,clamp(vA.y,0.,1.)*.62);
  vec3 c=mix(grass,rock,slope); c=mix(c,mix(P[9].rgb,P[7].rgb,slope*.75)*(.88+.24*fine),shore);
  float path=smoothstep(1.55,1.05,vA.z)*step(-.5,h); c=mix(c,mix(P[10].rgb,P[7].rgb,.45),path*(1.-slope*.5)*.9);
  if(vA.w>.01){ // people have walked down the shoulder: thin turf and bare earth, wandering and broken, never a laid path
    float w=vA.w+(g1-.5)*.30+(g2-.5)*.34+(br-.5)*.16,bare=smoothstep(.70,.98,w)*smoothstep(.34,.56,g2*.6+br*.4); c=mix(c,mix(P[1].rgb,P[10].rgb,.30)*(.82+.32*br),smoothstep(.50,.86,w)*.55*(1.-slope)); c=mix(c,mix(P[10].rgb,P[9].rgb,.38)*(.80+.34*fine),bare*.72*(1.-slope*.6)); }
  { // the Rotunda's lawn, and gravel at the foot of its steps that thins out into the grass
    vec2 d=vP.xz-vec2(RX),q=vec2(d.x*RC-d.y*RS,d.x*RS+d.y*RC); float wob=(g2-.5)*.16+(br-.5)*.10,lawn=(1.-smoothstep(2.6,3.3,abs(q.x)+wob))*smoothstep(-2.6,-2.2,q.y)*(1.-smoothstep(4.0,5.2,q.y+wob))*step(6.,h);
    if(lawn>0.){ vec3 turf=mix(P[0].rgb,P[1].rgb,smoothstep(.35,.75,g1)*.55)*(.84+.34*br); c=mix(c,turf,lawn*(1.-slope));
      float hw=mix(.92,.56,smoothstep(2.7,3.5,q.y)),e=abs(q.x)+wob*.22,run=smoothstep(2.3,2.5,q.y)*(1.-smoothstep(2.9,4.3,q.y+(g2-.5)*1.5+(br-.5)*.8)); vec3 gravel=mix(P[9].rgb,P[7].rgb,.35)*(.86+.26*fine);
      c=mix(c,c*.72,(1.-smoothstep(hw,hw+.10,e))*run); c=mix(c,gravel,(1.-smoothstep(hw-.05,hw,e))*run); } }
  if(P[10].a>.01){ // fallen petals or leaves gather under the trees
    float q1=texture(uPaint,vP.xz*1.9).a,q2=texture(uPaint,vP.xz*2.7+.4).g,fk=1.-smoothstep(45.,110.,dist)*.6; float lt=P[10].a*(1.-slope)*(1.-shore)*smoothstep(.62-.24*clamp(vA.y*1.4,0.,1.)-.05*P[10].a,.72,q1*.7+g2*.3)*fk; c=mix(c,mix(P[6].rgb,P[5].rgb,smoothstep(.4,.6,q2))*(.75+.4*fine),lt*.85); }
  float sn=snowOn(h+(g2-.5)*2.6+(br-.5)*1.4,smoothstep(.40,.66,N0.y+(br-.5)*.30+(g2-.5)*.12))*smoothstep(.30,.62,h+(g2-.5)*.5)*(1.-.30*clamp(vA.y,0.,1.)*smoothstep(.45,.6,g2)); c=mix(c,P[11].rgb*(.93+.10*br),sn); N=normalize(mix(N,N0,sn*.7));
  float wet=smoothstep(.34,.02,h+(g2-.5)*.14); float under=smoothstep(.0,-.35,h); c*=mix(1.,mix(.50,.86,under),wet);
  if(h<.1){ float reef=smoothstep(.50,.66,g1*.6+br*.5); float rip=sin(vP.x*3.1+vP.z*5.3+g2*9.+br*5.)*.5+.5; vec3 bed=mix(P[9].rgb*(.80+.30*rip*(1.-slope)),mix(P[8].rgb,P[2].rgb,.45),reef*.75); c=mix(c,bed,under*(1.-slope*.6)); }
  float tb=length((vP.xz-vec2(TX))*vec2(.8,1.)); if(tb<4.6&&h<TY+.04&&h>1.5){ float q=smoothstep(4.6,3.9,tb)*smoothstep(TY+.04,TY-.10,h); vec3 bed=mix(P[9].rgb*.85,P[7].rgb*.8,smoothstep(.4,.65,br))*(.75+.4*fine); bed=mix(bed,P[2].rgb*.7,smoothstep(.52,.7,g2)*.5); c=mix(c,bed,q); }
  float ao=vA.x*(1.-clamp(vA.y,0.,1.)*.35); vec3 l=light(c,N,vP,ao*ao*.35+ao*.65,.06);
  l+=c*sunCol.rgb*pow(clamp(1.-dot(N,normalize(cam.xyz-vP)),0.,1.),4.)*.10*ao;
  o=vec4(finish(l,vP,1.),1.); }`,
    'terrain',
  );
  const terrD = prog(
    terrVS,
    HEAD + BORE_GLSL + `in vec3 vP; in vec3 vN; in vec4 vA; void main(){ if(inBore(vP)) discard; }`,
    'terrainDepth',
  );

  const fixVS = `layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec4 aM; out vec3 vP; out vec3 vN; out vec4 vM; void main(){ vP=aP; vN=aN; vM=aM; gl_Position=VP*vec4(aP,1.); }`;
  const LAMPS = `uniform vec4 uLamp[${MESH_CONST.MAX_LAMPS}]; uniform int uLampN; vec3 lamps(vec3 p, vec3 N){ vec3 s=vec3(0.); float on=smoothstep(.15,.7,max(misc.z,misc.w)); for(int i=0;i<${MESH_CONST.MAX_LAMPS};i++){ if(i>=uLampN) break; vec3 d=uLamp[i].xyz-p; float q=dot(d,d); if(q>18.) continue; float w=uLamp[i].w; s+=max(.12,dot(N,normalize(d)))*(w<.9?.55:on)*w/(q*2.2+.18)*exp(-q*.16); } return s*vec3(2.1,1.18,.46); }`;
  const fixP = prog(
    fixVS,
    LIB +
      LAMPS +
      BORE_GLSL +
      `
in vec3 vP; in vec3 vN; in vec4 vM; out vec4 o;
void main(){ clipRefl(vP); vec3 N=normalize(vN); int m=int(vM.z+.5); vec2 u=vM.xy; float ao=vM.w,br=tri(vP,N,.42,1),gr=tri(vP,N,.95,0),big=tri(vP,N,.09,2); vec2 hh; vec3 Nr=misc2.x>.5?N:relief(vP,N,vec3(.42),.42,hh); vec3 c; float gl0=0.,sp=0.;
  if(m==0||m==1){ float ch=m==0?.27:.16,cw=m==0?.60:.36; vec2 s=vec2(u.x/cw,u.y/ch); if(m==1) s=vec2(u.x/cw,u.y/ch); s.x+=mod(floor(s.y),2.)*.5+h21(vec2(floor(s.y),3.))*.2; vec2 id=floor(s),f=fract(s); vec2 fw=fwidth(s)*.8; vec2 e=min(f,1.-f)*vec2(cw,ch); float j=smoothstep(.006,.03+max(fw.x*cw,fw.y*ch)*.5,min(e.x,e.y)); float fade=1.-smoothstep(.35,1.,max(fw.x,fw.y));
    float r=h21(id); c=mix(P[13].rgb,P[12].rgb,.45+.55*r); c=mix(c,P[9].rgb,step(.86,r)*.35); c*=.82+.36*br; c*=mix(1.,mix(.46,1.,j),fade); if(m==1) c*=vec3(.80,.66,.58);
    if(misc2.x<.5) N=normalize(bump(vP,N,j*.045*fade,1.)+Nr-N); }
  else if(m==2){ c=mix(P[12].rgb,P[9].rgb,.42)*(.86+.30*br); N=Nr; }
  else if(m==3){ float top=smoothstep(.6,.95,N.y); c=mix(vec3(.16,.10,.07),vec3(.62,.64,.66),top); sp=top; }
  else if(m==4){ if(misc2.x>.5){ c=mix(P[8].rgb,P[7].rgb,.55)*(.80+.25*br); } else { vec2 bq=vP.xz*8.5+vP.y*vec2(6.,4.),bi=floor(bq),bf=bq-bi; float b1=9.,b2=9.,p1=0.; for(int k=0;k<9;k++){ vec2 g=vec2(float(k%3)-1.,float(k/3)-1.),r=g+vec2(h21(bi+g),h21(bi+g+37.))-bf; float q=dot(r,r); if(q<b1){ b2=b1; b1=q; p1=h21(bi+g+11.); } else b2=min(b2,q); } float bw=fwidth(bq.x)+fwidth(bq.y),bk=1.-smoothstep(.5,1.6,bw); p1=mix(.5,p1,bk); float bg=mix(.8,smoothstep(.0,.28,sqrt(b2)-sqrt(b1)),bk); float p2=texture(uPaint,vP.xz*1.7).a; c=mix(P[8].rgb,P[7].rgb,p1*.6+p2*.5)*(.66+.42*p1)*(.45+.6*bg); N=relief(vP,N,vec3(1.1),1.6,hh); } }
  else if(m==5){ float gn=texture(uPaint,vec2(u.x*.12,u.y*2.4+vP.x*.3)).g; c=P[27].rgb*(.55+.85*gn); }
  else if(m==6){ float on=smoothstep(.15,.7,max(misc.z,misc.w)); o=vec4(aerial(mix(vec3(.86,.80,.62),vec3(1.,.84,.50),on),vP,.5),1.); return; }
  else if(m==7){ c=vec3(.035,.04,.045); sp=.4; }
  else { c=mix(P[21].rgb*.72,P[12].rgb,.35)*(.80+.34*br); c=mix(c,P[13].rgb,smoothstep(.55,.72,big)*.35); N=Nr; vec2 s=vec2(vP.x/1.18,0.); float e=abs(fract(s.x)-.5)*2.; c*=mix(.62,1.,smoothstep(1.,.985,e)); }
  // weathering: moss on ledges, streaks under copings, tide line at the water
  if(m==0||m==2||m==8){ c=mix(c,P[0].rgb*.62,smoothstep(.52,.70,big+N.y*.16)*(.35+.45*max(N.y,0.))*step(vP.y,6.5)); c*=1.-.30*smoothstep(.52,.75,texture(uPaint,vec2((vP.x+vP.z)*.55,vP.y*.05)).g)*(1.-abs(N.y)); float w=smoothstep(.62,.10,vP.y+(br-.5)*.3); c*=mix(1.,.46,w); c=mix(c,P[0].rgb*.25,w*smoothstep(.1,.35,vP.y)*.4); }
  if(m!=1&&m!=3&&m!=7){ float sn=snowOn(vP.y+3.+(br-.5)*2.,smoothstep(.55,.85,normalize(vN).y+(br-.5)*.35))*smoothstep(.25,.6,vP.y)*(m==4?.62*smoothstep(.35,.6,gr+.12):m==5?.70*smoothstep(.40,.62,br+.06):1.)*(inBore(vP)?0.:1.); c=mix(c,P[11].rgb*(.92+.12*br),sn); }
  vec3 l=light(c,N,vP,ao,.02); if(m==1) l*=mix(.55,1.,ao); l+=c*lamps(vP,N)*(m==1?1.6:1.);
  if(sp>0.){ vec3 V=normalize(cam.xyz-vP),H=normalize(V+sun.xyz); l+=(sunCol.rgb*pow(max(0.,dot(N,H)),42.)*.55+ambSky.rgb*.35*pow(1.-max(0.,dot(N,V)),3.))*sp*ao; }
  o=vec4(finish(l,vP,mix(.35,1.,ao)),1.); }`,
    'fixed',
  );
  const plainD = prog(fixVS, HEAD + `in vec3 vP; in vec3 vN; in vec4 vM; void main(){}`, 'fixedDepth');

  // Landmarks: one shared program. uAct is how far each one's click animation has run, uHot its hover glow
  const laVS = `layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec4 aM; layout(location=3) in vec4 aC; uniform mat4 uLm[${LB}]; uniform float uAct[${LN}]; out vec3 vP; out vec3 vN; out vec4 vM; out vec3 vL; flat out ivec2 vC; flat out float vT;
void main(){ int c=int(aC.x+.5),mo=c/10; c-=mo*10; float a=uAct[c]; vec3 p=aP,n=aN; vT=aC.y;
  if(mo==1){ float t=aC.z*a*1.75,C=cos(t),S=sin(t); vec2 q=p.xz-aC.yw; p.xz=aC.yw+vec2(q.x*C-q.y*S,q.x*S+q.y*C); n.xz=vec2(n.x*C-n.z*S,n.x*S+n.z*C); }
  else if(mo==2){ float t=a*.82+sin(a*18.)*.07*a*(1.-a),C=cos(t),S=sin(t); vec2 q=p.xy-aC.yz; p.xy=aC.yz+vec2(q.x*C-q.y*S,q.x*S+q.y*C); n.xy=vec2(n.x*C-n.y*S,n.x*S+n.y*C); }
  else if(mo==3){ float d=p.x-aC.y; p.z+=sin(misc.x*4.6-d*11.)*.12*d*(.4+misc.y*.6); p.y-=d*d*.18; }
  else if(mo==4){ vec3 q=(p-aC.yzw)*(1.+.34*a); float t=-.16*a+sin(misc.x*1.7)*.03*a,C=cos(t),S=sin(t); q.yz=vec2(q.y*C-q.z*S,q.y*S+q.z*C); p=aC.yzw+q+vec3(0.,.02,.40)*a; }
  vL=p; vec4 w=uLm[c]*vec4(p,1.); vP=w.xyz; vN=mat3(uLm[c])*n; vM=aM; vC=ivec2(c,mo); gl_Position=VP*w; }`;
  // In production the season never changes, so omit unreachable seasonal and holiday find materials from laFS.
  const needMats =
    !PREVIEW && opts.season ? new Set([...(FIND_MATS[opts.season] || []), ...(FIND_MATS[opts.holiday] || [])]) : null;
  const findMatGlsl = [
    [[20], `else if(m==20){ c=P[11].rgb*(.90+.16*br); }`],
    [[21], `else if(m==21){ c=vec3(.80,.24,.03)*(.8+.4*br); }`],
    [[22], `else if(m==22){ c=mix(vec3(.66,.125,.008),vec3(.86,.235,.016),br)*(.86+.24*gr); sp=.14; }`],
    [
      [23],
      `else if(m==23){ float a0=smoothstep(0.,.05,act)*(1.-smoothstep(.90,1.,act)),g=max(night*.85*(1.-a0),smoothstep(vT,vT+.035,act)*(1.-smoothstep(.90,1.,act))*1.25)*(.86+.14*sin(misc.x*9.+vT*40.+sin(misc.x*5.3+vT*17.)*2.)); o=vec4(finish(mix(vec3(.030,.010,.004),vec3(2.1,1.05,.22),g),vP,1.),1.); return; }`,
    ],
    [[27], `else if(m==27){ c=mix(vec3(.030,.038,.055),vec3(.055,.068,.095),br); sp=.35; ro=24.; }`],
    [[28], `else if(m==28){ c=vec3(.86,.55,.10)*(.9+.2*br); }`],
    [[29], `else if(m==29){ c=vec3(.86,.80,.66)*(.90+.18*br); sp=.30; ro=48.; }`],
    [[30], `else if(m==30){ c=vec3(.88,.205,.010)*(.90+.18*br); sp=.10; }`],
    [[31], `else if(m==31){ c=vec3(.028,.046,.090)*(.80+.40*br); sp=.12; }`],
    [
      [32],
      `else if(m==32){ c=mix(vec3(.50,.335,.095),vec3(.70,.52,.18),texture(uPaint,vec2(vL.x*1.3+vL.z*.7,vL.y*5.)).g)*(.80+.36*gr); }`,
    ],
    [
      [33],
      `else if(m==33){ c=vec3(.52,.37,.205)*(.84+.32*br); vec2 q=fract(vL.xy*34.)-.5; c*=1.-.16*(1.-smoothstep(.3,1.,fwidth(vL.x)*34.))*step(.30,max(abs(q.x),abs(q.y))); }`,
    ],
    [
      [34],
      `else if(m==34){ vec2 q=abs(fract(u*4.)-.5)*2.; float fd=1.-smoothstep(.4,1.2,max(fwidth(u.x),fwidth(u.y))*4.),k=mix(.5,smoothstep(.35,.45,q.x)*.5+smoothstep(.35,.45,q.y)*.5,fd); c=mix(vec3(.46,.050,.028),vec3(.055,.028,.035),k*.85)*(.86+.28*br); c=mix(c,vec3(.72,.60,.40),fd*.55*max(step(.94,q.x),step(.94,q.y))); }`,
    ],
    [[36], `else if(m==36){ c=mix(vec3(.60,.65,.68),vec3(.050,.085,.130),smoothstep(-.42,.10,u.x))*(.88+.24*br); sp=.75; ro=52.; }`],
    [[37], `else if(m==37){ c=vec3(.90,.56,.075)*(.88+.24*br); }`],
    [
      [38],
      `else if(m==38){ float gn=texture(uPaint,vec2(u.x*.18,u.y*2.6)).g,k=smoothstep(0.,.10,act)*(1.-smoothstep(.86,1.,act)); c=vec3(.085,.055,.038)*(.6+.9*gn); float em=smoothstep(.50,.66,gr*.6+gn*.4+.06*sin(misc.x*2.3+vL.y*20.))*(.35+.65*night+1.6*k); vec3 l=light(c,N,vP,ao,.05)+vec3(1.5,.36,.05)*em; o=vec4(finish(l,vP,1.),1.); return; }`,
    ],
    [[40], `else if(m==40){ c=vec3(.42,.44,.46)*(.86+.24*br); sp=.6; }`],
    [[42], `else if(m==42){ c=vec3(.72,.095,.004)*(.92+.14*br); }`],
    [
      [45],
      `else if(m==45){ float y=vL.y,az=abs(vL.z),e=fwidth(vL.y)+.004; vec3 ink=mix(vec3(.026,.032,.048),vec3(.050,.062,.088),br),milk=vec3(.88,.86,.80)*(.94+.10*br);
    float front=vL.x-mix(.055,.012,smoothstep(.10,.42,y))-smoothstep(.50,.655,y)*.085; float bib=smoothstep(-e,e,front)*smoothstep(.030,.060,y)*(1.-smoothstep(.650-e,.655+e,y)); c=mix(ink,milk,bib);
    c=mix(c,mix(c,vec3(.93,.52,.075),.80),bib*smoothstep(.52,.645,y)); // a warm throat fading down the breast
    vec2 q=vec2((vL.x-.012)/.050,(y-.745)/.062); c=mix(c,vec3(.95,.56,.09),(1.-smoothstep(.75,1.05,length(q)))*smoothstep(.070,.082,az)); sp=.22; ro=26.; }`,
    ],
    [[43], `else if(m==43){ c=mix(vec3(.22,.50,.66),vec3(.42,.68,.80),smoothstep(.3,.7,gr*.6+br*.4))*(.90+.2*br); sp=.8; ro=44.; }`],
    [
      [46],
      `else if(m==46){ float tip=smoothstep(2.,6.,u.y); c=mix(vec3(.020,.062,.036),vec3(.055,.150,.072),tip*.7+br*.3)*(.80+.40*gr); c=mix(c,P[11].rgb*.95,smoothstep(.50,.72,gr*.45+tip*.55)*.62*step(.01,P[11].a)); }`,
    ],
    [
      [47, 50],
      `else if(m==47||m==50){ bool star=m==50; float a0=smoothstep(0.,.05,act)*(1.-smoothstep(.93,1.,act)),h=h21(vec2(floor(vT*3000.),5.)),q=mod(floor(vT*4000.+.5),5.),on1=smoothstep(vT,vT+.012,act)*(1.-smoothstep(.93,1.,act)); // glass by day; on after dark, or in turn once asked
    vec3 k=star||vC.x!=${LB + FIND['Christmas tree']}?vec3(1.,.74,.36):q<.5?vec3(1.,.78,.46):q<1.5?vec3(1.,.13,.07):q<2.5?vec3(.22,.42,1.):q<3.5?vec3(.22,.85,.28):vec3(1.,.50,.10); float g=max(night*.62*(1.-a0),on1*1.25)*(.90+.10*sin(misc.x*2.2+h*40.));
    c=star?vec3(.80,.52,.12):k*.42+.05; vec3 l=light(c,N,vP,ao,.05)*(1.-.7*min(g,1.)); o=vec4(finish(l+k*g*(star?1.5:2.1)+vec3(.35)*g,vP,1.),1.); return; }`,
    ],
    [
      [48],
      `else if(m==48){ float id=vM.x,h=h21(vec2(floor(id),2.)),s=.5+.5*sin(misc.x*(1.2+h*1.6)+h*40.),run=smoothstep(.08,.14,act)*(1.-smoothstep(.90,1.,act)); vec3 k=h<.55?vec3(1.,.74,.34):h<.82?vec3(1.,.92,.74):vec3(1.,.52,.42); // every facet glows at its own pace
    c=mix(vec3(.62,.30,.045),vec3(.92,.60,.17),h); vec3 l=light(c,N,vP,ao,.05),R=reflect(-V,N); l=l*.80+skyBase(normalize(vec3(R.x,abs(R.y),R.z)))*vec3(1.,.72,.30)*mix(.10,.34,h)+pow(max(0.,dot(R,sun.xyz)),24.)*sunCol.rgb*.8; float g=.03+.49*night+.95*run; o=vec4(finish(l*(1.-.5*min(1.,g))+k*g*(.45+.75*s),vP,1.),.6); return; }`,
    ],
    [
      [49],
      `else if(m==49){ c=vec3(.84,.87,.90)*(.93+.12*br); vec3 l=light(c,N,vP,ao,.05); l+=vec3(.34,.46,.48)*night*(.55+.55*smoothstep(-.1,1.1,vL.y))+vec3(.30,.62,.58)*night*pow(1.-max(0.,dot(N,V)),2.)*.8+hot*vec3(.10,.09,.07); o=vec4(finish(l,vP,1.),.10); return; }`,
    ],
    [[44], `else if(m==44){ c=vec3(.26,.024,.006)*(.92+.14*br); }`],
  ]
    .filter(([ids]) => !needMats || ids.some((id) => needMats.has(id)))
    .map(([, glsl]) => '  ' + glsl)
    .join('\n');
  const laFS =
      LIB +
      `uniform float uAct[${LN}]; uniform float uHot[${LN}]; uniform float uShow; uniform sampler2D uTitle; in vec3 vP; in vec3 vN; in vec4 vM; in vec3 vL; flat in ivec2 vC; flat in float vT; out vec4 o;
float ink(vec2 u, vec4 r){ return texture(uTitle,mix(r.xy,r.zw,clamp(u,0.,1.))).r; }
// What the projector shows. a<0, left alone after dark: a small loop of the railway at sunset. Opened: 3, 2, 1, then the title card
vec3 film(vec2 u, float a){
  float t=misc.x,gate=(h21(vec2(floor(t*12.),3.))-.5)*.004; u.y+=gate; vec2 q=vec2(u.x*1.778,u.y); vec3 c;
  if(a<0.){ float x=q.x,h=.40+.09*sin(x*3.1+1.)+.045*sin(x*8.3),h2=.27+.05*sin(x*4.7+2.6)+.02*sin(x*13.); c=mix(vec3(1.,.70,.36),vec3(.36,.46,.60),smoothstep(.28,1.,u.y)); c=mix(vec3(1.,.93,.70),c,smoothstep(.115,.13,length(q-vec2(1.26,.58)))); c=mix(c,vec3(.52,.36,.34),step(u.y,h)); c=mix(c,vec3(.24,.20,.24),step(u.y,h2));
    float s=q.x-mod(t*.16,2.9)+.75,y=u.y-.17,k=floor(s/.16),f=fract(s/.16)*.16; float car=step(-.01,s)*step(k,3.)*step(.012,f)*step(f,.148)*step(0.,y)*step(y,.085); float eng=step(.66,s)*step(s,.86)*step(0.,y)*step(y,s<.72?.12:.075)+step(.80,s)*step(s,.825)*step(0.,y)*step(y,.115); c=mix(c,vec3(.07,.06,.08),clamp(car+eng+step(u.y,.17),0.,1.)); }
  else if(a<.72){ float n=a/.24,k=min(2.,floor(n)),f=fract(n); vec2 p=q-vec2(.889,.5); float r=length(p),an=atan(p.x,p.y)/6.28318; an=an<0.?an+1.:an; c=vec3(.74,.68,.55); c=mix(c,c*.70,step(an,f)); float w=.006; c=mix(c,vec3(.10,.08,.07),max(max(step(abs(p.x),w*.6),step(abs(p.y),w*.6)),max(step(abs(r-.40),w),step(abs(r-.36),w)))); vec2 d=(p+vec2(.16,.24))/vec2(.32,.48); if(all(greaterThan(d,vec2(0.)))&&all(lessThan(d,vec2(1.)))) c=mix(c,vec3(.08,.06,.05),ink(vec2(d.x,1.-d.y),vec4(k/3.,.5625,(k+1.)/3.,1.))); }
  else { c=mix(vec3(.045,.040,.045),vec3(1.,.93,.78),ink(vec2(u.x,1.-u.y),vec4(0.,0.,1.,.5625))*smoothstep(.72,.90,a)); }
  c*=.92+.08*h21(vec2(floor(t*16.),7.)); c*=1.-.34*dot(u-.5,u-.5)*2.; float sc=step(.9975,h21(vec2(floor(u.x*260.),floor(t*9.)))); return c+sc*.10; }
void main(){ clipRefl(vP); vec3 N=normalize(vN),V=normalize(cam.xyz-vP); if(dot(N,V)<0.) N=-N; int m=int(vM.z+.5); vec2 u=vM.xy; float ao=vM.w,act=uAct[vC.x],hot=uHot[vC.x],br=tri(vC.x<${LB}?vP:vL,N,.42,1),gr=tri(vC.x<${LB}?vP:vL,N,1.3,0),night=smoothstep(.15,.7,max(misc.z,misc.w)); vec3 c; float sp=0.,ro=36.; vec2 hh;
  float lit=smoothstep(vT,vT+.22,act),on=max(night*.72,lit)+night*lit*.28;
  if(m==0){ vec2 s=vec2(u.x*(abs(vL.x)+abs(vL.z)>0.&&vC.x==0&&length(vL.xz)<2.01&&vL.y>.4&&vL.z<1.95?1.98:1.)/.115,u.y/.045); s.x+=mod(floor(s.y),2.)*.5; vec2 f=fract(s),fw=fwidth(s); float fade=1.-smoothstep(.25,.8,max(fw.x,fw.y)),j=smoothstep(0.,.10+fw.x,min(f.x,1.-f.x))*smoothstep(0.,.16+fw.y,min(f.y,1.-f.y)); float r=h21(floor(s)); c=mix(vec3(.245,.075,.045),vec3(.36,.125,.070),mix(.5,r,fade))*(.80+.40*br); c=mix(c,mix(vec3(.50,.40,.32),c,j),fade*.62); }
  else if(m==1){ c=vec3(.82,.785,.70)*(.88+.20*br); c*=mix(1.,.86,smoothstep(.5,.72,gr)); sp=.10; }
  else if(m==2){ c=vec3(.74,.72,.665)*(.86+.24*br); float seam=abs(fract(u.x*8.9)-.5)*2.; c*=1.-.16*smoothstep(.93,1.,seam)*(1.-smoothstep(.2,.7,fwidth(u.x*8.9))); c*=mix(.90,1.,smoothstep(.35,.7,texture(uPaint,vec2(u.x*.9,vP.y*.12)).g)); sp=.22; }
  else if(m==3){ vec2 f=abs(fract(u)-.5)*2.,fw=fwidth(u); float bar=max(smoothstep(.84-fw.x,.90,f.x),smoothstep(.86-fw.y,.91,f.y))*(1.-smoothstep(.4,1.2,max(fw.x,fw.y))*.7); vec3 R=reflect(-V,N); vec3 g=mix(vec3(.028,.040,.048),skyBase(normalize(vec3(R.x,abs(R.y),R.z)))*.42,.30+.45*pow(1.-max(0.,dot(N,V)),2.)); vec3 w=mix(vec3(1.,.60,.22),vec3(1.,.80,.46),br)*(1.15+.5*br); c=mix(g,vec3(.78,.74,.66),bar);
    vec3 l=light(c,N,vP,ao,.05)*(bar>.5?1.:.35)+g*(1.-bar)*.9; l=mix(l,w*mix(1.,.30,bar),on*(.86+.14*sin(vT*40.+misc.x*.7))); l+=hot*vec3(.10,.07,.035); o=vec4(finish(l,vP,1.),1.); return; }
  else if(m==4){ float gn=texture(uPaint,vec2(u.x*.18,u.y*2.6+vL.x*.4)).g; c=mix(P[27].rgb,vec3(.20,.105,.055),.55)*(.62+.85*gn); }
  else if(m==5){ float row=u.y/.075,f=fract(row),w=fwidth(row); float cx=u.x/.09+floor(row)*.5; float r=h21(vec2(floor(cx),floor(row))),fd=1.-smoothstep(.3,.9,w); c=mix(vec3(.040,.095,.075),vec3(.070,.145,.110),mix(.5,r,fd))*(.84+.35*br); c*=mix(1.,mix(.50,1.,smoothstep(0.,.35,f)),fd); }
  else if(m==6){ c=vec3(.50,.068,.035)*(.84+.32*br); sp=.16; }
  else if(m==7){ c=vec3(.035,.042,.046); sp=.45; }
  else if(m==8){ vec3 w=mix(vec3(.74,.69,.55),vec3(1.9,1.35,.72),on); o=vec4(aerial(tone(w*(1.+hot*.3)),vP,.5),1.); return; }
  else if(m==9){ float pk=(abs(N.y)>.5?u.x:u.y)/.062,f=fract(pk),w=fwidth(pk); c=vec3(.70,.575,.375)*(.86+.24*br); c*=mix(1.,mix(.62,1.,smoothstep(0.,.16+w,f)),1.-smoothstep(.3,.9,w)); }
  else if(m==10){ N=relief(vP,N,vec3(.5),.30,hh); vec2 s=vec2(u.x/.42,u.y/.19); s.x+=mod(floor(s.y),2.)*.5; vec2 f=fract(s),fw=fwidth(s); float j=smoothstep(0.,.035+fw.x,min(f.x,1.-f.x))*smoothstep(0.,.07+fw.y,min(f.y,1.-f.y)); c=mix(P[13].rgb,P[12].rgb,.62+.35*h21(floor(s)))*(.82+.34*br); c*=mix(1.,mix(.62,1.,j),1.-smoothstep(.3,.9,max(fw.x,fw.y))); c=mix(c,P[0].rgb*.6,smoothstep(.55,.75,gr)*.30*step(vL.y,.3)); }
  else if(m==11){ c=vec3(1.12,1.08,.98); float y=u.y,x=u.x; float ln=0.; if(y>.86&&y<.92&&x>.10&&x<.56) ln=1.; else if(y<.80&&y>.08){ float r=floor((.80-y)/.045),f=fract((.80-y)/.045); float hd=step(mod(r,5.),.5); ln=step(.35,f)*step(f,hd>.5?.85:.68)*step(.10,x)*step(x,hd>.5?.40:.80+.10*h21(vec2(r,3.)))*(hd>.5?.95:.55); } c=mix(c,vec3(.07,.09,.12),ln*.86); }
  else if(m==12){ c=(vC.x==0?vec3(.62,.58,.49):vC.x==2?vec3(.36,.05,.03):vec3(.050,.115,.090))*(.84+.30*br); sp=.15; }
  else if(m==16){ float back=step(dot(vN,V),0.),k=max(night,uShow)*(1.-back); c=vec3(.80,.77,.69)*(.92+.12*br); float on=uShow*(1.-back); vec3 l=mix(light(c,N,vP,ao,.05)*(1.-k*.75),c*ambSky.rgb*.16,on); /* once the film runs, tree shadows no longer cut across it */ vec3 f=vec3(0.); if(uShow<1.&&night>0.) f=film(u,-1.)*night*(1.-uShow); if(uShow>0.) f+=film(u,act)*uShow; l+=f*f*(1.-back)*mix(1.1,1.5,night)+hot*vec3(.10,.07,.035)*(1.-k); o=vec4(finish(l,vP,1.),1.); return; }
  else if(m==17){ c=vec3(.42,.050,.035)*(.80+.40*br); }
  else if(m==18){ vec2 s=vec2(u.x/.17,u.y/.078); s.x+=mod(floor(s.y),2.)*.5; vec2 f=fract(s),fw=fwidth(s); float fd=1.-smoothstep(.3,.9,max(fw.x,fw.y)),j=smoothstep(0.,.05+fw.x,min(f.x,1.-f.x))*smoothstep(0.,.10+fw.y,min(f.y,1.-f.y)),r=h21(floor(s)); c=mix(vec3(.30,.165,.115),vec3(.43,.27,.195),mix(.5,r,fd))*(.80+.36*br); c=mix(c,mix(vec3(.23,.185,.15),c,j),fd*.75); c*=mix(.86,1.,smoothstep(.30,.62,gr)); }
  else if(m==19){ float x=u.x/.46,f=fract(x),w=fwidth(x),fd=1.-smoothstep(.3,.9,w); c=mix(vec3(.40,.37,.315),vec3(.51,.48,.415),mix(.5,h21(vec2(floor(x),3.)),fd))*(.82+.32*br); c*=mix(1.,mix(.60,1.,smoothstep(0.,.02+w,min(f,1.-f))),fd); c*=mix(.88,1.,smoothstep(.32,.6,gr)); }
${findMatGlsl}
  else if(m==13){ c=mix(vec3(.66,.10,.010),vec3(.74,.15,.015),br); }
  else if(m==14){ float k=smoothstep(0.,.5,act); c=vec3(.02); vec3 w=mix(vec3(1.5,.86,.36),vec3(.62,.27,.10),length(u-vec2(.5,.45))*1.3); o=vec4(finish(mix(vec3(.012,.010,.008),w,k),vP,1.),1.); return; }
  else { float r=length(u); bool uva=vC.x==0; c=uva?vec3(.035,.040,.050):vec3(.86,.83,.74); vec3 ink=uva?vec3(.86,.84,.78):vec3(.03,.035,.04); float a=atan(u.x,u.y),tk=abs(fract(a/6.28318*12.+.5)-.5)*2.; c=mix(c,ink,step(.74,r)*step(r,.92)*step(tk,.22)); vec2 h=vec2(sin(5.1),cos(5.1)),q=vec2(sin(1.05),cos(1.05)); float dh=dot(u,h),dq=dot(u,q); c=mix(c,ink,max(step(0.,dh)*step(dh,.46)*step(length(u-h*dh),.055),step(0.,dq)*step(dq,.70)*step(length(u-q*dq),.04))); c=mix(c,vec3(1.2,.95,.60),night*(uva?.10:.55)); }
  if(m!=11&&m!=15&&m!=13&&vC.x<6&&P[11].a>.01){ float roof=m==5||m==2?1.:0.; c=mix(c,P[11].rgb*(.92+.12*br),snowOn(vP.y+3.,smoothstep(mix(.70,.30,roof),mix(.92,.62,roof),normalize(vN).y+(br-.5)*.4))*mix(.86,.94,roof)*smoothstep(.45,.75,ao+.1)); }
  bool fd6=vC.x>=${LB}; if(!fd6) c*=mix(.72,1.,smoothstep(-.1,.4,vL.y)); vec3 l=light(c,N,vP,ao*mix(.75,1.,smoothstep(-.6,.6,N.y+.4)),.04);
  if(m==1||m==2) l+=c*mix(ambSky.rgb,vec3(dot(ambSky.rgb,vec3(.33))),.5)*.60*smoothstep(-.15,-.85,N.y)*ao; // white trim lights its own undersides, so they do not take the green of the lawn
  // lamplight washing up the walls after dark, and a warm lift when pointed at
  float up=max(misc.z,misc.w*.6); l+=c*vec3(1.,.62,.30)*up*(fd6?.16:(.62*exp(-max(vL.y,0.)*.75)+.07)*(vC.x==2?.5:1.)*(1.+act*.8)); l+=c*vec3(1.,.70,.38)*(hot*.34+(fd6?0.:act*.10*(1.-misc.z)));
  if(sp>0.){ vec3 H=normalize(V+sun.xyz); l+=(sunCol.rgb*pow(max(0.,dot(N,H)),ro)*.55+ambSky.rgb*.30*pow(1.-max(0.,dot(N,V)),3.))*sp*ao; }
  o=vec4(finish(l,vP,vP.z<-45.?.42:1.),fd6?.10:.22); }`,
    laP = prog(laVS, laFS, 'landmark');
  const laD = prog(
    laVS,
    HEAD + `in vec3 vP; in vec3 vN; in vec4 vM; in vec3 vL; flat in ivec2 vC; flat in float vT; void main(){}`,
    'landmarkDepth',
  );
  // Finds: rigid parts placed by finds-v8.js, painted by the same brush. A season arrives by growing them out of their own spot
  const fiVS = `layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec4 aM; layout(location=3) in vec4 aC; uniform mat4 uPt[${MESH_CONST.MAX_FIND_PARTS}]; uniform vec4 uAnchor; uniform vec3 uPull; uniform int uFind; out vec3 vP; out vec3 vN; out vec4 vM; out vec3 vL; flat out ivec2 vC; flat out float vT;
void main(){ int p=int(aC.x); float pf=aC.x-float(p); mat4 m=uPt[p]; if(pf>.001) m=m*(1.-pf)+uPt[p+1]*pf; vec3 w=(m*vec4(aP,1.)).xyz+uPull*aC.z; if(aC.w>0.){ w.x+=sin(misc.x*4.2-aC.w*5.)*.13*aC.w; w.z+=cos(misc.x*3.3-aC.w*4.)*.14*aC.w; } w=uAnchor.xyz+(w-uAnchor.xyz)*uAnchor.w; vP=w; vN=mat3(m)*aN; vM=aM; vL=aP; vC=ivec2(${LB}+uFind,0); vT=aC.y; gl_Position=VP*vec4(w,1.); }`;
  const fiP = prog(fiVS, laFS, 'find'),
    fiD = prog(
      fiVS,
      HEAD + `in vec3 vP; in vec3 vN; in vec4 vM; in vec3 vL; flat in ivec2 vC; flat in float vT; void main(){}`,
      'findDepth',
    );
  /* Light that stops where it lands. Each lamp has its own depth map, drawn from where the lamp stands: the lighthouse once
     (four quarter-turns side by side, with the moving train in a second copy), the engine's lamp every frame. Beams fade out against whatever is in front of them. */
  const SEE =
    LIB +
    `uniform highp sampler2D uCpD; uniform vec2 uZ,uRes; uniform sampler2DShadow uShL,uShH,uShM; uniform mat4 uLh[4]; uniform mat4 uHl; uniform vec3 uAt,uHp;
float lz(float z){ return uZ.y/(z*2.-1.+uZ.x); }
float soft(float k){ return clamp((lz(textureLod(uCpD,gl_FragCoord.xy/uRes,0.).r)-lz(gl_FragCoord.z))/k,0.,1.); }
float seeL(vec3 p){ vec3 r=p-uAt; int f=abs(r.x)>abs(r.z)?(r.x>0.?0:1):(r.z>0.?2:3); vec4 h=uLh[f]*vec4(uAt+r*(1.-.22/length(r)),1.); vec3 s=h.xyz/h.w*.5+.5; if(s.y<.01||s.y>.99) return 0.; float v=0.; for(int i=0;i<4;i++){ vec3 q=vec3((clamp(s.x+PD[i*2].x*.004,.003,.997)+float(f))*.25,s.y+PD[i*2].y*.010,s.z); v+=min(texture(uShL,q),texture(uShM,q)); } return v*.25; }
float seeH(vec3 p){ vec3 r=p-uHp; vec4 h=uHl*vec4(uHp+r*(1.-.10/length(r)),1.); if(h.w<.2) return 1.; vec3 s=h.xyz/h.w*.5+.5; if(any(lessThan(s.xy,vec2(.01)))||any(greaterThan(s.xy,vec2(.99)))) return 0.; float v=0.; for(int i=0;i<4;i++) v+=texture(uShH,vec3(s.xy+PD[i*2]*.006,s.z)); return v*.25; }
`;
  // The pools those beams leave on rock, trees and masonry, plus the glow off the cinema screen
  const glP = lazy(
    `layout(location=0) in vec2 a; out vec2 v; void main(){ v=a; gl_Position=vec4(a,0.,1.); }`,
    SEE +
      `uniform sampler2D uCpy; uniform vec4 uOn; uniform vec3 uHd,uSp,uSn; uniform float uAng; in vec2 v; out vec4 o;
void main(){ float z=textureLod(uCpD,v*.5+.5,0.).r; if(z>.99995) discard; vec3 p=cam.xyz+(fwd.xyz+rgt.xyz*v.x*cam.w+upv.xyz*v.y*upv.w)*lz(z); vec3 L=vec3(0.),N=normalize(cross(dFdx(p),dFdy(p))); if(dot(N,cam.xyz-p)<0.) N=-N;
  if(uOn.x>0.){ vec3 r=p-uAt,d=vec3(sin(uAng),0.,cos(uAng)); float u=dot(r,d),q=length(r-d*u); u=abs(u); float w=mix(.2,2.3,u/17.); float k=smoothstep(w,w*.25,q)*smoothstep(.8,1.6,u)*smoothstep(26.,12.,u); if(k>.002) L+=vec3(1.,.84,.55)*k*uOn.x*(.35+.65*abs(dot(N,r)/length(r)))*seeL(p); }
  if(uOn.y>0.){ vec3 r=p-uHp; float u=dot(r,uHd),q=length(r-uHd*u),w=.12+u*.24; float k=step(0.,u)*smoothstep(w,w*.2,q)*smoothstep(11.,3.,u); if(k>.002) L+=vec3(1.,.82,.50)*k*uOn.y*(.35+.65*abs(dot(N,r)/length(r)))*seeH(p); }
  if(uOn.z>0.){ vec3 r=p-uSp; float q=dot(r,r); if(q<30.){ float f=max(0.,dot(r,uSn)/sqrt(q)); L+=mix(vec3(1.,.74,.48),vec3(1.,.92,.78),uOn.w)*uOn.z*sqrt(f)*max(0.,-dot(N,r)/sqrt(q)*.8+.2)/(1.+q*.55)*smoothstep(30.,16.,q)*step(.03,f); } }
  if(max(L.r,L.g)<.004) discard; vec3 c=textureLod(uCpy,v*.5+.5,0.).rgb; o=vec4((c+.035)*L*smoothstep(-.1,.4,p.y),0.); }`,
    'lightPools',
    !!opts.night,
  );
  // The lighthouse beam: crossed fans, additive
  const lbP = lazy(
    `layout(location=0) in vec3 aP; layout(location=1) in vec2 aU; uniform vec3 uAt; uniform float uAng; out vec2 v; out vec3 vP; void main(){ v=aU; float c=cos(uAng),s=sin(uAng); vec3 p=vec3(aP.x*c+aP.z*s,aP.y,-aP.x*s+aP.z*c); vP=uAt+p; gl_Position=VP*vec4(vP,1.); }`,
    SEE +
      `in vec2 v; in vec3 vP; out vec4 o; uniform float uOn; void main(){ float e=1.-abs(v.y*2.-1.); float a=pow(1.-v.x,1.5)*smoothstep(0.,.75,e)*(.75+.5*texture(uPaint,vP.xz*.05+misc.x*.01).b)*uOn; a*=smoothstep(-.2,.5,vP.y)*soft(.7); if(a<.002) discard; a*=v.x<.05?1.:seeL(vP); o=vec4(vec3(1.,.87,.60)*a,a); }`,
    'lighthouse',
    !!opts.night,
  );

  const lmVS = `layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec2 aS; out vec3 vP; out vec3 vN; out vec4 vM; out vec3 vO; uniform vec4 uFlop; uniform vec3 uLmBox; void main(){ vO=aP; vP=aP; vN=aN; vM=vec4(aS,0.,1.); if(uFlop.w>0.){ float C=cos(uFlop.x),S=sin(uFlop.x); vec2 h=uLmBox.xy,q=aP.xy-h; q=vec2(q.x*C+q.y*S,-q.x*S+q.y*C); vP.xy=h+q; float b=uLmBox.z; vP.y+=uFlop.y; vP.y=b+(vP.y-b)*uFlop.z; vP.x=h.x+(vP.x-h.x)*(2.-uFlop.z); vN.xy=vec2(aN.x*C+aN.y*S,-aN.x*S+aN.y*C); } gl_Position=VP*vec4(vP,1.); }`; // uFlop: April Fools: turn, lift, squash
  const lmP = prog(
    lmVS,
    LIB +
      `
in vec3 vP; in vec3 vN; in vec4 vM; in vec3 vO; out vec4 o; uniform float uGlow; uniform vec4 uRun; uniform vec4 uLmRun; uniform vec2 uLmRun2; // head of the running light, its strength, how lit the letters stay, how far the stone dims
void main(){ clipRefl(vP); vec3 N=normalize(vN); float br=tri(vO,N,.30,1),gr=tri(vO,N,1.1,0),vn=tri(vO,N,.13,2); vec3 c=P[21].rgb*(.90+.18*br); float vein=smoothstep(.035,.0,abs(vn-.5+(br-.5)*.12)); c=mix(c,P[12].rgb,vein*.20);
  float y=vP.y-uLmRun2.y; c*=mix(.70,1.,smoothstep(-.05,.75,y+(br-.5)*.7)); c=mix(c,P[0].rgb*.7,smoothstep(.62,.0,y+(gr-.5)*.9)*.40*step(.0,.5-abs(N.y)+.6)); vec2 hh; N=relief(vP,N,vec3(.5),.16,hh);
  float ao=mix(.55,1.,smoothstep(0.,1.6,y)); vec3 l=light(c,N,vP,ao,.05); float nt=max(misc.z,misc.w*.6); l+=c*vec3(1.,.66,.34)*nt*(.85*exp(-y*.55)+.10)*(.6+.4*max(0.,N.z));
  l*=1.+uGlow*.14;
  if(uRun.w>0.){ int k=int(vM.x+.5); float D=k==0?vM.y*uLmRun.x:k==1?uLmRun.y+vM.y*uLmRun.z:uLmRun.w+vM.y*uLmRun2.x,b=uRun.x-D; // how long ago the head passed here
    float past=smoothstep(-5.,5.,b),head=exp(-b*b/300.)*uRun.y,tail=past*mix(exp(-max(b,0.)/95.),1.,.70)*uRun.z,bleed=exp(min(b,0.)/16.)*(1.-past)*uRun.y;
    l*=1.-uRun.w*.60; vec3 R=P[29].rgb; float body=clamp(tail+bleed*.55,0.,1.)*(.86+.28*br); l=mix(l,R*1.05,body*.96); l=mix(l,R*.8+vec3(1.9,1.75,1.5),clamp(head,0.,1.)); }
  o=vec4(finish(l,vP,.85),.35); }`,
    'lm',
  );
  // Opening: blank paper with the mark on it. The flat letters turn to stone first, all together and before they show a side, then the world washes in around them.
  const paperP = lazy(
    `layout(location=0) in vec2 a; out vec2 v; void main(){ v=a*.5+.5; gl_Position=vec4(a,0.,1.); }`,
    `#version 300 es
precision highp float; in vec2 v; out vec4 o; uniform sampler2D uMark,uPaint; uniform vec4 uWash; uniform vec4 uCen; uniform vec3 uInk,uPaper; uniform float uWarm; // uWash: stone, wash radius, css width, css height; uCen: logo centre and width, film amount
${FILM_CURVE}void main(){ vec2 p=vec2(v.x,1.-v.y)*uWash.zw; float R=uWash.y,n=(texture(uPaint,p/760.).b-.5)*1.5+(texture(uPaint,p/330.).b-.5)*.55+(texture(uPaint,p/120.).b-.5)*.16;
  float e=R-length((p-uCen.xy)*vec2(1.,1.2))+n*(70.+max(R,0.)*.42),dry=1.-smoothstep(-10.,40.,e); // pigment gathers where the wet edge stops
  float edge=smoothstep(-34.,-2.,e)*dry; vec3 paper=uPaper*(1.-edge*(.09+.16*max(0.,n)));
  vec4 k=textureLod(uMark,v,0.); float m=min(1.,k.a/.35); vec3 stone=k.rgb/max(m,.001); stone=mix(stone,film(stone,uWarm),uCen.w);
  o=vec4(mix(paper,mix(uInk,stone,uWash.x),m)*dry,dry); }`,
    'paper',
    !!opts.intro,
  );
  // What the season puts in the air. Each speck keeps its own place in the world and wraps round the edges of a box: a wide one over
  // the island and a small dense one in front of the camera, so close views are not empty. Fireflies stay where they were hatched.
  const airP = prog(
    `layout(location=0) in vec2 a; layout(location=1) in vec4 iS; layout(location=2) in vec3 iF; uniform vec4 uAir; uniform vec3 uCtr,uNear; out vec2 v; out float vA; flat out vec3 vC;
vec3 airTone(vec3 c){ c=max(vec3(0.),c); c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14); return pow(clamp(c,0.,1.),vec3(1./2.2)); }
vec3 airFog(vec3 c, vec3 p){ vec3 vv=p-cam.xyz; float dd=length(vv); vv/=dd; float g=pow(max(0.,dot(normalize(vec3(vv.x,0.,vv.z)),normalize(vec3(glow.w,0.,misc2.w)))),6.);
  vec3 h=mix(skyHor.rgb,skyMid.rgb,.45)+glow.rgb*g*.16; float f=1.-exp(-max(0.,min(dd,150.)-18.)*misc2.y*(.45+.75*exp(-max(0.,p.y)*.10))); return mix(c,h,clamp(f*.6,0.,1.)); }
void main(){ int k=int(uAir.x+.5); float t=misc.x; vec3 p; float sz,al=1.; vec2 q=a;
  if(k==1){ p=iF+vec3(sin(t*.5+iS.x*40.),sin(t*.7+iS.y*40.)*.5,cos(t*.43+iS.z*40.))*.45; float b=sin(t*(1.1+iS.w)+iS.x*60.); al=smoothstep(.1,.9,b); sz=.21; }
  else { bool near=iS.w<.42; vec3 B=near?vec3(17.,11.,17.):vec3(72.,24.,66.),c=near?uNear:uCtr; float r=fract(iS.w*17.3),f=k==3?.62+.5*r:k==2?.55+.35*r:.36+.25*r,w=k==3?.22:k==2?.65:.5;
    p=iS.xyz*B+vec3(t*w*(.7+.6*r)+sin(t*(.6+r)+iS.x*50.)*(k==3?.25:.55),-t*f,t*w*.35+cos(t*(.5+r)+iS.z*50.)*(k==3?.2:.45)); p=mod(p-c+B*.5,B)-B*.5; vec3 e=smoothstep(vec3(1.),vec3(.78),abs(p)/(B*.5)); al=e.x*e.y*e.z; p+=c; al*=smoothstep(-.1,.3,p.y); sz=k==3?mix(.050,.022,near?1.:0.)*(.7+.7*r):mix(.105,.048,near?1.:0.)*(.75+.5*r);
    if(k!=3){ float an=iS.x*6.28+t*(.6+r)*(r>.5?1.:-1.); q.y*=mix(.18,.62,abs(cos(t*(1.4+r*1.6)+iS.y*20.))); q=vec2(q.x*cos(an)-q.y*sin(an),q.x*sin(an)+q.y*cos(an)); } }
  float d=length(p-cam.xyz); sz=max(sz,d*(k==1?.0046:.00105)); al*=smoothstep(.9,2.4,d)*uAir.y; p+=(rgt.xyz*q.x+upv.xyz*q.y)*sz; vec4 g=VP*vec4(p,1.); al*=1.-.85*smoothstep(.60,.76,g.y/max(g.w,.01)); /* thin out behind the header text */ v=a; vA=al;
  if(al<.004){ vC=vec3(0.); gl_Position=vec4(2.,2.,2.,1.); return; }
  float h=fract(iS.w*29.7); vec3 col=k==3?P[11].rgb*1.15:k==0?mix(P[6].rgb,vec3(.95,.80,.86),h):h<.34?P[4].rgb:h<.68?P[5].rgb:P[6].rgb;
  vC=k==1?vec3(1.,.86,.34):airFog(airTone(col*(sunCol.rgb*.42+ambSky.rgb*.95)),p); gl_Position=g; }`,
    HEAD +
      `in vec2 v; in float vA; flat in vec3 vC; uniform vec4 uAir; out vec4 o;
void main(){ float r2=dot(v,v); if(r2>1.) discard; float r=sqrt(r2); int k=int(uAir.x+.5); if(k==1){ float g=pow(1.-r,2.6)+smoothstep(.22,.08,r); o=vec4(vC*g*vA*.95,0.); return; }
  float m=k==3?smoothstep(1.,.35,r):smoothstep(1.,.75,r); o=vec4(vC,m*vA*(k==3?.92:.95)); }`,
    'air',
  );
  const lmD = prog(lmVS, HEAD + `in vec3 vP; in vec3 vN; in vec4 vM; in vec3 vO; void main(){}`, 'lmDepth');

  // Foliage + rocks share one instanced program
  const vegVS = `layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec4 aM; layout(location=3) in vec4 iP; layout(location=4) in vec2 iR; out vec3 vP; out vec3 vN; out vec4 vM; out float vR; uniform float uHt;
void main(){ float c=cos(iR.x),s=sin(iR.x); vec3 p=aP; float w=aM.z>.5&&aM.z<1.5?1.:0.; if(aM.z>1.5) p*=vec3(1.,.72+.5*fract(iR.y*7.),.8+.5*fract(iR.y*13.)); else p.xz*=.86+.3*fract(iR.y*17.);
  float sw=(sin(misc.x*1.25+iP.x*.45+iP.z*.3)+.5*sin(misc.x*2.7+iP.x*1.3+aP.x*5.))*.016*misc.y*aP.y*aP.y*w; p=vec3(p.x*c-p.z*s,p.y,p.x*s+p.z*c); p.x+=sw; vec3 q=iP.xyz+p*iP.w; vP=q; vN=vec3(aN.x*c-aN.z*s,aN.y,aN.x*s+aN.z*c); vM=aM; vR=iR.y; gl_Position=VP*vec4(q,1.); }`;
  const GONE = `bool gone(vec3 n, float k){ if(k<.5||k>1.5||P[4].a<.01) return false; vec2 q=floor(n.xz*31.+.5); return fract(sin(dot(q,vec2(12.99,78.23)))*4375.5)<P[4].a*.74; }\n`; // broadleaf trees shed whole sprays, so shadows and depth agree
  const vegP = prog(
    vegVS,
    LIB +
      GONE +
      `uniform sampler2D uLeaf; uniform float uKind;
in vec3 vP; in vec3 vN; in vec4 vM; in float vR; out vec4 o;
void main(){ clipRefl(vP); vec3 N=normalize(vN),c; float ao=vM.w,wr=.35;
  if(vM.z<.5){ c=mix(P[10].rgb*.55,P[27].rgb*.62,P[4].a); c=mix(c,P[11].rgb,snowOn(vP.y+3.,smoothstep(.15,.7,N.y))*.9); wr=.05; }
  else if(vM.z>1.5){ float br=tri(vP,N,.45,1),cr=tri(vP,N,.8,2); c=mix(P[8].rgb,P[7].rgb,br*.95+(vR-.5)*.35); c*=mix(.72,1.,smoothstep(.0,.10,abs(cr-.5))); c=mix(c,P[0].rgb*.75,smoothstep(.55,.9,N.y+(br-.5)*.6)*.55*step(.5,vP.y)); c*=vP.y<0.?mix(.5,.85,smoothstep(.0,-.4,vP.y)):mix(.5,1.,smoothstep(.0,.35,vP.y)); vec3 N1=N; if(misc2.x<.5){ vec2 hh; N=relief(vP,N,vec3(.4),.9,hh); c*=.75+.5*hh.x; } float sn=snowOn(vP.y+2.,smoothstep(.35,.7,N1.y+(br-.5)*.4))*smoothstep(.15,.5,vP.y); c=mix(c,P[11].rgb*(.92+.12*br),sn); wr=0.; }
  else { vec4 t=texture(uLeaf,vM.xy); if(t.a<.42||gone(vN,uKind)) discard; float n=texture(uPaint,vP.xz*.045+.3).b; float v=fract(vR*31.7);
    if(uKind<.5){ c=mix(P[2].rgb,P[3].rgb,clamp(v*.75+(n-.5)*1.4,0.,1.)); } else { float s=clamp(vR+(n-.5)*2.1,0.,.999); float th=1.-P[6].a; c=s<th*.6?mix(P[4].rgb,P[5].rgb,v):s<th?P[5].rgb*(.85+.3*v):P[6].rgb*(.85+.3*v); if(uKind>1.5){ c=mix(c,P[0].rgb,.5); c=mix(c,P[17].rgb,step(1.-.20*P[17].a,t.g)*step(1.-.55*P[17].a,v)); } }
    c*=.48+.86*t.r; c*=mix(.66,1.12,ao); float hold=uKind<.5?smoothstep(.62,.98,t.r*.62+ao*.42)*.78:uKind<1.5?.62:.88*smoothstep(.25,.6,ao); c=mix(c,P[11].rgb*(.80+.25*t.r),snowOn(vP.y+(n-.5)*3.+2.,hold)*smoothstep(.1,.5,vP.y)); }
  float sh; vec3 l=light(c,N,vP,ao*.92,wr,sh); if(vM.z>.5&&vM.z<1.5){ vec3 V=normalize(vP-cam.xyz); float tr=pow(max(0.,dot(V,sun.xyz)),3.)*.45+.06; l+=c*c*1.4*sunCol.rgb*tr*ao*(sh>=0.?sh:misc2.x>.5?0.:shadowAt(vP,N*2.)); }
  o=vec4(finish(l,vP,1.),1.); }`,
    'veg',
  );
  const vegD = prog(
    vegVS,
    HEAD +
      GONE +
      `uniform sampler2D uLeaf; uniform float uKind; in vec3 vP; in vec3 vN; in vec4 vM; in float vR; void main(){ if(vM.z>.5&&vM.z<1.5&&(texture(uLeaf,vM.xy).a<.42||gone(vN,uKind))) discard; }`,
    'vegDepth',
  );

  const trVS = `layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec4 aM; layout(location=3) in vec4 aC; uniform mat4 uCar[7]; uniform float uDist; uniform float uHov; out vec3 vP; out vec3 vN; out vec4 vM; out vec3 vL; flat out int vC;
void main(){ vec3 p=aP,n=aN; int c=int(aC.x+.5); if(aC.w>0.){ float t=-uDist*aC.w,C=cos(t),S=sin(t); vec2 q=p.xy-aC.yz; p.xy=aC.yz+vec2(q.x*C-q.y*S,q.x*S+q.y*C); n.xy=vec2(n.x*C-n.y*S,n.x*S+n.y*C); } else if(aC.w<0.){ float t=-uDist*${(1 / MESH_CONST.DR).toFixed(4)}+(aC.z>0.?1.5708:0.); p.x+=cos(t)*-aC.w; p.y+=sin(t)*-aC.w*aC.y; }
  vL=p; vec4 w=uCar[c]*vec4(p,1.); vP=w.xyz; vN=mat3(uCar[c])*n; vM=aM; vC=c; gl_Position=VP*w; }`;
  const trP = prog(
    trVS,
    LIB +
      LAMPS +
      `uniform float uHov; in vec3 vP; in vec3 vN; in vec4 vM; in vec3 vL; flat in int vC; out vec4 o;
uniform vec4 uPp[4]; uniform vec4 uPd[4]; uniform vec4 uTun[2];
void main(){ clipRefl(vP); vec3 N=normalize(vN),V=normalize(cam.xyz-vP); int m=int(vM.z+.5); vec2 u=vM.xy; float ao=vM.w; float br=texture(uPaint,vL.xy*.5+vL.z*.3+float(vC)*.17).g,gr=texture(uPaint,(vL.xy+vL.zz)*1.6).b; vec3 c; float ro=.5,sp=.12,me=0.; vec3 liv=vC<5?P[22+vC].rgb:P[18].rgb; bool side=abs(vN.y)<.6;
  if(m==0){ float pk=u.x/.118; float f=fract(pk),w=fwidth(pk); float gv=smoothstep(0.,.10+w,f)*smoothstep(1.,.90-w,f); float r=h21(vec2(floor(pk),float(vC))); c=liv*(.84+.30*r)*(.84+.30*br); c*=mix(1.,mix(.52,1.,gv),1.-smoothstep(.3,.9,w)); }
  else if(m==12){ c=liv*(.90+.20*br); sp=.30; ro=.35; float rv=length(fract(u/.13)-.5); if(vC<5) c*=1.-.25*smoothstep(.16,.10,rv)*(1.-smoothstep(.2,.6,fwidth(u.x/.13))); }
  else if(m==1){ c=vec3(.028,.032,.038)*(.8+.5*br); sp=.30; ro=.4; } else if(m==2){ c=vec3(.40,.42,.44); me=1.; sp=.8; ro=.3; } else if(m==3){ c=vec3(.72,.46,.16); me=1.; sp=.9; ro=.25; }
  else if(m==4){ c=P[20].rgb*(.80+.38*br); c=mix(c,P[11].rgb*(.92+.12*br),P[11].a*smoothstep(.62,.88,N.y+(br-.5)*.5)*smoothstep(.36,.52,gr*.5+br*.5)*.9); } else if(m==5){ c=P[27].rgb*(.7+.8*texture(uPaint,vec2(u.x*.1,u.y*2.)).g); } else if(m==7){ c=P[19].rgb*(.9+.2*br); sp=.25; }
  else if(m==8){ c=mix(P[28].rgb,liv*.10,.6)*(.92+.16*br); sp=.22; ro=.35; } else if(m==9){ c=P[9].rgb*.92*(.88+.24*br); } else if(m==10){ c=vec3(.016)*(1.+gr); sp=.10; ro=.35; N=normalize(N+(vec3(gr,br,1.-gr)-.5)*.9); }
  else c=vec3(.05,.07,.08);
  float nt=smoothstep(.15,.7,max(misc.z,misc.w));
  // soot, dust and rim shading give each panel weight
  float yy=vL.y; ao*=mix(.42,1.,smoothstep(.05,.72,yy)); if(m!=8&&m!=6&&m!=11) c=mix(c,P[10].rgb*.55,smoothstep(.95,.35,yy+(br-.5)*.5)*.30*(1.-me)); 
  float sh; vec3 l=light(c*(1.-me*.45),N,vP,ao,.0,sh); vec3 H=normalize(V+sun.xyz); float nv=max(0.,dot(N,V)); sh=max(sh,0.); vec3 F=mix(vec3(1.),c*1.5,me); l+=F*sunCol.rgb*sp*pow(max(0.,dot(N,H)),mix(140.,16.,ro))*1.3*sh; vec3 rf=reflect(-V,N); l+=F*mix(ambGnd.rgb,ambSky.rgb*1.5,smoothstep(-.15,.35,rf.y))*(sp*.45+pow(1.-nv,4.)*mix(.12,.4,me+sp*.5))*ao;
  l+=c*lamps(vP,N);
  float tk=1.; for(int i=0;i<2;i++){ vec3 q=vP-uPp[i*2].xyz; float a=dot(q,uPd[i*2].xyz); vec3 q2=vP-uPp[i*2+1].xyz; float b=dot(q2,uPd[i*2+1].xyz); if(a>0.&&b>0.&&length(q)<14.&&length(q2)<14.) tk=min(tk,max(exp(-min(a,b)*.7),.03)); } l*=tk;
  if(m==6){ l+=mix(vec3(0.),vec3(1.5,.92,.38),nt)*(.8+.3*br); } if(m==11) l+=mix(vec3(.75,.7,.55)*sunCol.rgb*.2,vec3(5.,4.,2.4),nt);
  if(uHov>-.5&&vC==int(uHov+.5)) l=l*1.20+c*.10+pow(1.-nv,3.)*.22;
  o=vec4(finish(l,vP,.8*tk+.0),.0); }`,
    'train',
  );
  const trD = prog(trVS, HEAD + `in vec3 vP; in vec3 vN; in vec4 vM; in vec3 vL; flat in int vC; void main(){}`, 'trainDepth');
  // The ghost train: the real one's shape, seen through, with its edges catching their own cold light
  const ghP = lazy(
    trVS,
    LIB +
      `in vec3 vP; in vec3 vN; in vec4 vM; in vec3 vL; flat in int vC; out vec4 o; uniform float uOn; void main(){ vec3 N=normalize(vN),V=normalize(cam.xyz-vP); float rim=pow(1.-abs(dot(N,V)),1.7),n=texture(uPaint,vec2(vP.x*.16+misc.x*.05,vP.y*.30-misc.x*.11)).b,m=smoothstep(.02,.55,vL.y+(n-.5)*.7);
  float a=(.17+.62*rim+.20*smoothstep(.45,.75,n))*m*uOn; vec3 c=mix(vec3(.20,.62,.60),vec3(.80,1.,.95),clamp(rim*1.1+(n-.5)*.7,0.,1.)); o=vec4(c,clamp(a,0.,.86)); }`,
    'ghost',
  );

  const loVS = `layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec4 aM; uniform mat4 uCar[7]; uniform float uStop; out vec3 vP; out vec3 vN; out vec4 vM; void main(){ int s=int(aM.w+.5),c=s<5?s:s==5?6:5; vec3 p=aP; if(s>5) p.xy=vec2(0.,.95)+(p.xy-vec2(0.,.95))*(s==6?1.-smoothstep(0.,.5,uStop):smoothstep(.5,1.,uStop)); /* pause shrinks away, play grows in */ vec4 w=uCar[c]*vec4(p,1.); vP=w.xyz; vN=mat3(uCar[c])*aN; vM=vec4(aM.xyz,float(c)); gl_Position=VP*w; }`;
  const loP = lazy(
    loVS,
    LIB +
      `uniform sampler2D uLogo; uniform float uHov; in vec3 vP; in vec3 vN; in vec4 vM; out vec4 o;
void main(){ clipRefl(vP); vec4 t=texture(uLogo,vM.xy); if(vM.z<.5&&t.a<.5) discard; vec3 k=t.rgb/max(t.a,.02); vec3 c=pow(clamp(k,0.,1.),vec3(2.2)); if(vM.z>.5) c=mix(c*.42,P[28].rgb,.25); vec3 N=normalize(vN),V=normalize(cam.xyz-vP); vec3 l=light(c,N,vP,1.,.25); l+=c*.10; l+=sunCol.rgb*.10*pow(max(0.,dot(N,normalize(V+sun.xyz))),60.); l+=c*misc.z*.42; if(uHov>-.5&&int(uHov+.5)==int(vM.w+.5)) l*=1.22; o=vec4(finish(l,vP,.6),.0); }`,
    'logo',
  );

  // Water looks through to the real sea bed: refracted copy of the scene, absorbed by true depth, lit by caustics
  const waP = prog(
    `layout(location=0) in vec3 aP; out vec3 vP; void main(){ vP=aP; gl_Position=VP*vec4(aP,1.); }`,
    LIB +
      `uniform sampler2D uRefl,uHgt,uCpy; uniform highp sampler2D uCpD; uniform float uTar; uniform vec2 uRes,uZ; uniform vec3 uGl; uniform vec4 uWk; uniform float uWa; in vec3 vP; out vec4 o;
float hgt(vec2 x){ vec2 u=(x+${WORLD_CONST.HALF.toFixed(1)})/${WORLD_CONST.SIZE.toFixed(1)}; if(any(lessThan(u,vec2(0.)))||any(greaterThan(u,vec2(1.)))) return -4.2; return textureLod(uHgt,u*${((WORLD_CONST.N - 1) / WORLD_CONST.N).toFixed(6)}+${(0.5 / WORLD_CONST.N).toFixed(6)},0.).r; }
float lz(float z){ return uZ.y/(z*2.-1.+uZ.x); }
float web(vec2 p){ float t=misc.x; float a=1.-abs(textureLod(uPaint,p*.19+vec2(t*.013,t*.008),0.).b*2.-1.),b=1.-abs(textureLod(uPaint,mat2(.8,.6,-.6,.8)*p*.23-vec2(t*.011,-t*.009),0.).b*2.-1.); return pow(min(a,b),7.); }
const vec2 FC=vec2(${WORLD_CONST.FALL.x.toFixed(2)},${(WORLD_CONST.FALL.z0 + 1.0).toFixed(2)});
void main(){ vec3 V=cam.xyz-vP; float D=length(V); V/=D; float t=misc.x; vec2 x=vP.xz; bool tarn=uTar>.5; float dep=max(0.,vP.y-hgt(x));
  // surface slope from layers turned against each other, so no repeat shows
  vec2 xa=mat2(.82,.57,-.57,.82)*x,xb=mat2(.31,-.95,.95,.31)*x,xc=mat2(-.66,.75,-.75,-.66)*x; float fd=exp(-D*.011),far=smoothstep(60.,260.,D);
  vec2 a=mix(texture(uPaint,xa*.029+vec2(t*.0045,t*.002)).bg,texture(uPaint,xb*.0067+vec2(t*.001,0.)).bg,far*.75)-.5; a+=(texture(uPaint,xc*.0113+vec2(-t*.0016,t*.001)).gb-.5)*.6;
  vec2 b=texture(uPaint,xb*.103+vec2(-t*.007,t*.009)).ab-.5,c=texture(uPaint,xc*.31+vec2(t*.016,-t*.012)).ba-.5; float calm=smoothstep(.05,1.6,dep)*.7+.3;
  vec2 nn=(a*mix(.50,.26,far)+b*.50*fd+c*.42*fd*fd)*calm; if(tarn) nn*=.42;
  vec2 pd=(x-FC)*vec2(.85,1.); float pr=length(pd),ring=tarn?0.:exp(-pr*.62)*smoothstep(5.5,1.,pr);
  float mxy=max(abs(x.x),abs(x.y)),open=tarn?0.:mxy>=36.?1.:max(smoothstep(17.,33.,length((x-vec2(0.,-1.))*vec2(.92,1.02))+(texture(uPaint,x*.0125+.37).b-.5)*17.+(texture(uPaint,x*.041).a-.5)*5.),smoothstep(30.,36.,mxy));
  bool nearFoam=tarn||dep<3.5||pr<5.5||uWa>0.;
  float n1=nearFoam?texture(uPaint,x*.42+vec2(t*.01,0.)).a:0.;
  // plunge pool: rings and churn thrown out from the foot of the fall
  if(ring>0.) nn+=pd/max(pr,.1)*cos(pr*7.-t*5.2+n1*4.)*ring*.55;
  // the creature parts the water: rings from the neck and a long wake behind it
  float wkF=0.,wkN=0.; if(uWa>0.&&!tarn){ vec2 r=x-uWk.xy; if(dot(r,r)<150.){ vec2 l=vec2(dot(r,uWk.zw),dot(r,vec2(-uWk.w,uWk.z))); vec2 e=l-vec2(1.25,0.); float el=length(e),bk=max(0.,-e.x),arm=abs(abs(l.y)-.30-bk*.30),fade=exp(-bk*.24)*step(0.,-e.x+.4);
    float rg=exp(-el*.62)*cos(el*8.-t*5.); vec2 sd=vec2(uWk.z*0.-uWk.w,uWk.z)*sign(l.y); nn+=uWa*(r-uWk.zw*1.25)/max(el,.2)*rg*.34+uWa*sd*fade*exp(-arm*arm*9.)*cos((abs(l.y)-bk*.30)*9.)*.55; wkN=uWa*exp(-pow(length(l*vec2(.27,.62)+vec2(.25,0.)),2.)*1.1); wkF=uWa*(fade*smoothstep(.20,.03,arm)*.62+smoothstep(.62,.95,cos(el*8.-t*5.+n1*3.))*exp(-el*1.05)*.7); } }
  vec3 N=normalize(vec3(nn.x*.62,1.,nn.y*.62)); float cs=max(.02,dot(N,V)); float fr=clamp(.022+.90*pow(1.-cs,4.4),0.,.90);
  // what lies underneath, bent by the surface (skipped in open deep sea where seabed transmission is zero)
  vec2 px=gl_FragCoord.xy/uRes; float sh=shadowAt(vP,vec3(0.,1.,0.)),cl=cloudSh(x);
  vec3 col; float dv=dep;
  if(open>=.999&&uWa<=0.){
    vec3 body=P[15].rgb*(.88+.45*(a.x+b.y*.6));
    col=aerial(tone(body*(sunCol.rgb*.40*mix(.35,1.,sh*cl)+ambSky.rgb*.80)),vP,.9);
  } else {
    float w0=lz(gl_FragCoord.z),s1=lz(textureLod(uCpD,px,0.).r); float d0=max(0.,(s1/w0-1.)*D*V.y); vec2 q=px+nn*vec2(.10,.13)*clamp(d0,0.,1.)*clamp(16./D,.12,1.); float s2=lz(textureLod(uCpD,q,0.).r); if(s2>w0*1.0004) s1=s2; else q=px;
    dv=max(0.,(s1/w0-1.)*D*V.y); float bend=sqrt(1.-(1.-V.y*V.y)*.5625),path=dv*(.55+.55/bend)+open*open*26.*smoothstep(.1,1.4,dep); vec3 bp=cam.xyz+(vP-cam.xyz)*(s1/w0);
    vec3 bed=pow(textureLod(uCpy,q,0.).rgb,vec3(2.2)); bed*=1.+web(bp.xz+bp.y*.3)*2.4*exp(-dv*.42)*smoothstep(.05,.5,dv)*min(1.,dot(sunCol.rgb,vec3(.5)))*mix(.15,1.,sh);
    vec3 tint=P[14].rgb/max(P[14].r,max(P[14].g,P[14].b)); vec3 sigma=(.10-log(max(tint,vec3(.05)))*.26)*(tarn?1.25:1.); vec3 T=exp(-path*sigma)*(1.-smoothstep(.7,1.,open));
    vec3 body=mix(P[14].rgb,P[15].rgb,1.-exp(-path*(tarn?.55:.30))); body*=.88+.45*(a.x+b.y*.6); vec3 bl=pow(aerial(tone(body*(sunCol.rgb*.40*mix(.35,1.,sh*cl)+ambSky.rgb*.80)),vP,.9),vec3(2.2));
    col=pow(mix(bl,bed,T),vec3(1./2.2));
  }
  // mirror: planar for the sea, a short march through the scene for the lake
  vec3 R=reflect(-V,N); vec3 sk=skyBase(normalize(vec3(R.x,max(.02,R.y),R.z))); float skin=smoothstep(.0,.12,dv); vec3 rf;
  if(tarn){ rf=sk; vec3 rr=normalize(vec3(R.x,max(.04,R.y),R.z)),p=vP; float st=.22; for(int i=0;i<24;i++){ p+=rr*st; st*=1.14; vec4 h=VP*vec4(p,1.); vec2 u=h.xy/h.w*.5+.5; if(any(lessThan(u,vec2(0.)))||any(greaterThan(u,vec2(1.)))) break; float sd=lz(textureLod(uCpD,u,0.).r),gap=lz(h.z/h.w*.5+.5)-sd; if(gap>0.&&gap<st*2.+.5){ rf=textureLod(uCpy,u,0.).rgb; break; } } fr=clamp(fr*1.25+.03,0.,.9); }
  else { vec2 s=px+nn*vec2(.040,.075)*(.35+.65*fd); rf=mix(texture(uRefl,clamp(s,.002,.998)).rgb,sk,.10); }
  col=mix(col,rf,fr*skin);
  // sun or moon glitter in broken dabs
  float f2=smoothstep(38.,105.,D),gf=mix(.5,.12,f2); vec3 GN=normalize(vec3(nn.x*.9+c.x*gf,1.,nn.y*.9+c.y*gf)); float g=pow(max(0.,dot(reflect(-V,GN),uGl)),90.); vec2 hv=normalize(-V.xz),hl=normalize(uGl.xz); float colm=pow(max(0.,dot(hv,hl)),26.);
  if(g>.02&&colm>.01){
    float dab=mix(texture(uPaint,xa*vec2(.55,.9)+nn*.6+vec2(t*.02,0.)).a*.5+texture(uPaint,xb*1.37-t*.03).g*.3+texture(uPaint,xc*.23+t*.006).a*.2,texture(uPaint,xb*vec2(.043,.067)+nn*.3+t*.003).b*.5+texture(uPaint,xc*.0291-t*.002).b*.5,f2);
    col=mix(col,min(vec3(1.),glow.rgb*1.06+.04),smoothstep(.02,.6,g)*colm*smoothstep(.47,.66,dab+colm*.05)*mix(.62,.46,misc.z)*mix(.35,1.,sh)*(tarn?.35:1.));
  }
  // foam: lapping lines and surf on the shore, churn under the fall, drawn-out threads at the lip
  if(nearFoam){
    float n2=texture(uPaint,x*.9-t*.012).g,n3=texture(uPaint,x*1.9+vec2(-t*.05,t*.07)).b;
    float lp=dep*5.2+t*.85*misc.y+(n1-.5)*5.; float lap=smoothstep(.80,.97,sin(lp))*exp(-dep*1.7)*smoothstep(.40,.58,n1); float edge=smoothstep(.20,.03,dep+(n2-.5)*.22); float fm=clamp(edge*.88+lap*.62,0.,1.);
    if(tarn){ float lip=length((x-vec2(FC.x,FC.y-1.05))*vec2(1.5,.8)); fm=fm*.16+smoothstep(1.5,.1,lip)*smoothstep(.50,.66,texture(uPaint,vec2(x.x*.9,x.y*.16-t*.12)).a)*.22; }
    else { float churn=smoothstep(1.75,.35,pr+(n1-.5)*1.7); fm=max(fm,churn*smoothstep(.30,.56,n3*.6+n2*.4+churn*.16)); fm=max(fm,smoothstep(.55,.95,sin(pr*7.-t*5.2+n1*4.))*ring*smoothstep(.42,.6,n2)*1.1); }
    if(wkN>.01) fm=max(fm,max(wkF*smoothstep(.40,.60,n3*.55+n2*.45),smoothstep(.15,.02,dv+(n3-.40)*.34)*smoothstep(.05,.4,wkN)*.75)); // broken foam along the wake, and a collar where it breaks the surface
    vec3 fo=aerial(tone(P[16].rgb*(sunCol.rgb*.55*mix(.4,1.,sh)+ambSky.rgb*.9)),vP,.9); col=mix(col,fo,clamp(fm,0.,.96));
  }
  if(tarn&&P[11].a>.01){ // the lake freezes over, except where it runs to the lip
    float open2=length((x-vec2(FC.x,FC.y-1.3))*vec2(1.,.8)),k1=abs(texture(uPaint,x*.23).b-.5),k2=abs(texture(uPaint,x*.41+.3).a-.5); float ck=max(smoothstep(.014,.0,k1),smoothstep(.010,.0,k2)*.7),dust=smoothstep(.42,.62,texture(uPaint,x*.16+.7).b*.6+n1*.4);
    vec3 ia=mix(mix(P[14].rgb,P[11].rgb,.62),P[11].rgb,max(ck*.8,dust)); vec3 ice=aerial(tone(ia*(sunCol.rgb*.55*mix(.35,1.,sh)+ambSky.rgb*.9)),vP,.9); ice=mix(ice,rf,fr*.45*(1.-dust)); col=mix(col,ice,smoothstep(.35,.9,P[11].a)*smoothstep(1.0,2.0,open2+(n1-.5)*1.1)); }
  col+=(texture(uPaint,gl_FragCoord.xy/256.).r-.5)*mix(.03,.016,misc.z);
  if(!tarn) col=mix(col,mix(skyHor.rgb,skyMid.rgb,.25),smoothstep(5.4,7.9,log(length(x)))*.94); o=vec4(col,1.); }`,
    'water',
  );

  // The creature: sweeps its tail, sways its neck, and can turn its head toward the viewer
  const nsP = lazy(
    `layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec4 aM; layout(location=3) in vec4 aC; uniform vec4 uAtB,uPose; out vec3 vP; out vec3 vN; out vec4 vM; out vec3 vL;
void main(){ vec3 p=aP,n=aN; float t=misc.x; vL=aP; float a=uPose.w*1.05*aC.z,C=cos(a),S=sin(a); vec2 q=p.xy-vec2(1.42,2.); p.xy=vec2(1.42,2.)+vec2(q.x*C-q.y*S,q.x*S+q.y*C); n.xy=vec2(n.x*C-n.y*S,n.x*S+n.y*C); /* uPose.w: neck stretched out ahead for swimming under water, face kept level */
  a=uPose.y*aC.z;C=cos(a); S=sin(a); q=vec2(p.x-1.42,p.z); p.x=1.42+q.x*C-q.y*S; p.z=q.x*S+q.y*C; n.xz=vec2(n.x*C-n.z*S,n.x*S+n.z*C);
  a=(sin(t*.9)*.055+sin(t*.37)*.03-uPose.w*1.30)*aC.y; C=cos(a); S=sin(a); q=p.xy-vec2(1.,-.4); p.xy=vec2(1.,-.4)+vec2(q.x*C-q.y*S,q.x*S+q.y*C); n.xy=vec2(n.x*C-n.y*S,n.x*S+n.y*C); float w=aC.x*aC.x*.35+aC.x*.65; p.z+=sin(aP.x*1.05+t*1.35)*.62*w; p.y+=abs(aC.w)*sin(t*1.35+aP.x)*.26+sin(t*1.1)*.045+sin(t*.8+1.)*.03*aP.x*.4-uPose.x; /* tail sweeps side to side, body only bobs */
  p*=1.12; vec2 d=uAtB.zw; vP=vec3(uAtB.x+p.x*d.x-p.z*d.y,p.y,uAtB.y+p.x*d.y+p.z*d.x); vN=vec3(n.x*d.x-n.z*d.y,n.y,n.x*d.y+n.z*d.x); vM=aM; gl_Position=VP*vec4(vP,1.); }`,
    LIB +
      `uniform vec4 uPose; uniform float uFade; uniform vec2 uZ; uniform sampler2D uCpy; uniform highp sampler2D uCpD; in vec3 vP; in vec3 vN; in vec4 vM; in vec3 vL; out vec4 o;
float lz(float z){ return uZ.y/(z*2.-1.+uZ.x); }
// Out of the murk: colour and depth both slide from what lies behind to the animal, so the water over it never jumps
void emerge(vec4 c){ gl_FragDepth=gl_FragCoord.z; o=c; if(uFade<1.){ ivec2 q=ivec2(gl_FragCoord.xy); vec4 b=texelFetch(uCpy,q,0); float w=lz(gl_FragCoord.z),dn=max(.02,(cam.y-vP.y)/max(w,.01)),far=min(lz(texelFetch(uCpD,q,0).r),(cam.y+4.4)/dn); o=mix(b,c,uFade); gl_FragDepth=(uZ.y/mix(max(far,w),w,uFade)-uZ.x)*.5+.5; } }
void main(){ clipRefl(vP); vec3 N=normalize(vN),V=normalize(cam.xyz-vP); int m=int(vM.z+.5); float br=tri(vL,vec3(.3,.3,.9),.55,1),gr=tri(vL,vec3(.3,.3,.9),1.7,2); vec3 c; float sp=.34,ro=34.; float shut=uPose.z;
  vec3 back=mix(vec3(.075,.150,.040),vec3(.135,.240,.060),br),belly=vec3(.60,.55,.28)*(.85+.3*br);
  if(m==0||(m==1&&vM.x>1.-2.2*shut)||((m==2&&vL.x<2.5||m==4)&&shut>.5)){ float b=m==0?vM.x:.6; c=mix(back,belly,smoothstep(-.28,-.72,b+(gr-.5)*.35)); c=mix(c,vec3(.24,.40,.10),smoothstep(.60,.72,texture(uPaint,vec2(vL.x*.55+vL.y*.5,b*.32+vL.y*.2)).b)*.75*smoothstep(-.1,.3,b)); c*=.86+.28*gr;
    if(m==0&&vL.x>2.10&&vL.y>1.8){ float my=vL.y-(2.085-(vL.x-2.16)*.09+.075*smoothstep(2.34,2.10,vL.x)); c*=1.-.78*smoothstep(.022,.008,abs(my))*step(.02,abs(vL.z)+step(2.7,vL.x)); } } // a long mild mouth
  else if(m==1){ c=vec3(.95,.90,.66); sp=1.; ro=120.; } else if(m==4){ emerge(vec4(vec3(.98,.97,.92),.0)); return; } else if(m==2){ c=vec3(.012,.014,.016); sp=1.4; ro=150.; } else c=mix(vec3(.50,.42,.20),vec3(.62,.54,.30),br);
  float line=smoothstep(.30,.0,vP.y+(gr-.5)*.10); c*=mix(1.,.62,line); float sh; vec3 l=light(c,N,vP,mix(.62,1.,smoothstep(-.7,.6,N.y))*mix(.75,1.,smoothstep(-.1,.7,vP.y)),.22,sh);
  float nv=max(0.,dot(N,V)); sh=max(sh,0.); vec3 H=normalize(V+sun.xyz),R=reflect(-V,N); l+=sunCol.rgb*pow(max(0.,dot(N,H)),ro)*sp*sh*.8+skyBase(normalize(vec3(R.x,abs(R.y),R.z)))*(.035+.30*pow(1.-nv,3.5))*mix(.9,1.6,misc.z); // wet all over
  l+=c*vec3(.55,.75,1.)*misc.z*(m==1?.30:.11); // moonlight bounced off the water picks it out after dark
  emerge(vec4(finish(l,vP,1.),.3)); }`,
    'creature',
  );

  // Waterfall: strands stretched by fall time, glassy at the lip, breaking to white as they drop
  const faP = prog(
    `layout(location=0) in vec3 aP; layout(location=1) in vec4 aU; out vec3 vP; out vec4 vU; void main(){ vP=aP; vU=aU; gl_Position=VP*vec4(aP,1.); }`,
    LIB +
      `in vec3 vP; in vec4 vU; out vec4 o; uniform float uGush;
float strands(float x,float p,float s){ return texture(uPaint,vec2(x*.62+s*.37,p*.20+s*.21)).b*.40+texture(uPaint,vec2(x*1.9+s*.61,p*.34)).a*.34+texture(uPaint,vec2(x*4.6+s*.13,p*.55)).r*.26; }
void main(){ clipRefl(vP); float t=misc.x,L=vU.z,q=vU.w,p=vU.y-t*.62,x=vP.x-${WORLD_CONST.FALL.x.toFixed(2)}+sin(vU.y*3.+L*2.)*.05; float n=strands(x,p,L+1.),nx=strands(x+.035,p,L+1.); float surge=(texture(uPaint,vec2(x*.34+L*.4,p*.42)).b-.5)*1.7;
  float e=min(vU.x,1.-vU.x)*2.; float edge=smoothstep(0.,.55,e+(n-.5)*1.1); float cut=(L<.5?.47:L<1.5?.43:.50)-uGush*.07; float a=smoothstep(cut-.05,cut+.10,n+surge*.22+(edge-1.)*.30+q*.03);
  float white=smoothstep(.44,.58,n+surge*.2+q*.16); float lip=1.-smoothstep(.04,.34,vU.y); a=mix(a,edge*.55,smoothstep(.10,-.05,vU.y)*step(L,1.5)); if(L>1.5) a*=smoothstep(.0,.18,q); a*=1.-smoothstep(.55,1.,-vU.y/.42); 
  vec3 N=normalize(vec3((n-nx)*5.+(vU.x-.5)*.7,.35,1.)); float sh=mix(.42,1.,shadowAt(vP,vec3(0.,.3,1.))); vec3 glass=mix(P[14].rgb,P[15].rgb,.35)*.9,foam=P[16].rgb; vec3 c=mix(glass,foam,white*(1.-lip*.92)); c*=mix(.74,1.08,smoothstep(.38,.62,nx));
  vec3 l=c*(sunCol.rgb*(.16+.42*max(0.,dot(N,sun.xyz)))*sh+mix(ambGnd.rgb,ambSky.rgb,.78)*1.22); o=vec4(finish(l,vP,1.),clamp(a*mix(.80,.96,white),0.,1.)); }`,
    'fall',
  );

  const puP = prog(
    `layout(location=0) in vec2 a; layout(location=1) in vec4 iP; layout(location=2) in vec4 iL; out vec2 v; out vec4 vL; out vec3 vP; flat out float vR; void main(){ vR=iP.w; float r=iL.y*6.28+iL.x*1.3; vec2 q=vec2(a.x*cos(r)-a.y*sin(r),a.x*sin(r)+a.y*cos(r)); vP=iP.xyz+(rgt.xyz*a.x+upv.xyz*a.y)*iP.w; v=a; vL=iL; gl_Position=VP*vec4(vP,1.); }`,
    SEE +
      `in vec2 v; in vec4 vL; in vec3 vP; flat in float vR; out vec4 o; void main(){ float r=length(v); if(r>1.) discard; float n=texture(uPaint,v*.30+vL.y*3.7+vL.x*.10).b*.65+texture(uPaint,v*.8+vL.y*7.).a*.35; float d=(1.-r*r)-(1.-n)*1.05+.30; float al=smoothstep(.0,.55,d)*vL.z*soft(vR*.9+.01); if(al<.004) discard; vec3 N=normalize(rgt.xyz*v.x+upv.xyz*(v.y+(n-.5))-fwd.xyz*sqrt(max(0.,1.-r*r))); vec3 c=vL.w>1.5?mix(vec3(.94,.94,.95),vec3(.17,.21,.29),vL.w-2.)*mix(vec3(.50,.57,.70),vec3(1.08),smoothstep(-.75,.55,N.y+(n-.5)*.5)):vL.w>.5?P[16].rgb:vec3(.80,.79,.78); vec3 l=c*(sunCol.rgb*(.30+.42*max(0.,dot(N,sun.xyz)))+mix(ambGnd.rgb,ambSky.rgb,N.y*.5+.5)*1.1); o=vec4(aerial(tone(l),vP,.8),al); }`,
    'puff',
  );
  // Loose strokes laid over the scene: shadows under things that move, the plane's trail, rain, the rainbow, flames. aU: across, along, strength, kind
  const fxP = prog(
    `layout(location=0) in vec3 aP; layout(location=1) in vec4 aU; out vec3 vP; out vec4 vU; void main(){ vP=aP; vU=aU; gl_Position=VP*vec4(aP,1.); }`,
    SEE +
      `in vec3 vP; in vec4 vU; out vec4 o; const vec3 GLOW[${GLOW.length}]=vec3[](${GLOW.map((c) => `vec3(${c.map((v) => v.toFixed(3)).join()})`).join()});
void main(){ int k=int(vU.w+.5); vec2 u=vU.xy; float a=vU.z,t=misc.x; vec3 c;
  if(k==0){ float d=length(u); a*=(1.-smoothstep(.15,1.,d))*mix(.62,.40,misc.z); c=mix(vec3(.10,.13,.22),vec3(.02,.03,.08),misc.z); }
  else if(k==1){ float n=texture(uPaint,vec2(u.y*.9,u.x*.12+.3)).b; a*=(1.-u.x*u.x)*smoothstep(.25,.75,n+.22)*soft(.5); c=aerial(tone(P[16].rgb*(sunCol.rgb*.62+ambSky.rgb*1.15)),vP,.6); }
  else if(k==2){ float x=u.x,n=texture(uPaint,vec2(u.y*2.2,x*.35)).b,e=smoothstep(0.,.20,x)*smoothstep(1.,.76,x); vec3 h=clamp(abs(fract(vec3(1.,2./3.,1./3.)+x*.78)*6.-3.)-1.,0.,1.); c=mix(vec3(.96),h*vec3(.96,.82,.94)+.10,.56); c=mix(c,skyMid.rgb,.16); a*=e*(.72+.6*(n-.5))*mix(.60,.28,misc.z)*soft(2.5)*smoothstep(0.,.10,u.y)*smoothstep(1.,.90,u.y); }
  else if(k==3){ a*=(1.-u.x*u.x)*smoothstep(0.,.3,u.y)*smoothstep(1.,.8,u.y)*.62; c=mix(vec3(.30,.42,.57),vec3(.50,.60,.80),misc.z); }
  else if(k==4){ float n=texture(uPaint,vec2(u.x*.16+vU.z*.7,u.y*.34-t*.95)).b*.65+texture(uPaint,vec2(u.x*.4+.3,u.y*.8-t*1.7)).a*.35; float w=(1.-u.y)*(.35+1.5*u.y)*1.25,d=1.-abs(u.x+(n-.5)*.9*u.y)/max(.02,w); float b=smoothstep(0.,.42,d+(n-.52)*1.5-u.y*.25); a=b*smoothstep(.02,.10,u.y)*min(1.,vU.z*1.3); float h=clamp(d*.75+(n-.5)*.9+.28-u.y*.55,0.,1.); c=mix(vec3(.86,.16,.03),vec3(1.,.55,.08),smoothstep(.05,.42,h)); c=mix(c,vec3(1.,.90,.52),smoothstep(.45,.85,h)); }
  else if(k>=16){ float d=length(u); vec3 g=GLOW[k-16]; float core=smoothstep(.30,.12,d); a*=core+exp(-d*d*6.)*(1.-smoothstep(.7,1.,d))*.62; o=vec4(mix(g,vec3(1.,.97,.90),core*.34)*a,min(1.,a*.75)); if(a<.004) discard; return; }
  else if(k>=6){ float e=1.-abs(u.x),y=u.y*.5+.5,hd=smoothstep(.70,1.,y); a*=smoothstep(0.,.9,e)*pow(y,1.3)*(1.-smoothstep(.96,1.,y)*.6); o=vec4(mix(GLOW[k-6]*1.15,vec3(1.,.98,.94),hd*.42*e)*a,a*.85); if(a<.004) discard; return; } // a spark: bright at the head, thinning out behind
  else { float d=length(u); a*=exp(-d*d*3.2)*(1.-smoothstep(.8,1.,d)); c=vec3(1.,.50,.14); }
  if(a<.004) discard; o=vec4(c,a); }`,
    'strokes',
  );
  const beP = lazy(
    `layout(location=0) in vec3 aP; layout(location=1) in vec2 aU; uniform mat4 uM; out vec2 v; out vec3 vP; void main(){ v=aU; vec4 w=uM*vec4(aP,1.); vP=w.xyz; gl_Position=VP*w; }`,
    SEE +
      `in vec2 v; in vec3 vP; out vec4 o; uniform float uOn,uFilm; void main(){ float a; if(uFilm>.5) a=(1.-.72*v.x)*uOn*(.7+.6*texture(uPaint,vP.xy*.22+vec2(misc.x*.02,0.)).b)*(.90+.10*h21(vec2(floor(misc.x*16.),7.)))*soft(.12); else { a=pow(1.-v.x,1.8)*(1.-smoothstep(.1,1.,abs(v.y*2.-1.)))*uOn*.34*soft(.45); if(a<.002) discard; a*=v.x<.04?1.:seeH(vP); } o=vec4(vec3(1.,.84,.52)*a,a); }`,
    'beam',
    !!opts.night,
  );
  const biP = prog(
    `layout(location=0) in vec3 aP; layout(location=1) in vec4 iB; uniform float uFlee; void main(){ float t=misc.x*iB.z+iB.w*6.28; float beat=max(uFlee,smoothstep(-.15,.65,sin(misc.x*.7+iB.w*20.))),ax=abs(aP.x),ph=misc.x*6.2+iB.w*40.; vec3 p=aP; p.y+=ax*(.20+sin(ph)*.52*beat)+max(0.,ax-.36)*(-.34+sin(ph-1.05)*.50*beat)-sin(ph)*.05*beat; p.y+=aP.x*.22; float c=cos(t),s=sin(t); vec3 q=vec3(p.x*c+p.z*s,p.y,-p.x*s+p.z*c); float R=iB.x*(1.+uFlee*(.22+.26*fract(iB.w*7.3))); vec3 o=vec3(sin(t)*R-4.,iB.y+sin(t*1.7)*.8+uFlee*(1.2+2.2*fract(iB.w*13.7)),cos(t)*R*.8-6.); gl_Position=VP*vec4(o+vec3(q.z,q.y,-q.x)*1.,1.); }`,
    HEAD + `out vec4 o; uniform float uOn; void main(){ o=vec4(mix(P[13].rgb*.5,skyMid.rgb,.35),uOn); }`,
    'bird',
  );
  const applyLook = createPost(
    gl,
    (vs, fs, label, sync) => (sync ? settle(prog(vs, fs, label, false, false)) : prog(vs, fs, label)),
    () => draw(quadV),
    (...a) => unit(...a),
    (...a) => makeTarget(...a),
    (...a) => sizeTarget(...a),
    lite,
    opts.film !== false,
  );

  /* ---------- GPU-generated procedural textures: compiled in parallel with allP, drawn once linked ---------- */
  const GEN_VS = `#version 300 es\nlayout(location=0) in vec2 a; void main(){ gl_Position=vec4(a,0.,1.); }`;
  const paintGenP = prog(
    GEN_VS,
    `#version 300 es
precision highp float; precision highp int; out vec4 o;
float h3(int x,int y,int s){ uint n=uint(x&255)*374761393u+uint(y&255)*668265263u+uint(s)*1442695041u; n=(n^(n>>13u))*1274126177u; return float(n^(n>>16u))/4294967295.; }
float vn(float x,float y,int px,int py,int s){ int ix=int(floor(x)),iy=int(floor(y)); float fx=x-float(ix),fy=y-float(iy); float ux=fx*fx*(3.-2.*fx),uy=fy*fy*(3.-2.*fy);
  int x0=ix%px,x1=(x0+1)%px,y0=iy%py,y1=(y0+1)%py; float a=h3(x0,y0,s),b=h3(x1,y0,s),c=h3(x0,y1,s),d=h3(x1,y1,s); return a+(b-a)*ux+(c+(d-c)*ux-(a+(b-a)*ux))*uy; }
float fbm(float u,float v,int fx,int fy,int oc,int s){ float q=0.,a=.5,n=0.; for(int k=0;k<5;k++){ if(k>=oc) break; q+=a*vn(u*float(fx),v*float(fy),fx,fy,s+k*31); n+=a; a*=.5; fx*=2; fy*=2; } return q/n; }
void main(){ float u=floor(gl_FragCoord.x)/256.,v=floor(gl_FragCoord.y)/256.;
  o=vec4(fbm(u,v,40,40,2,11), clamp((fbm(fract(u+v*.25),v,6,32,3,137)*.6+fbm(u,v,16,16,3,211)*.4-.5)*1.5+.5,0.,1.), clamp((fbm(u,v,5,5,5,307)-.5)*1.45+.5,0.,1.), clamp((fbm(u,v,14,14,4,419)-.5)*1.5+.5,0.,1.)); }`,
    'paintTex',
    true,
  );
  const rockGenP1 = prog(
    GEN_VS,
    `#version 300 es
precision highp float; precision highp int; uniform sampler2D uT; out vec4 o;
float rdT(int i){ i&=4095; return texelFetch(uT,ivec2(i&63,i>>6),0).r; }
float vn(float x,float y,int p,int s){ int ix=int(floor(x)),iy=int(floor(y)); float fx=x-float(ix),fy=y-float(iy);
  float ux=fx*fx*fx*(fx*(fx*6.-15.)+10.),uy=fy*fy*fy*(fy*(fy*6.-15.)+10.); int x0=ix%p,x1=(ix+1)%p,y0=iy%p,y1=(iy+1)%p;
  float a=rdT((x0*73+y0*179+s*53)*31),b=rdT((x1*73+y0*179+s*53)*31),c=rdT((x0*73+y1*179+s*53)*31),d=rdT((x1*73+y1*179+s*53)*31);
  return a+(b-a)*ux+(c+(d-c)*ux-a-(b-a)*ux)*uy; }
void main(){ float u=floor(gl_FragCoord.x)/512.,v=floor(gl_FragCoord.y)/512.;
  float wx=(vn(u*6.,v*6.,6,1)-.5)*.1+1.,wy=(vn(u*6.,v*6.,6,2)-.5)*.1+1.;
  float s=0.,a=.5; int f=5;
  for(int k=0;k<6;k++){ float n=vn((u+wx)*float(f),(v+wy)*float(f),f,k+3),r=1.-abs(n*2.-1.); s+=a*(k<3?1.-r*r:n); a*=.54; f*=2; }
  float hf=0.,ck=0.; const int MS[3]=int[3](7,17,41); const float AM[3]=float[3](.5,.26,.12);
  for(int mi=0;mi<3;mi++){ int m=MS[mi]; float X0=(u+wx*.6)*float(m),Y0=(v+wy*.6)*float(m); int ix=int(floor(X0)),iy=int(floor(Y0));
    float d1=9.,d2=9.,val=0.;
    for(int b=-1;b<2;b++) for(int e=-1;e<2;e++){ int cx=(ix+e+m)%m,cy=(iy+b+m)%m,q=(cx*127+cy*311+m*17)&1023;
      float dx=float(ix+e)+rdT(q)-X0,dy=float(iy+b)+rdT(q+1024)-Y0,d=length(vec2(dx,dy));
      if(d<d1){ d2=d1; d1=d; val=rdT(q+2048)*.9+dx*(rdT(q+3072)-.5)*1.7+dy*(rdT(q*7)-.5)*1.7; } else if(d<d2) d2=d; }
    hf+=val*AM[mi]; if(m<30) ck=max(ck,1.-clamp((d2-d1)*(m<10?9.:6.),0.,1.)); }
  float hn=clamp((hf+s*.3-(-0.1757372))/1.4405811,0.,1.); int q16=int(floor(hn*65535.+.5));
  o=vec4(float(q16>>8)/255.,float(q16&255)/255.,clamp(ck,0.,1.),1.); }`,
    'rockTex1',
    true,
  );
  const rockGenP2 = prog(
    GEN_VS,
    `#version 300 es
precision highp float; precision highp int; uniform sampler2D uH; out vec4 o;
float dec(ivec2 c){ vec2 r=texelFetch(uH,c&511,0).rg; return (r.x*65280.+r.y*255.)/65535.; }
void main(){ ivec2 c=ivec2(gl_FragCoord.xy);
  float hL=dec(c-ivec2(1,0)),hR=dec(c+ivec2(1,0)),hD=dec(c-ivec2(0,1)),hU=dec(c+ivec2(0,1));
  vec4 cur=texelFetch(uH,c,0); float hC=(cur.r*65280.+cur.g*255.)/65535.; const float K=1.4405811*3.4;
  o=vec4(clamp(.5+(hR-hL)*K,0.,1.),clamp(.5+(hU-hD)*K,0.,1.),hC,cur.b); }`,
    'rockTex2',
    true,
  );
  const paintTex = gl.createTexture(),
    rockTex = gl.createTexture();
  let texReady = false;
  const finishGenTex = () => {
    if (texReady) return;
    texReady = true;
    const genF = gl.createFramebuffer();
    unit(0, paintTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, genF);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, paintTex, 0);
    gl.viewport(0, 0, 256, 256);
    gl.useProgram(paintGenP.p);
    draw(quadV);
    gl.generateMipmap(gl.TEXTURE_2D);
    texParam(gl.TEXTURE_2D, gl.REPEAT, gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR);
    setAniso(4);
    gl.deleteProgram(paintGenP.p);

    // rock relief: rg gradient, b height, a fracture (2-pass GPU synthesis matching seed 99)
    const N = 512,
      rr = mkRng(99),
      T = new Float32Array(4096);
    for (let i = 0; i < 4096; i++) T[i] = rr();
    const tbl = gl.createTexture(),
      hTex = gl.createTexture();
    unit(8, tbl);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, 64, 64, 0, gl.RED, gl.FLOAT, T);
    texParam(gl.TEXTURE_2D, gl.CLAMP_TO_EDGE, gl.NEAREST, gl.NEAREST);
    unit(9, hTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, N, N, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    texParam(gl.TEXTURE_2D, gl.REPEAT, gl.NEAREST, gl.NEAREST);
    gl.viewport(0, 0, N, N);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, hTex, 0);
    gl.useProgram(rockGenP1.p);
    gl.uniform1i(rockGenP1.u.uT, 8);
    draw(quadV);
    unit(7, rockTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, N, N, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, rockTex, 0);
    gl.useProgram(rockGenP2.p);
    gl.uniform1i(rockGenP2.u.uH, 9);
    draw(quadV);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteProgram(rockGenP1.p);
    gl.deleteProgram(rockGenP2.p);
    unit(8, null);
    unit(9, null);
    gl.deleteTexture(tbl);
    gl.deleteTexture(hTex);
    gl.deleteFramebuffer(genF);
    unit(7, rockTex);
    gl.generateMipmap(gl.TEXTURE_2D);
    texParam(gl.TEXTURE_2D, gl.REPEAT, gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR);
    setAniso(8);
  };
  const leafTex = (() => {
    // left half: conifer bough; right half: brushed leaf cluster. r = value, g = flower mask
    const S = 256,
      c = document.createElement('canvas');
    c.width = S * 2;
    c.height = S;
    const x = c.getContext('2d'),
      r = mkRng(5);
    x.lineCap = 'round';
    for (let p = 0; p < 2; p++)
      for (let i = 0; i < 30; i++) {
        const y = 6 + i * 8.0,
          w = Math.sin(Math.min(1, (i + 2) / 14) * 1.57) * (1 - Math.max(0, i - 19) / 13) * 116;
        for (const s of [-1, 1])
          for (let k = 0; k < 4; k++) {
            const g = (p ? 118 : 46) + r() * (p ? 137 : 80);
            x.strokeStyle = `rgb(${g | 0},60,0)`;
            x.lineWidth = p ? 3 + r() * 2 : 6.5;
            const l = w * (0.55 + r() * 0.5),
              y2 = y + (k - 2) * 3.5;
            x.beginPath();
            x.moveTo(S / 2, y2);
            x.quadraticCurveTo(S / 2 + s * l * 0.6, y2 + 5, S / 2 + s * l, y2 + 18 + r() * 16);
            x.stroke();
          }
      }
    for (let i = 0; i < 175; i++) {
      const a = r() * 6.28,
        d = Math.pow(r(), 0.62) * 104,
        px = S * 1.5 + Math.cos(a) * d,
        py = S / 2 + Math.sin(a) * d,
        g = 40 + i * 0.75 + r() * 80,
        fl = r() > 0.8 ? 240 : 60;
      x.fillStyle = `rgb(${Math.min(255, g) | 0},${fl},0)`;
      x.save();
      x.translate(px, py);
      x.rotate(a + (r() - 0.5) * 1.6);
      x.beginPath();
      x.ellipse(0, 0, 9 + r() * 8, 4 + r() * 4, 0, 0, 7);
      x.fill();
      x.restore();
    }
    const d = x.getImageData(0, 0, S * 2, S),
      q = d.data;
    for (let i = 0; i < q.length; i += 4)
      if (q[i + 3] < 8) {
        q[i] = 150;
        q[i + 1] = 60;
      }
    const t = gl.createTexture();
    unit(3, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    let w = S * 2,
      h = S,
      lvl = 0,
      cur = new Uint8Array(q);
    const cover = (a, k = 1) => {
        let n = 0;
        for (let i = 3; i < a.length; i += 4) if (a[i] * k >= 108) n++;
        return n / (a.length / 4);
      },
      base = cover(cur);
    while (true) {
      gl.texImage2D(gl.TEXTURE_2D, lvl++, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, cur);
      if (w === 1 && h === 1) break;
      const nw = Math.max(1, w >> 1),
        nh = Math.max(1, h >> 1),
        nx = new Uint8Array(nw * nh * 4);
      for (let j = 0; j < nh; j++)
        for (let i = 0; i < nw; i++)
          for (let k = 0; k < 4; k++) {
            const g = (a, b) => cur[(Math.min(h - 1, b) * w + Math.min(w - 1, a)) * 4 + k];
            nx[(j * nw + i) * 4 + k] = (g(i * 2, j * 2) + g(i * 2 + 1, j * 2) + g(i * 2, j * 2 + 1) + g(i * 2 + 1, j * 2 + 1)) / 4;
          }
      if (nw > 4 && nh > 4) {
        let k = 1;
        for (let it = 0; it < 12; it++) {
          if (cover(nx, k) >= base * 1.04) break;
          k += 0.07;
        }
        for (let i = 3; i < nx.length; i += 4) nx[i] = Math.min(255, nx[i] * k);
      }
      cur = nx;
      w = nw;
      h = nh;
    }
    texParam(gl.TEXTURE_2D, gl.CLAMP_TO_EDGE, gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR);
    return t;
  })();
  const shS = depthTarget(1, lite ? 2048 : 4096),
    shT = depthTarget(2, 1024),
    shL = depthTarget(11, 2048, 256),
    shH = depthTarget(12, 256),
    shM = depthTarget(13, 2048, 256),
    scn = makeTarget(8, 15),
    cpy = makeTarget(9, 10),
    refl = makeTarget(5);
  refl.rb = gl.createRenderbuffer();
  const settleAll = () => {
    if (settled) return;
    allP.forEach(settle);
    settled = true;
  };
  // Submits zero-area 1x1 dummy draws with exact attachment/blend/vertex layouts so Metal compiles PSOs asynchronously in the GPU process
  const warmPSOs = () => {
    const uBuf = gl.createBuffer();
    gl.bindBuffer(gl.UNIFORM_BUFFER, uBuf);
    gl.bufferData(gl.UNIFORM_BUFFER, FR_FLOATS * 4, gl.STATIC_DRAW);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, uBuf);
    const vBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(16 * 3), gl.STATIC_DRAW);
    const vaos = new Map();
    const dVao = (sizes, inst) => {
      const key = sizes.join(',') + (inst ? '|' + inst.join(',') : '');
      if (vaos.has(key)) return vaos.get(key);
      const a = gl.createVertexArray();
      gl.bindVertexArray(a);
      gl.bindBuffer(gl.ARRAY_BUFFER, vBuf);
      const st = sizes.reduce((x, y) => x + y, 0) * 4;
      let o = 0;
      sizes.forEach((s, k) => {
        gl.enableVertexAttribArray(k);
        gl.vertexAttribPointer(k, s, gl.FLOAT, false, st, o);
        o += s * 4;
      });
      if (inst) {
        const is = inst.reduce((x, y) => x + y, 0) * 4;
        let io = 0;
        inst.forEach((s, k) => {
          const l = sizes.length + k;
          gl.enableVertexAttribArray(l);
          gl.vertexAttribPointer(l, s, gl.FLOAT, false, is, io);
          gl.vertexAttribDivisor(l, 1);
          io += s * 4;
        });
      }
      vaos.set(key, a);
      return a;
    };
    const dTex = gl.createTexture(),
      dDep = gl.createTexture();
    unit(5, dTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 2, 2, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(16));
    texParam(gl.TEXTURE_2D, gl.CLAMP_TO_EDGE, gl.LINEAR, gl.LINEAR);
    unit(10, dDep);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, 2, 2, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    texParam(gl.TEXTURE_2D, gl.CLAMP_TO_EDGE, gl.NEAREST, gl.NEAREST);
    const fOD = gl.createFramebuffer(),
      cOD = gl.createTexture(),
      rOD = gl.createRenderbuffer();
    unit(8, cOD);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindRenderbuffer(gl.RENDERBUFFER, rOD);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, 1, 1);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fOD);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, cOD, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rOD);
    const fC = gl.createFramebuffer(),
      cC = gl.createTexture();
    unit(9, cC);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fC);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, cC, 0);
    let fMS = null,
      rMC = null,
      rMD = null;
    if (opts.intro) {
      fMS = gl.createFramebuffer();
      rMC = gl.createRenderbuffer();
      rMD = gl.createRenderbuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fMS);
      for (const [rb, fmt, at] of [
        [rMC, gl.RGBA8, gl.COLOR_ATTACHMENT0],
        [rMD, gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT],
      ]) {
        gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
        gl.renderbufferStorageMultisample(gl.RENDERBUFFER, 4, fmt, 1, 1);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, rb);
      }
    }
    for (const [u, t] of [
      [0, paintTex],
      [1, shS.t],
      [2, shT.t],
      [3, leafTex],
      [4, logoTex],
      [5, dTex],
      [6, dTex],
      [7, rockTex],
      [8, dTex],
      [9, dTex],
      [10, dDep],
      [11, shL.t],
      [12, shH.t],
      [13, shM.t],
      [14, dTex],
      [15, titleTex],
    ])
      unit(u, t);
    const run = (p, sizes, inst) => {
      gl.useProgram(p.p);
      gl.bindVertexArray(dVao(sizes, inst));
      if (inst) gl.drawArraysInstanced(gl.TRIANGLES, 0, 3, 1);
      else gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    gl.viewport(0, 0, 1, 1);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fOD);
    for (const [p, s, ins] of [
      [terrP, [3, 3, 4]],
      [fixP, [3, 3, 4]],
      [laP, [3, 3, 4, 4]],
      [fiP, [3, 3, 4, 4]],
      [lmP, [3, 3, 2]],
      [trP, [3, 3, 4, 4]],
      [vegP, [3, 3, 4], [4, 2]],
      [waP, [3]],
      [skyP, [2]],
    ])
      run(p, s, ins);
    if (fMS) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, fMS);
      run(lmP, [3, 3, 2]);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fOD);
    }
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE);
    for (const [p, s, ins] of [
      [faP, [3, 4]],
      [fxP, [3, 4]],
      [puP, [2], [4, 4]],
    ])
      run(p, s, ins);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);
    run(biP, [3], [4]);
    run(airP, [2], [4, 3]);
    if (opts.night) {
      gl.blendFunc(gl.ONE, gl.ONE);
      run(lbP.ready(), [3, 2]);
      run(beP.ready(), [3, 2]);
      gl.disable(gl.DEPTH_TEST);
      run(glP.ready(), [2]);
    }
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    for (const u of [11, 12, 13]) unit(u, dTex);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fC);
    run(aaP, [2]);
    const post = applyLook.progs();
    if (post) {
      for (const p of [post.tensorP, post.blurP, post.brushP, post.hotP]) run(p, [2]);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    run(post ? post.gradeP : aaP, [2]);
    const pp = paperP.ready();
    if (pp) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      run(pp, [2]);
      gl.disable(gl.BLEND);
    }
    gl.bindVertexArray(null);
    for (const u of [5, 6, 8, 9, 10, 11, 12, 13, 14]) unit(u, null);
    for (const a of vaos.values()) gl.deleteVertexArray(a);
    gl.deleteBuffer(vBuf);
    gl.deleteBuffer(uBuf);
    gl.deleteTexture(dTex);
    gl.deleteTexture(dDep);
    gl.deleteTexture(cOD);
    gl.deleteTexture(cC);
    gl.deleteRenderbuffer(rOD);
    gl.deleteFramebuffer(fOD);
    gl.deleteFramebuffer(fC);
    if (fMS) {
      gl.deleteRenderbuffer(rMC);
      gl.deleteRenderbuffer(rMD);
      gl.deleteFramebuffer(fMS);
    }
  };
  let warmed = false,
    warmErr = null,
    doneWarm = null;
  const ready = new Promise((r) => {
    doneWarm = r;
  });
  const ensureReady = () => {
    if (warmErr) throw warmErr;
    if (warmed || gl.isContextLost()) {
      doneWarm();
      return;
    }
    settleAll();
    finishGenTex();
    warmPSOs();
    warmed = true;
    gl.flush();
    doneWarm();
    opts.onWarm && opts.onWarm();
  };
  const warmNight = () => {
    if (gl.isContextLost()) return;
    glP.warm();
    lbP.warm();
    beP.warm();
    gl.flush();
  };
  const warm = {
    setAniso,
    lite,
    NC,
    FR_FLOATS,
    C,
    AMT,
    CK,
    LB,
    LN,
    texParam,
    unit,
    vao,
    draw,
    quadV,
    makeTarget,
    sizeTarget,
    applyLook,
    shS,
    shT,
    shL,
    shH,
    shM,
    scn,
    cpy,
    refl,
    paintTex,
    rockTex,
    leafTex,
    onTitleReady: null,
    ready,
    settleAll: () => ensureReady(),
    warmNight,
    P: {
      aaP,
      skyP,
      terrP,
      terrD,
      fixP,
      plainD,
      laP,
      laD,
      fiP,
      fiD,
      glP,
      lbP,
      lmP,
      paperP,
      airP,
      lmD,
      vegP,
      vegD,
      trP,
      trD,
      ghP,
      loP,
      waP,
      nsP,
      faP,
      puP,
      fxP,
      beP,
      biP,
    },
  };
  const titleTex = gl.createTexture();
  unit(15, titleTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 1, 1, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array(1));
  texParam(gl.TEXTURE_2D, gl.CLAMP_TO_EDGE, gl.LINEAR, gl.LINEAR);
  warm.titleTex = titleTex;
  {
    // the cinema's title card and countdown, set in the page's own typeface (painted once fonts arrive)
    const face = getComputedStyle(document.body).fontFamily;
    const paint = () => {
      if (gl.isContextLost()) return;
      const cv = document.createElement('canvas'),
        x = cv.getContext('2d');
      cv.width = cv.height = 1024;
      x.fillStyle = '#000';
      x.fillRect(0, 0, 1024, 1024);
      x.fillStyle = x.strokeStyle = '#fff';
      x.textAlign = 'center';
      x.textBaseline = 'middle';
      x.lineWidth = 5;
      x.strokeRect(44, 44, 936, 488);
      x.lineWidth = 2;
      x.strokeRect(58, 58, 908, 460);
      x.font = '700 66px ' + face;
      x.fillText('Ambitious', 512, 176);
      x.fillText('about building.', 512, 250);
      x.font = '500 46px ' + face;
      x.fillText('Careful about doing it well.', 512, 388);
      x.fillRect(452, 318, 120, 4);
      x.font = '800 400px ' + face;
      ['3', '2', '1'].forEach((c, i) => x.fillText(c, ((i + 0.5) * 1024) / 3, 576 + 238));
      unit(15, titleTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, cv);
      gl.generateMipmap(gl.TEXTURE_2D);
      texParam(gl.TEXTURE_2D, gl.CLAMP_TO_EDGE, gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR);
      setAniso(8);
      warm.onTitleReady && warm.onTitleReady();
    };
    if (document.fonts)
      Promise.all(['700 66px ', '500 46px ', '800 400px '].map((f) => document.fonts.load(f + face)))
        .then(paint)
        .catch(paint);
    else setTimeout(paint, 0);
  }
  const logoTex = gl.createTexture();
  unit(4, logoTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  warm.logoTex = logoTex;
  gl.flush(); // kick off background shader compilation before returning to the main thread
  const par = gl.getExtension('KHR_parallel_shader_compile');
  if (par) {
    const poll = () => {
      if (warmed || warmErr || gl.isContextLost()) {
        doneWarm();
        return;
      }
      if (allP.every((o) => gl.getProgramParameter(o.p, par.COMPLETION_STATUS_KHR))) {
        try {
          ensureReady();
        } catch (e) {
          warmErr = e;
          doneWarm();
        }
      } else requestAnimationFrame(poll);
    };
    requestAnimationFrame(poll);
  } else doneWarm();
  return warm;
}

/* Island renderer. Raw WebGL2, no dependencies.
   Cached static shadow map + small per-frame train shadow map, planar water reflections,
   baked terrain/canopy AO, aerial perspective, hand-painted pigment texture on every surface. */
export function createScene3D(gl, cargo, onReady, pre, warm) {
  const { canvas } = gl;
  const B = warm || prewarmScene3D(gl);
  B.onTitleReady = onReady;
  B.settleAll();
  const {
    setAniso,
    lite,
    NC,
    FR_FLOATS,
    C,
    AMT,
    CK,
    LB,
    LN,
    texParam,
    unit,
    vao,
    draw,
    quadV,
    makeTarget,
    sizeTarget,
    applyLook,
    shS,
    shT,
    shL,
    shH,
    shM,
    scn,
    cpy,
    refl,
    paintTex,
    rockTex,
    leafTex,
    titleTex,
    logoTex,
  } = B;
  const {
    aaP,
    skyP,
    terrP,
    terrD,
    fixP,
    plainD,
    laP,
    laD,
    fiP,
    fiD,
    glP,
    lbP,
    lmP,
    paperP,
    airP,
    lmD,
    vegP,
    vegD,
    trP,
    trD,
    ghP,
    loP,
    waP,
    nsP,
    faP,
    puP,
    fxP,
    beP,
    biP,
  } = B.P;
  const W = hydrateWorld(pre),
    M = hydrateMeshes(pre.meshes, createFindsRuntime(W, pre.meshes.finds)),
    { track, LM } = W;
  const { clamp, lerp, sstep } = W;

  // --- Matrices ---
  const mat = () => new Float32Array(16);
  const persp = (o, f, a, n, r) => {
    const t = 1 / Math.tan(f / 2),
      q = 1 / (n - r);
    o.fill(0);
    o[0] = t / a;
    o[5] = t;
    o[10] = (r + n) * q;
    o[11] = -1;
    o[14] = 2 * r * n * q;
    return o;
  };
  const ortho = (o, s, n, r) => {
    o.fill(0);
    o[0] = o[5] = 1 / s;
    o[10] = -2 / (r - n);
    o[14] = -(r + n) / (r - n);
    o[15] = 1;
    return o;
  };
  const look = (o, e, t) => {
    let z = [e[0] - t[0], e[1] - t[1], e[2] - t[2]],
      l = Math.hypot(...z);
    z = z.map((v) => v / l);
    let x = [z[2], 0, -z[0]];
    l = Math.hypot(...x) || 1;
    x = x.map((v) => v / l);
    const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
    for (let i = 0; i < 3; i++) {
      o[i * 4] = x[i];
      o[i * 4 + 1] = y[i];
      o[i * 4 + 2] = z[i];
      o[i * 4 + 3] = 0;
    }
    o[12] = -(x[0] * e[0] + x[1] * e[1] + x[2] * e[2]);
    o[13] = -(y[0] * e[0] + y[1] * e[1] + y[2] * e[2]);
    o[14] = -(z[0] * e[0] + z[1] * e[1] + z[2] * e[2]);
    o[15] = 1;
    return o;
  };
  const mulM = (o, a, b) => {
    for (let c = 0; c < 4; c++)
      for (let r = 0; r < 4; r++)
        o[c * 4 + r] = a[r] * b[c * 4] + a[r + 4] * b[c * 4 + 1] + a[r + 8] * b[c * 4 + 2] + a[r + 12] * b[c * 4 + 3];
    return o;
  };
  const project = (m, x, y, z) => {
    const w = m[3] * x + m[7] * y + m[11] * z + m[15];
    return w <= 0.1
      ? { ok: false, x: -9999, y: -9999 }
      : {
          ok: true,
          w,
          x: (((m[0] * x + m[4] * y + m[8] * z + m[12]) / w) * 0.5 + 0.5) * cssW,
          y: (0.5 - ((m[1] * x + m[5] * y + m[9] * z + m[13]) / w) * 0.5) * cssH,
        };
  };

  // Terrain buffers + water-depth heightfield (pre-built in worker or lazy fallback)
  const terData = pre.terrain;
  {
    const t = gl.createTexture();
    unit(6, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, W.N, W.N, 0, gl.RED, gl.FLOAT, terData.hgt);
    texParam(gl.TEXTURE_2D, gl.CLAMP_TO_EDGE, gl.LINEAR, gl.LINEAR);
  }
  let lampDrawn = false;

  // Logos
  const ATL = { W: 2048, H: 1024, c: 512, box: 456 };
  const uvs = M.SLOTS.map((s, i) => {
    const w = s.ar >= 1 ? ATL.box : ATL.box * s.ar,
      h = s.ar >= 1 ? ATL.box / s.ar : ATL.box,
      x = (i % 4) * ATL.c + (ATL.c - w) / 2,
      y = ((i / 4) | 0) * ATL.c + (ATL.c - h) / 2;
    return { x, y, w, h, u0: x / ATL.W, u1: (x + w) / ATL.W, v0: y / ATL.H, v1: (y + h) / ATL.H };
  });
  let logo = null;
  // Fetch wagon artwork after the worker finishes so PNGs never compete with the world bundle on mobile networks
  Promise.all(
    [
      ...cargo,
      'data:image/svg+xml;charset=utf-8,' +
        encodeURIComponent(
          '<svg xmlns="http://www.w3.org/2000/svg" width="918" height="504" viewBox="-16 -10 306 168"><path fill="none" stroke="#f0d9a4" stroke-width="23" d="M 1 11 A 30.5 30.5 0 0 1 31.5 41.5 L 31.5 102.5 A 30.5 30.5 0 0 0 62 133 L 75 133 M 93 133 A 30 30 0 0 0 123 103 L 123 40.5 A 29.5 29.5 0 0 1 182 40.5 L 182 144 M 182 40.5 A 29.75 29.75 0 0 1 241.5 40.5 L 241.5 103 A 30 30 0 0 0 271.5 133 L 273 133"/></svg>',
        ),
      'data:image/svg+xml;charset=utf-8,' +
        encodeURIComponent(
          '<svg xmlns="http://www.w3.org/2000/svg" width="456" height="456" viewBox="0 0 24 24" fill="none" stroke="#f0d9a4" stroke-linecap="round" stroke-linejoin="round"><path d="M8 6v12m8-12v12" stroke-width="3"/></svg>',
        ),
      'data:image/svg+xml;charset=utf-8,' +
        encodeURIComponent(
          '<svg xmlns="http://www.w3.org/2000/svg" width="456" height="456" viewBox="0 0 24 24" fill="none" stroke="#f0d9a4" stroke-linecap="round" stroke-linejoin="round"><path d="M7 5l11 7-11 7z" fill="#f0d9a4" stroke-width="1.8"/></svg>',
        ), // the same two signs as the button in the corner
    ].map(
      (src) =>
        new Promise((r) => {
          const i = new Image();
          i.onload = () => r(i);
          i.onerror = () => r(null);
          i.src = src;
        }),
    ),
  ).then((imgs) => {
    const cv = document.createElement('canvas');
    cv.width = ATL.W;
    cv.height = ATL.H;
    const x = cv.getContext('2d', { willReadFrequently: true });
    x.imageSmoothingQuality = 'high';
    imgs.forEach((im, i) => im && x.drawImage(im, uvs[i].x, uvs[i].y, uvs[i].w, uvs[i].h));
    unit(4, logoTex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
    texParam(gl.TEXTURE_2D, gl.CLAMP_TO_EDGE, gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR);
    setAniso(8);
    loP.warm();
    gl.flush();
    // Yield between the 2048x1024 texture upload and marching-squares logo extrusion, slicing 2 slots per tick to avoid a startup LoAF
    const lb = M.createLogoBuilder(),
      s = document.createElement('canvas'),
      q = s.getContext('2d', { willReadFrequently: true });
    let nextSlot = 0;
    const stepLogos = () => {
      if (gl.isContextLost()) return;
      for (let end = Math.min(lb.count, nextSlot + 2); nextSlot < end; nextSlot++) {
        const i = nextSlot;
        if (!imgs[i]) continue;
        const u = uvs[i],
          n = Math.round(u.w / 3),
          m = Math.round(u.h / 3);
        s.width = n;
        s.height = m;
        q.imageSmoothingQuality = 'high';
        q.clearRect(0, 0, n, m);
        q.drawImage(cv, u.x, u.y, u.w, u.h, 0, 0, n, m);
        const d = q.getImageData(0, 0, n, m).data,
          a = new Float32Array(n * m);
        for (let k = 0; k < a.length; k++) a[k] = d[k * 4 + 3] / 255;
        lb.addSlot(i, { n, m, a }, u);
      }
      if (nextSlot < lb.count) setTimeout(stepLogos, 0);
      else {
        const g = lb.finish();
        logo = vao(g.v, g.i, [3, 3, 4]);
        onReady && onReady();
      }
    };
    setTimeout(stepLogos, 0);
  });

  /* ---------- Geometry upload ---------- */
  const terrain = { hi: vao(terData.v, terData.hi, [3, 3, 4]), lo: vao(terData.v, terData.lo, [3, 3, 4]) };
  const fixed = vao(M.fixed.v, M.fixed.i, [3, 3, 4]),
    lmV = vao(M.lm.v, M.lm.i, [3, 3, 2]),
    landV = vao(M.land.v, M.land.i, [3, 3, 4, 4]),
    train = vao(M.train.v, M.train.i, [3, 3, 4, 4]);
  const shuffle = (a) => {
    const r = W.mkRng(3);
    for (let i = a.length - 1; i > 0; i--) {
      const j = (r() * (i + 1)) | 0;
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const instD = (list) => {
    const d = new Float32Array(list.length * 6);
    shuffle(list).forEach((t, i) => d.set([t[0], t[1], t[2], t[3], t[4], t[5]], i * 6));
    return { d, s: [4, 2] };
  };
  const clearTree = (l) => l.filter((t) => !M.finds.clear.some(([x, z, r]) => Math.hypot(t[0] - x, t[2] - z) < r));
  const conTrees = clearTree(W.trees.con),
    leafTrees = clearTree(W.trees.leaf);
  const veg = [
    [M.conifer, conTrees, 0],
    [M.broad, leafTrees, 1],
    [M.shrub, clearTree(W.trees.shrub), 2],
    [M.rock, clearTree(W.trees.rock), 3],
    [M.arch, [[0, 0, 0, 1, 0, 0.5]], 4],
  ].map(([m, l, k]) => ({ v: vao(m.v, m.i, [3, 3, 4], instD(l)), k })); // nothing grows where a find stands or passes
  // Tree canopy bounding spheres [x, y, z, r^2] for CPU landmark marker occlusion (zero GPU readbacks)
  const canopy = new Float32Array((conTrees.length + leafTrees.length) * 4);
  {
    let o = 0;
    for (const [list, cy, cr] of [
      [conTrees, 0.52, 0.36],
      [leafTrees, 0.65, 0.42],
    ])
      for (const t of list) {
        const s = t[3],
          r = cr * s;
        canopy[o++] = t[0];
        canopy[o++] = t[1] + cy * s;
        canopy[o++] = t[2];
        canopy[o++] = r * r;
      }
  }
  // the arch must not inherit rock squash: neutral seed 0.5 -> fract(3.5)=.5, fract(6.5)=.5 handled in uHt
  const sea = (() => {
    const v = [0, 0, 0],
      I = [],
      S = 96,
      R = 22;
    for (let r = 1; r <= R; r++) {
      const d = 3 + Math.pow(r / R, 3.4) * 6000;
      for (let s = 0; s < S; s++) {
        const a = (s / S) * 6.28318;
        v.push(Math.sin(a) * d, 0, Math.cos(a) * d);
      }
    }
    for (let s = 0; s < S; s++) I.push(0, 1 + s, 1 + ((s + 1) % S));
    for (let r = 0; r < R - 1; r++)
      for (let s = 0; s < S; s++) {
        const a = 1 + r * S + s,
          b = 1 + r * S + ((s + 1) % S);
        I.push(a, a + S, b + S, a, b + S, b);
      }
    return vao(new Float32Array(v), new Uint32Array(I), [3]);
  })();
  const tarnV = (() => {
    // fan that stops where the bank rises out of the water
    const T = W.TARN,
      F = W.FALL,
      K = 96,
      rim = [],
      v = [];
    for (let k = 0; k < K; k++) {
      const a = (k / K) * 6.28318,
        cx = Math.cos(a),
        cz = Math.sin(a);
      let r = 0.6;
      while (r < 5 && W.heightAt(T.x + cx * r, T.z + cz * r) < T.y + 0.03 && T.z + cz * r < F.z0 - 0.02) r += 0.04;
      rim.push([T.x + cx * (r + 0.06), T.y, T.z + cz * (r + 0.06)]);
    }
    for (let k = 0; k < K; k++) v.push(T.x, T.y, T.z, ...rim[(k + 1) % K], ...rim[k]);
    return vao(new Float32Array(v), null, [3]);
  })();
  const fallV = (() => {
    // attributes: across, fall time, sheet, height fraction
    const v = [],
      F = W.FALL,
      y0 = W.TARN.y - 0.03,
      drop = y0 + 0.12,
      S = 10,
      R = 26;
    for (const [L, dz, w0, w1] of [
      [0, -0.09, 0.66, 1.16],
      [1, 0.0, 0.6, 0.92],
      [2, 0.12, 0.46, 0.8],
    ]) {
      const at = (r, s) => {
        const t = lerp(-0.42, 1, r / R),
          u = s / S,
          k = u * 2 - 1,
          q = t < 0 ? 0 : t * t,
          w = t < 0 ? 0.62 : lerp(w0, w1, Math.pow(q, 0.6)),
          z = t < 0 ? F.z0 + 0.1 + t * 1.5 : F.z0 + 0.1 + dz * Math.min(1, t * 3) + 0.72 * t;
        return [F.x + k * w, y0 - q * drop + (t < 0 ? 0.01 * L : 0), z - 0.1 * k * k, u, t, L, q];
      };
      for (let r = 0; r < R; r++)
        for (let s2 = 0; s2 < S; s2++)
          v.push(...at(r, s2), ...at(r + 1, s2), ...at(r + 1, s2 + 1), ...at(r, s2), ...at(r + 1, s2 + 1), ...at(r, s2 + 1));
    }
    return vao(new Float32Array(v), null, [3, 4]);
  })();
  const PN = 60,
    MIST = 26,
    DROPS = 34,
    JET = 40,
    SPRAY = 240,
    puffD = new Float32Array((PN + MIST + DROPS + JET + SPRAY) * 8),
    jets = Array.from({ length: JET }, (_, i) => ({ a: 1, y: -99, s: (i * 0.618) % 1 })),
    puffs = Array.from({ length: PN }, (_, i) => ({ a: i / PN, y: -99, s: (i * 0.618) % 1 }));
  const puffV = vao(new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), null, [2], { d: puffD, s: [4, 4], dyn: true });
  const CLOUD = 34,
    cloudD = new Float32Array(CLOUD * 8),
    cloudV = vao(new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), null, [2], { d: cloudD, s: [4, 4], dyn: true });
  const FXN = 24000,
    fxD = new Float32Array(FXN * 7),
    fxV = (() => {
      const a = gl.createVertexArray(),
        b = gl.createBuffer();
      gl.bindVertexArray(a);
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, fxD, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 28, 12);
      gl.bindVertexArray(null);
      return { a, b, c: 0 };
    })();
  const finds = M.finds.list.map((f) => ({ ...f, f, vao: f.v ? vao(f.v, f.i, [3, 3, 4, 4]) : null, w: 0 }));
  const ensureFind = (f) => {
    if (f.vao) return true;
    if (!f.f.v) return false;
    f.vao = vao(f.f.v, f.f.i, [3, 3, 4, 4]);
    return true;
  };
  const pendingFinds = [];
  let hydrating = 0;
  const drainFinds = () => {
    hydrating = 0;
    if (gl.isContextLost()) return;
    let uploaded = false;
    for (let n = 0; n < 2 && pendingFinds.length; n++) uploaded = ensureFind(pendingFinds.shift()) || uploaded;
    if (uploaded) onReady && onReady();
    if (pendingFinds.length) hydrating = requestAnimationFrame(drainFinds);
  };
  const hydrateFinds = (rest) => {
    for (const r of rest) {
      const f = finds[r.idx];
      if (!f || f.vao) continue;
      f.f.v = r.v;
      f.f.i = r.i;
      if (r.lamps) f.lamps = f.f.lamps = r.lamps;
      if (r.lights) f.lights = f.f.lights = r.lights;
      pendingFinds.push(f);
    }
    if (pendingFinds.length && !hydrating) hydrating = requestAnimationFrame(drainFinds);
  };
  const beamV = (() => {
    const [x, y, z] = M.lamp,
      L = 6.5,
      s = 1.1;
    return vao(
      new Float32Array([
        x,
        y - 0.08,
        z,
        0,
        0,
        x + L,
        y - s,
        z,
        1,
        0,
        x + L,
        y + s * 0.5,
        z,
        1,
        1,
        x,
        y - 0.08,
        z,
        0,
        0,
        x + L,
        y + s * 0.5,
        z,
        1,
        1,
        x,
        y + 0.08,
        z,
        0,
        1,
        x,
        y,
        z - 0.08,
        0,
        0,
        x + L,
        y - 0.4,
        z - s,
        1,
        0,
        x + L,
        y - 0.4,
        z + s,
        1,
        1,
        x,
        y,
        z - 0.08,
        0,
        0,
        x + L,
        y - 0.4,
        z + s,
        1,
        1,
        x,
        y,
        z + 0.08,
        0,
        1,
      ]),
      null,
      [3, 2],
    );
  })();
  const filmV = (() => {
    const { lens: l, x, y0, y1, z } = M.land.film,
      v = [],
      P = (a, b, t) => [lerp(l[0], a, t), lerp(l[1], b, t), lerp(l[2], z + 0.02, t), t, 0.5];
    const fan = (a, b) => v.push(...P(...a, 0.02), ...P(...a, 1), ...P(...b, 1), ...P(...a, 0.02), ...P(...b, 1), ...P(...b, 0.02));
    for (let k = 0; k <= 8; k++) fan([lerp(-x, x, k / 8), y0], [lerp(-x, x, k / 8), y1]);
    for (let k = 0; k <= 5; k++) fan([-x, lerp(y0, y1, k / 5)], [x, lerp(y0, y1, k / 5)]);
    return vao(new Float32Array(v), null, [3, 2]);
  })();
  const lbV = (() => {
    const v = [],
      L = 17,
      N = 10;
    for (let f = 0; f < 4; f++) {
      const a = (f / 4) * Math.PI,
        c = Math.cos(a),
        s = Math.sin(a),
        P = (t, e) => {
          const w = lerp(0.12, 1.9, t) * e;
          return [w * s, w * c, lerp(0.15, L, t), t, e / 2 + 0.5];
        };
      for (let k = 0; k < N; k++) {
        const a0 = k / N,
          a1 = (k + 1) / N;
        v.push(...P(a0, -1), ...P(a1, -1), ...P(a1, 1), ...P(a0, -1), ...P(a1, 1), ...P(a0, 1));
      }
    }
    return vao(new Float32Array(v), null, [3, 2]);
  })();
  const landM = new Float32Array(M.land.mats.slice(0, LB).flat());
  for (const p of [laP, laD]) {
    gl.useProgram(p.p);
    gl.uniformMatrix4fv(p.u.uLm, false, landM);
  }
  /* What a find may ask of the scene while it moves: a drop thrown up, a splash, a steady trail, a soft shadow beneath it */
  const due = {},
    blobs = [],
    fx = {
      dt: 0,
      r: () => Math.random() - 0.5,
      drop: (...a) => {
        if (fx.dt > 0) throwUp(...a);
      },
      blob: (x, y, z, r, k) => blobs.push([x, y, z, r, k * fx.w]),
      trail: (id, rate, fn) => {
        due[id] = Math.min(8, (due[id] || 0) + fx.dt * rate);
        for (; due[id] >= 1; due[id]--) fn();
      },
      w: 1,
      splash: (x, z, k = 1, up = 1) => {
        for (let i = 0; i < 18; i++)
          fx.drop(
            x + fx.r() * 0.25 * k,
            0.03,
            z + fx.r() * 0.25 * k,
            fx.r() * 1.7 * k,
            2.3 * up * k * (0.5 + Math.random() * 0.8),
            fx.r() * 1.7 * k,
            (0.045 + Math.random() * 0.075) * k,
            0.9,
          );
        for (let i = 0; i < 5; i++)
          fx.drop(
            x + fx.r() * 0.35 * k,
            0.08,
            z + fx.r() * 0.35 * k,
            fx.r() * 0.9 * k,
            (1 + Math.random()) * k * up,
            fx.r() * 0.9 * k,
            (0.16 + Math.random() * 0.1) * k,
            0.75,
          );
      },
    };
  let wake = 0;
  const stepFinds = (st) => {
    blobs.length = 0;
    wake = 0;
    fx.dt = st.realDt;
    finds.forEach((f, i) => {
      f.w = (st.palA.id === f.season ? 1 - st.palBlend : 0) + (st.palB.id === f.season ? st.palBlend : 0);
      if (f.holiday) f.w *= st.fest[f.holiday];
      if (!f.w) return;
      ensureFind(f);
      fx.w = f.w;
      if (st.held[i]) blobs.push(...(f.shade || []));
      else {
        const n = blobs.length;
        f.f.pose(st.findT[i], st.time, fx);
        f.shade = blobs.slice(n);
      }
      if (f.f.wake) wake = f.f.wake;
    });
  };
  const findDraw = (p, st, still) => {
    gl.useProgram(p.p);
    if (p.u.uAct) {
      gl.uniform1fv(p.u.uAct, st.act);
      gl.uniform1fv(p.u.uHot, st.hot);
      gl.uniform1f(p.u.uShow, 0);
    }
    finds.forEach((f, i) => {
      const o = f.f;
      if (still ? !f.still.length || f.season !== still || (f.holiday && !f.w) : !f.w || f.soft) return;
      if (!ensureFind(f)) return;
      gl.uniformMatrix4fv(p.u.uPt, false, still ? o.P.map((v, k) => (f.still.includes(k >> 4) ? v : 0)) : o.P);
      gl.uniform4f(p.u.uAnchor, ...o.anchor, still || o.own ? 1 : f.w);
      gl.uniform3f(p.u.uPull, ...(o.pull || [0, 0, 0]));
      p.u.uFind && gl.uniform1i(p.u.uFind, i);
      draw(f.vao);
    });
  };
  const landState = (p, st) => {
    gl.useProgram(p.p);
    gl.uniform1fv(p.u.uAct, st.act);
    if (p.u.uHot) {
      gl.uniform1fv(p.u.uHot, st.hot);
      gl.uniform1f(p.u.uShow, st.show);
    }
  };
  const AIR = { petal: 0, firefly: 1, leaf: 2, snow: 3 },
    AIR_N = [340, 150, 260, 1500].map((n) => (lite ? Math.round(n * 0.5) : n));
  const airV = (() => {
    const r = W.mkRng(41),
      N = Math.max(...AIR_N),
      d = new Float32Array(N * 7),
      low = [];
    for (let k = 0; k < 6000 && low.length < 150; k++) {
      const x = (r() - 0.5) * 46,
        z = (r() - 0.5) * 42,
        h = W.heightAt(x, z);
      if (h > 0.7 && h < 9 && W.normalAt(x, z, 0.5)[1] > 0.8) low.push([x, h + 0.35 + r() * 1.5, z]);
    }
    for (let i = 0; i < N; i++) d.set([r(), r(), r(), r(), ...low[i % low.length]], i * 7);
    return vao(new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), null, [2], { d, s: [4, 3] });
  })();
  const birdV = vao(M.birdV, null, [3], {
    d: new Float32Array([
      13, 15.5, 0.13, 0.1, 14.2, 16.2, 0.13, 0.16, 12.1, 16, 0.13, 0.19, 21, 12, -0.1, 0.55, 22, 12.6, -0.1, 0.6, 9, 18.5, 0.16, 0.8, 10,
      18, 0.16, 0.85,
    ]),
    s: [4],
  });
  let beastV = null;
  for (const p of [terrP, terrD, trP, fixP]) {
    gl.useProgram(p.p);
    const a = new Float32Array(16),
      b = new Float32Array(16);
    M.portals.forEach((q, i) => {
      a.set([...q.p, 0], i * 4);
      b.set([...q.d, 0], i * 4);
    });
    if (p.u.uPp) gl.uniform4fv(p.u.uPp, a);
    if (p.u.uPd) gl.uniform4fv(p.u.uPd, b);
  }
  for (const p of [fixP, trP]) {
    gl.useProgram(p.p);
    const pad = new Float32Array(MESH_CONST.MAX_LAMPS * 4);
    pad.set(M.lamps.flat());
    gl.uniform4fv(p.u.uLamp, pad);
    gl.uniform1i(p.u.uLampN, M.lamps.length);
  }
  for (const p of [lmP, lmD]) {
    gl.useProgram(p.p);
    gl.uniform3f(p.u.uLmBox, LM.x, (M.lm.box[0][1] + M.lm.box[1][1]) / 2, M.lm.box[0][1]);
  }
  gl.useProgram(lmP.p);
  gl.uniform4f(lmP.u.uLmRun, M.lm.run.len[0], M.lm.run.start[1], M.lm.run.len[1], M.lm.run.start[2]);
  gl.uniform2f(lmP.u.uLmRun2, M.lm.run.len[2], M.LM_BASE);

  /* ---------- Frame state ---------- */
  // The lighthouse lamp looks four ways; its near plane starts outside the lantern so the gallery rail throws no shadow
  const lampAt = M.land.lens,
    lhM = new Float32Array(64);
  [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ].forEach(([x, z], i) => {
    const m = mulM(
      mat(),
      persp(mat(), 0.52, Math.tan(Math.PI / 4) / Math.tan(0.26), 0.8, 45),
      look(mat(), lampAt, [lampAt[0] + x, lampAt[1], lampAt[2] + z]),
    );
    lhM.set(m, i * 16);
  });
  const mHl = mat(),
    hlP = persp(mat(), 0.75, 1, 0.25, 18),
    cine = M.land.mats[5],
    scrAt = M.land.at(cine, [0, (M.land.film.y0 + M.land.film.y1) / 2, M.land.film.z]),
    scrN = [cine[8], cine[9], cine[10]];
  const FOV = (33 * Math.PI) / 180,
    TGT = [0.4, 4.4, -2.0];
  let shift = 0.13,
    shiftX = 0,
    fov = FOV;
  const ubo = [0, 1, 2, 3, 4].map(() => {
    const b = gl.createBuffer();
    gl.bindBuffer(gl.UNIFORM_BUFFER, b);
    gl.bufferData(gl.UNIFORM_BUFFER, FR_FLOATS * 4, gl.DYNAMIC_DRAW);
    return b;
  });
  const F = new Float32Array(FR_FLOATS),
    mP = mat(),
    mV = mat(),
    mVP = mat(),
    mRef = mat(),
    mSM = mat(),
    mTM = mat(),
    mT = mat(),
    mT2 = mat(),
    MIR = mat();
  MIR[0] = MIR[10] = MIR[15] = 1;
  MIR[5] = -1;
  const cars = new Float32Array(16 * 7),
    camP = [0, 0, 0];
  let cssW = 1280,
    cssH = 800,
    aspect = 1.6,
    quality = 1,
    shKey = '',
    lastS = null;
  // vehicle layout: five wagons, tender, engine; offsets measured along the rail
  const HL = [1.62, 1.62, 1.62, 1.62, 1.62, 1.17, 2.32],
    OFF = [];
  {
    let s = 0;
    HL.forEach((h, i) => {
      if (i) s += HL[i - 1] + h + (i === 6 ? -0.42 : 0.08);
      OFF.push(s);
    });
  }
  const TRAIN_MID = (OFF[6] + HL[6] - HL[0]) / 2;
  const WB = [0.92, 0.92, 0.92, 0.92, 0.92, 0.58, 0.85];

  let filmed = false; // brushwork and grain hide fine detail, so the scene underneath is drawn a little smaller
  const setView = (w, h) => {
    cssW = Math.max(1, w);
    cssH = Math.max(1, h);
    aspect = cssW / cssH;
  }; // the picture is right at once; the buffers behind it can follow
  function resize(w, h) {
    setView(w, h);
    const area = cssW * cssH,
      dpr = Math.min(2, devicePixelRatio || 1),
      out = Math.min(dpr, Math.sqrt((filmed ? 2.1e6 : 2.8e6) / area)) * (0.5 + 0.5 * quality),
      bw = Math.round(cssW * out),
      bh = Math.round(cssH * out);
    if (canvas.width !== bw || canvas.height !== bh) {
      canvas.width = bw;
      canvas.height = bh;
    }
    // the scene itself: never supersample past screen density on 1x displays; capped by area and adaptive quality
    const ss = Math.min(lite ? 1.5 : dpr, Math.sqrt((lite ? 1.4e6 : filmed ? 1.8e6 : 2.6e6) / area)) * quality,
      sw = Math.round(cssW * ss),
      sh = Math.round(cssH * ss),
      k = 0.35;
    sizeTarget(scn, sw, sh);
    sizeTarget(cpy, sw, sh);
    sizeTarget(refl, Math.max(2, Math.round(sw * k)), Math.max(2, Math.round(sh * k)));
  }
  const heroDist = (a) => (a >= 1.3 ? 55 : 55 * Math.min(2.2, Math.pow(1.3 / Math.max(0.42, a), 0.66)));

  const poseTrain = (s0, out = cars, way = 1) => {
    const A = [0, 0, 0],
      B = [0, 0, 0];
    for (let c = 0; c < 7; c++) {
      const s = way > 0 ? s0 + OFF[c] : s0 - OFF[c];
      track.pos(s - WB[c] * way, A);
      track.pos(s + WB[c] * way, B);
      let x = [B[0] - A[0], B[1] - A[1], B[2] - A[2]];
      const l = Math.hypot(...x);
      x = x.map((v) => v / l);
      let z = [-x[2], 0, x[0]];
      const q = Math.hypot(z[0], z[2]);
      z = z.map((v) => v / q);
      const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
      out.set([...x, 0, ...y, 0, ...z, 0, (A[0] + B[0]) / 2, (A[1] + B[1]) / 2 + 0.04, (A[2] + B[2]) / 2, 1], c * 16);
    }
  };
  const carPt = (c, x, y, z) =>
    [0, 1, 2].map((k) => cars[c * 16 + k] * x + cars[c * 16 + 4 + k] * y + cars[c * 16 + 8 + k] * z + cars[c * 16 + 12 + k]);
  const lin = (v) => Math.pow(v, 2.2),
    mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

  const useU = (k, vp, cam, refP) => {
    F.set(vp, 0);
    F[48] = cam[0];
    F[49] = cam[1];
    F[50] = cam[2];
    F[48 + 16 * 4] = refP;
    gl.bindBuffer(gl.UNIFORM_BUFFER, ubo[k]);
    gl.bufferSubData(gl.UNIFORM_BUFFER, 0, F);
  };
  const DENS = lite ? 0.62 : 1;
  const cull = (on, flip = false) => {
    if (on) {
      gl.enable(gl.CULL_FACE);
      gl.frontFace(flip ? gl.CW : gl.CCW);
    } else gl.disable(gl.CULL_FACE);
  };
  const casters = (st) => {
    cull(true);
    gl.useProgram(terrD.p);
    draw(terrain.lo);
    gl.useProgram(plainD.p);
    draw(fixed);
    cull(false);
    landState(laD, { act: st.act.map(() => 0) });
    draw(landV);
    findDraw(fiD, st, (st.palBlend < 0.5 ? st.palA : st.palB).id);
    /* only what stands still leaves a fixed shadow */ gl.useProgram(lmD.p);
    draw(lmV);
    gl.useProgram(vegD.p);
    veg.forEach((g) => {
      cull(g.k >= 3);
      gl.uniform1f(vegD.u.uKind, g.k);
      draw(g.v, g.k < 2 ? DENS : 1);
    });
    cull(false);
  };
  // Depth first, so only the front-most surface is ever lit
  const prepass = (st) => {
    gl.colorMask(false, false, false, false);
    cull(false);
    landState(laD, st);
    draw(landV);
    findDraw(fiD, st);
    gl.useProgram(lmD.p);
    draw(lmV);
    if (st.showTrain) {
      gl.useProgram(trD.p);
      gl.uniformMatrix4fv(trD.u.uCar, false, cars);
      gl.uniform1f(trD.u.uDist, st.roll);
      draw(train);
    }
    gl.useProgram(vegD.p);
    veg.forEach((g) => {
      cull(g.k >= 3);
      gl.uniform1f(vegD.u.uKind, g.k);
      draw(g.v, g.k < 2 ? DENS : 1);
    });
    cull(true);
    gl.useProgram(plainD.p);
    draw(fixed);
    gl.useProgram(terrD.p);
    draw(terrain.hi);
    cull(false);
    gl.colorMask(true, true, true, true);
  };
  // The lm click: a light runs through the letters as they are written, holds, then fades. The lawn and rock beside them catch it
  const RUN = M.lm.run,
    runAt = (t) => {
      // [head, head strength, trail, dimming]
      if (t < 0) return [0, 0, 0, 0];
      const k = clamp(t / 1.75),
        out = 1 - sstep(1.95, 2.7, t);
      return [
        lerp(-20, RUN.end + 30, k * k * (3 - 2 * k) * 0.55 + k * 0.45),
        sstep(0, 0.12, t) * (1 - sstep(1.7, 1.95, t)),
        out,
        sstep(0, 0.22, t) * out,
      ];
    };
  const pulseLight = (t, power) => {
    const [h, a, trail] = runAt(t);
    if (t < 0) return [0, 0, 0, 0];
    const R = RUN.route;
    let i = 1;
    while (i < R.length - 1 && R[i][0] < h) i++;
    const u = clamp((h - R[i - 1][0]) / (R[i][0] - R[i - 1][0] || 1)),
      side = camP[2] >= LM.z ? 1 : -1;
    return [lerp(R[i - 1][1], R[i][1], u), lerp(R[i - 1][2], R[i][2], u), LM.z + side * 1.5, power * Math.max(a, trail * 0.35)];
  };
  const beastDraw = (b, fade) => {
    if (!beastV) {
      const g = createCreature();
      beastV = vao(g.v, g.i, [3, 3, 4, 4]);
    }
    const p = nsP();
    gl.useProgram(p.p);
    gl.uniform4f(p.u.uAtB, b.x, b.z, b.dx, b.dz);
    gl.uniform4f(p.u.uPose, (1 - b.up) * 1.55, b.look, b.blink, 1 - b.neck);
    gl.uniform1f(p.u.uFade, fade);
    gl.uniform2f(p.u.uZ, mP[10], mP[14]);
    draw(beastV);
  };
  const world = (st, ref) => {
    cull(true, ref);
    gl.useProgram(terrP.p);
    draw(ref ? terrain.lo : terrain.hi);
    gl.useProgram(fixP.p);
    draw(fixed);
    cull(false);
    landState(laP, st);
    draw(landV);
    findDraw(fiP, st);
    gl.useProgram(lmP.p);
    gl.uniform1f(lmP.u.uGlow, st.markGlow);
    gl.uniform4f(lmP.u.uRun, ...runAt(st.markAnimTime));
    draw(lmV);
    if (st.showTrain) {
      gl.useProgram(trP.p);
      gl.uniformMatrix4fv(trP.u.uCar, false, cars);
      gl.uniform1f(trP.u.uDist, st.roll);
      gl.uniform1f(trP.u.uHov, st.hoverCar);
      draw(train);
      if (!ref && logo) {
        const lp = loP();
        gl.useProgram(lp.p);
        gl.uniformMatrix4fv(lp.u.uCar, false, cars);
        gl.uniform1f(lp.u.uHov, st.hoverCar);
        gl.uniform1f(lp.u.uStop, st.stop);
        draw(logo);
      }
    }
    if (ref && st.beast && st.beast.up > 0.02) beastDraw(st.beast, 1);
    gl.useProgram(vegP.p);
    for (const g of veg) {
      if (ref && g.k === 2) continue;
      cull(g.k >= 3, ref);
      gl.uniform1f(vegP.u.uKind, g.k);
      draw(g.v, g.k < 2 ? DENS * (ref ? 0.7 : 1) : 1);
    }
    cull(false);
    if (ref) {
      gl.enable(gl.BLEND);
      gl.useProgram(faP.p);
      draw(fallV);
      gl.disable(gl.BLEND);
    }
  };
  const skyDraw = (v) => {
    gl.depthMask(false);
    gl.useProgram(skyP.p);
    gl.uniform3fv(skyP.u.uSunV, v.sun);
    gl.uniform3fv(skyP.u.uMoonV, v.moon);
    gl.uniform3fv(skyP.u.uGlowV, v.glow);
    gl.uniform2f(skyP.u.uVis, v.sv, v.mv);
    draw(quadV);
    gl.depthMask(true);
  };

  /* Steam meets the island: hillsides, tunnel headwalls, buildings and the monument push a puff out along their surface and
     it carries on rising. Sizes are the visible puff, a little inside its sprite. */
  const solids = [
    ...M.land.boxes.slice(0, 6).map((b, i) => ({ b, m: M.land.mats[i] })),
    { b: M.lm.box, m: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] },
  ];
  function collide(p, r, dt) {
    const push = (nx, ny, nz, d) => {
      const k = Math.min(d, dt * 5);
      p.x += nx * k;
      p.y += ny * k;
      p.z += nz * k;
      const v = p.vx * nx + p.vy * ny + p.vz * nz;
      if (v < 0) {
        p.vx -= nx * v;
        p.vy -= ny * v;
        p.vz -= nz * v;
      }
      p.vy += dt * 1.1;
    };
    for (const q of M.portals) {
      const dx = p.x - q.p[0],
        dy = p.y - q.p[1],
        dz = p.z - q.p[2],
        d = dx * q.d[0] + dz * q.d[2],
        l = Math.abs(dx * q.d[2] - dz * q.d[0]);
      if (l < 2.4 + r && dy < 3.5 + r && d > -0.36 - r && d < 2.4 && !(l < 1.0 - r && dy < 2.3)) {
        const out = d + 0.36 + r,
          up = 3.5 + r - dy;
        if (up < out && dy > 2.9) push(0, 1, 0, up);
        else push(-q.d[0], 0, -q.d[2], out);
      }
    }
    const h = W.heightAt(p.x, p.z) + r - p.y;
    if (h > 0 && !(W.trackDist(p.x, p.z) < 1.0 && h > 1)) {
      const n = W.normalAt(p.x, p.z, 0.3);
      push(...n, h * n[1]);
    }
    for (const {
      b: [a, b],
      m,
    } of solids) {
      const ex = p.x - m[12],
        ey = p.y - m[13],
        ez = p.z - m[14],
        s2 = m[0] * m[0] + m[2] * m[2];
      if (ex * ex + ez * ez > 60) continue;
      const s = Math.sqrt(s2),
        q = [(ex * m[0] + ez * m[2]) / s2, ey / s, (ex * m[8] + ez * m[10]) / s2],
        g = r / s;
      let best = 9,
        ax = -1,
        sg = 1;
      for (let i = 0; i < 3; i++) {
        const lo = q[i] - a[i] + g,
          hi = b[i] + g - q[i];
        if (lo <= 0 || hi <= 0) {
          ax = -2;
          break;
        }
        if (i === 1 ? hi < best : Math.min(lo, hi) < best) {
          best = i === 1 ? hi : Math.min(lo, hi);
          ax = i;
          sg = i === 1 || hi < lo ? 1 : -1;
        }
      }
      if (ax < 0) continue;
      const o = ax * 4;
      push((m[o] / s) * sg, (m[o + 1] / s) * sg, (m[o + 2] / s) * sg, best * s);
    }
  }
  let fire = 0; // how hard the chimney is working; each puff keeps the strength it left with, so smoke thins out and builds up and is never switched
  function steam(dt, to, v = 1) {
    const p0 = carPt(6, ...M.stack),
      sp = [cars[96], cars[97], cars[98]].map((d) => d * 0.55 * v);
    fire += (to - fire) * (1 - Math.exp(-dt * (to > fire ? 1.5 : 1.1)));
    puffs.forEach((p, i) => {
      p.a += dt * 0.27;
      if (p.a >= 1) {
        p.a %= 1;
        p.k = fire;
        if (fire > 0.03) {
          p.x = p0[0];
          p.y = p0[1];
          p.z = p0[2];
          p.vx = sp[0] + (p.s - 0.5) * 0.25;
          p.vy = 1.0 + fire * 0.55 + p.s * 0.5;
          p.vz = sp[2] + (p.s - 0.5) * 0.25;
        } else p.y = -99;
      }
      if (p.y > -50) {
        p.x += (p.vx - 0.34 * p.a) * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        const k = Math.exp(-1.05 * dt);
        p.vx *= k;
        p.vy *= k;
        p.vz *= k;
        if (p.a > 0.02) collide(p, (0.12 + Math.pow(p.a, 0.7) * 0.92) * 0.78, dt);
      }
      puffD.set(
        [
          p.x || 0,
          p.y,
          p.z || 0,
          0.12 + Math.pow(p.a, 0.7) * 0.92,
          p.a,
          p.s,
          p.y > -50 ? Math.min(1, p.a * 14) * Math.pow(1 - p.a, 1.7) * 0.62 * p.k : 0,
          0,
        ],
        i * 8,
      );
    });
  }
  const mist = (t, more = 0) => {
    const F = W.FALL;
    for (let i = 0; i < MIST; i++) {
      const s = (i * 0.618) % 1,
        e = (i * 0.37) % 1,
        a = (t * (0.13 + e * 0.06) + s) % 1;
      puffD.set(
        [
          F.x + (s - 0.5) * 2.0 + (s - 0.5) * a * 1.6,
          0.05 + a * (1.0 + e * 0.9),
          F.z0 + 0.95 + e * 0.6 + a * 1.1,
          0.34 + a * 0.95,
          a,
          s,
          Math.min(1, a * 6) * Math.pow(1 - a, 1.5) * (0.3 + 0.25 * more),
          1,
        ],
        (PN + i) * 8,
      );
    }
    for (let i = 0; i < DROPS; i++) {
      const s = (i * 0.618) % 1,
        e = (i * 0.754) % 1,
        a = (t * (0.75 + e * 0.5) + e * 7) % 1,
        vx = (s - 0.5) * 2.4,
        vy = 1.7 + e * 1.3;
      puffD.set(
        [
          F.x + (s - 0.5) * 1.5 + vx * a * 0.7,
          vy * a - 2.6 * a * a,
          F.z0 + 0.92 + (0.2 + e * 0.9) * a,
          0.026 + 0.03 * s,
          0.4,
          s,
          (1 - a) * 0.85,
          1,
        ],
        (PN + MIST + i) * 8,
      );
    }
  };
  puffs.forEach((p) => {
    p.y = -99;
  });
  let jetDue = 0,
    jetN = 0;
  function whistle(dt, k) {
    // a hard white jet from the whistle on the cab end of the boiler; it slows and spreads as it climbs
    const p0 = carPt(6, ...M.whistle),
      v = [cars[96], cars[98]];
    jetDue = k > 0.02 ? jetDue + dt * 34 : 0;
    for (; jetDue >= 1; jetDue--) {
      const p = jets[jetN++ % JET];
      Object.assign(p, {
        a: 0,
        x: p0[0],
        y: p0[1],
        z: p0[2],
        vx: v[0] * 0.5 + (p.s - 0.5) * 0.7,
        vy: (3.6 + p.s * 1.2) * (0.6 + 0.4 * k),
        vz: v[1] * 0.5 + (((p.s * 7.3) % 1) - 0.5) * 0.7,
      });
    }
    jets.forEach((p, i) => {
      p.a = Math.min(1, p.a + dt * 0.85);
      if (p.a < 1) {
        const q = Math.exp(-2.1 * dt);
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        p.vx *= q;
        p.vy *= q;
        p.vz *= q;
      } else p.y = -99;
      puffD.set(
        [
          p.x || 0,
          p.y,
          p.z || 0,
          0.05 + Math.pow(p.a, 0.8) * 0.62,
          p.a * 0.7,
          p.s,
          p.a < 1 ? Math.min(1, p.a * 20) * Math.pow(1 - p.a, 1.4) * 0.8 : 0,
          0,
        ],
        (PN + MIST + DROPS + i) * 8,
      );
    });
  }

  /* Water and snow thrown up by whatever is passing */
  const drops = Array.from({ length: SPRAY }, (_, i) => ({ a: 1, l: 1, y: -99, r: 0, s: (i * 0.618) % 1 }));
  let dropN = 0;
  const throwUp = (x, y, z, vx, vy, vz, r, l, k = 0.9) => Object.assign(drops[dropN++ % SPRAY], { a: 0, l, x, y, z, vx, vy, vz, r, k });
  function spray(dt) {
    drops.forEach((p, i) => {
      if (p.a < 1) {
        p.a = Math.min(1, p.a + dt / p.l);
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        p.vy -= 5.2 * dt;
        if (p.y < -0.05) p.a = 1;
      }
      puffD.set(
        [p.x || 0, p.a < 1 ? p.y : -99, p.z || 0, p.r * (1 + p.a * 1.3), 0.4, p.s, p.a < 1 ? (1 - p.a) * p.k : 0, 1],
        (PN + MIST + DROPS + JET + i) * 8,
      );
    });
  }

  // The spring shower: [how hard it rains, how dark the cloud is, how much of the rainbow is out]
  const shower = (st) => {
    const i = FIND['Rain cloud'],
      f = finds[i],
      a = st.act[LB + i];
    if (!f.w || !a) return [0, 0, 0];
    const calm = st.findT[i] < 0;
    return [
      calm ? 0 : sstep(0.05, 0.14, a) * (1 - sstep(0.46, 0.6, a)) * f.w,
      sstep(0, 0.09, a) * (1 - sstep(0.44, 0.66, a)),
      (calm ? 1 : sstep(0.3, 0.56, a) * (1 - sstep(0.86, 1, a))) * f.w,
    ];
  };
  const cloudPuffs = Array.from({ length: CLOUD }, (_, i) => {
    const r = W.mkRng(300 + i),
      t = (i / (CLOUD - 1)) * 2 - 1,
      low = i % 3 === 0,
      w = Math.sqrt(1 - t * t * 0.82),
      hump = 0.55 + 0.45 * Math.max(0, Math.cos((t - 0.18) * 2.6)) + 0.25 * Math.max(0, Math.cos((t + 0.55) * 5));
    return {
      x: t * 2.15 + (r() - 0.5) * 0.25,
      y: low ? -0.28 + (r() - 0.5) * 0.16 : (r() * 0.85 - 0.05) * hump * 1.05,
      z: (r() - 0.5) * 1.35 * w,
      r: (low ? 0.62 : 0.6 + 0.34 * r()) * (0.7 + 0.42 * w),
      s: r(),
    };
  });
  function cloudDraw(st, see) {
    const f = finds[FIND['Rain cloud']];
    if (!f.w) return;
    const [rain, dark] = shower(st),
      c = f.f.at,
      fw = [-mV[2], -mV[6], -mV[10]];
    cloudPuffs
      .map((p, i) => {
        const sw = 1 + 0.035 * Math.sin(st.time * 0.7 + i * 1.9) + dark * 0.1,
          q = [c[0] + p.x * sw, c[1] + p.y * sw, c[2] + p.z];
        return { q, p, d: q[0] * fw[0] + q[1] * fw[1] + q[2] * fw[2] };
      })
      .sort((a, b) => b.d - a.d)
      .forEach(({ q, p }, i) =>
        cloudD.set(
          [
            ...q,
            p.r * (0.55 + 0.45 * f.w),
            0.3 + 0.02 * Math.sin(st.time * 0.5 + p.s * 9),
            p.s,
            0.94 * f.w,
            2 + clamp(0.4 + dark * (0.86 - p.y * 0.32) + Math.max(0, 0.12 - p.y) * 0.95),
          ],
          i * 8,
        ),
      );
    void rain;
    gl.bindBuffer(gl.ARRAY_BUFFER, cloudV.ibuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, cloudD);
    see(puP);
    draw(cloudV);
  }
  /* Holiday lights, all drawn as strokes: fireworks, the bulbs along the train, the glow round a lit tree, a ball or a ghost */
  const ghostCars = new Float32Array(112),
    festive = (name, st) => {
      const i = FIND[name],
        f = finds[i];
      return f.w ? { i, f, t: st.findT[i], w: f.w, a: st.act[LB + i], calm: st.act[LB + i] > 0 && st.findT[i] < 0 } : null;
    };
  const flashAt = [0, 0, 0],
    showOf = { newyear: 'New Year ball', july4: 'Rockets' };
  function skyFlash(st) {
    // each burst lights the island for a moment, softly
    flashAt.fill(0);
    for (const k in showOf) {
      const q = festive(showOf[k], st);
      if (!q || q.t < 0) continue;
      for (const b of SHOWS[k].bursts) {
        const u = q.t - b.t;
        if (u < 0 || u > 2.2) continue;
        const e = sstep(0, 0.22, u) * Math.exp(-1.7 * u) * 0.22 * q.w;
        GLOW[b.c].forEach((v, d) => {
          flashAt[d] += e * v;
        });
      }
    }
    return flashAt.map((v) => Math.min(0.34, v));
  }
  function fireworks(st, q, show, from, spark, dot) {
    if (!q.f.sight || q.t < 0.1) q.f.sight = [-Math.sin(st.yaw), -Math.cos(st.yaw)];
    const [fx0, fz0] = q.f.sight,
      t = q.t,
      w = q.w,
      wide = Math.min(1, 105 / mP[0] / 42),
      at = (b) => {
        const x = b.dots ? b.x : b.x * wide;
        return [TGT[0] - fz0 * x + fx0 * b.d, b.y, TGT[2] + fx0 * x + fz0 * b.d];
      },
      R3 = [-fz0, 0, fx0],
      shine = (p, c, a, s) => {
        const k = camP[1] / (camP[1] + p[1]),
          z = [camP[0] + (p[0] - camP[0]) * k, 0.16, camP[2] + (p[2] - camP[2]) * k];
        if (Math.abs(z[0]) < 30 && Math.abs(z[2]) < 26 && W.heightAt(z[0], z[2]) > -0.4) return;
        dot(z, c, a, s * k, 2.6);
      }; // the same light, lying on the water between here and there
    for (const b of show.bursts) {
      const u = t - b.t,
        c = at(b);
      if (u > -1.05 && u < 0) {
        const s = from || [c[0] * 0.92, 0, c[2] * 0.96],
          P = (k) => {
            k = clamp(k);
            const e = 1 - (1 - k) * (1 - k);
            return [lerp(s[0], c[0], e), lerp(s[1], c[1], k * (2 - k)), lerp(s[2], c[2], e)];
          },
          k = (u + 1.05) / 1.05;
        spark(P(k), P(k - 0.1), 0, 0.85 * w * Math.min(1, (1 - k) * 5 + 0.2), 0.13);
        continue;
      }
      if (u < 0 || u > b.L) continue;
      const wil = b.kind === 'willow',
        grow = (v) => b.R * (1 - Math.exp(-(wil ? 1.7 : 2.9) * Math.max(0, v))),
        drop = (v) => (wil ? 0.55 : 0.42) * v * v,
        life = u / b.L,
        fade = Math.pow(1 - life, wil ? 1 : 1.1),
        tail = wil ? 0.62 : 0.32;
      for (const { d, c: col, s, i } of b.sparks) {
        const tw = life > 0.5 ? 0.55 + 0.45 * Math.sin(t * (17 + s * 9) + s * 60) : 1,
          r = grow(u),
          r1 = grow(u - tail),
          al = fade * tw * w,
          P = (r, v) => [c[0] + (R3[0] * d[0] + fx0 * d[2]) * r, c[1] + d[1] * r - drop(v), c[2] + (R3[2] * d[0] + fz0 * d[2]) * r],
          h = P(r, u);
        if (h[1] < 0.3) continue;
        spark(h, P(r1, Math.max(0, u - tail)), col, al, 0.21);
        if (i % 2) dot(h, col, al * 0.42, 0.62);
        if (s < 0.5) shine(h, col, al * 0.26, 0.5);
      }
      const g = sstep(0, 0.06, u) * Math.exp(-5 * u) * w;
      if (g > 0.02) dot(c, b.c, g * 0.75, b.R * 0.8);
    }
    const N = show.number;
    if (N) {
      const u = t - N.t;
      if (u > 0 && u < N.hold + 2) {
        const c = at(N),
          out = 1 - Math.pow(1 - clamp(u / 1.1), 3),
          v = Math.max(0, u - N.hold),
          al = Math.min(1, u * 3) * Math.pow(1 - clamp(v / 2), 1.4) * w;
        N.dots.forEach(([x, y], i) => {
          const s = (i * 0.618) % 1,
            tw = 0.8 + 0.2 * Math.sin(st.time * (5 + s * 5) + s * 50),
            p = [c[0] + R3[0] * x * out, c[1] + y * out - 0.5 * v * v * (0.7 + 0.6 * s), c[2] + R3[2] * x * out];
          dot(p, i % 5 === 0 ? 6 : 0, al * tw, 0.6);
          if (i % 2) shine(p, 0, al * 0.24, 0.6);
        });
      }
    }
  }
  const TRAIN_BULBS = [6, 5, 4, 3, 2, 1, 0].flatMap((c, k) => {
    const o = [],
      row = (n, x0, x1, y, z) => {
        for (let i = 0; i < n; i++)
          for (const e of [-1, 1]) o.push({ c, p: [lerp(x1, x0, i / (n - 1)), y - 0.035 * (i % 2), e * z], u: k * 8 + i });
      };
    if (c === 6) {
      row(7, -0.1, 1.95, 1.42, 0.47);
      row(4, -1.55, -0.45, 1.86, 0.7);
    } else if (c === 5) row(6, -1.1, 0.95, 1.6, 0.64);
    else row(9, -1.58, 1.58, 1.8, 0.69);
    return o;
  });
  const embers = Array.from({ length: 26 }, (_, i) => ({ s: (i * 0.618) % 1, e: (i * 0.377) % 1 })),
    streaks = Array.from({ length: 130 }, (_, i) => ({ s: (i * 0.618) % 1, e: (i * 0.7548) % 1, f: (i * 0.5698) % 1 }));
  const misc3 = (st) => Math.max(sstep(0.15, 0.7, st.tintPhase), sstep(0.15, 0.7, st.dusk));
  function strokes(st, see) {
    let n = 0;
    const right = [mV[0], mV[4], mV[8]],
      upc = [mV[1], mV[5], mV[9]];
    const V = (p, a, b, c, k) => {
        if (n < FXN) fxD.set([p[0], p[1], p[2], a, b, c, k], n++ * 7);
      },
      Q = (a, b, c, d, ua, ub, uc, ud, s, k) => {
        V(a, ...ua, s, k);
        V(b, ...ub, s, k);
        V(c, ...uc, s, k);
        V(a, ...ua, s, k);
        V(c, ...uc, s, k);
        V(d, ...ud, s, k);
      },
      U = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ];
    for (const [x, y, z, r, k] of blobs) {
      const N = W.normalAt(x, z, 0.3),
        a = [N[1], -N[0], 0],
        l = Math.hypot(...a),
        X = a.map((v) => v / l),
        Z = [X[1] * N[2] - X[2] * N[1], X[2] * N[0] - X[0] * N[2], X[0] * N[1] - X[1] * N[0]],
        P = (i, j) => [0, 1, 2].map((d) => [x, y, z][d] + N[d] * 0.03 + X[d] * r * i + Z[d] * r * j);
      Q(P(-1, -1), P(1, -1), P(1, 1), P(-1, 1), ...U, k, 0);
    }
    {
      const i = FIND.Seaplane,
        f = finds[i],
        t = st.findT[i];
      if (f.w && t > 0) {
        const A = [];
        for (let k = 0; k < 46; k++) {
          const q = t - 0.1 - k * 0.075;
          if (q <= 0) break;
          const p = PLANE.pos(q),
            y = p[1];
          A.push([p, sstep(0.5, 1.6, y) * Math.pow(1 - k / 45, 1.3), k, q]);
        }
        for (let k = 0; k + 1 < A.length; k++) {
          const [p, a, i0, q0] = A[k],
            [q, b, i1, q1] = A[k + 1];
          if (a + b < 0.01) continue;
          const d = [0, 1, 2].map((e) => q[e] - p[e]),
            e = [0, 1, 2].map((j) => camP[j] - p[j]),
            s = [d[1] * e[2] - d[2] * e[1], d[2] * e[0] - d[0] * e[2], d[0] * e[1] - d[1] * e[0]],
            l = Math.hypot(...s) || 1,
            w0 = 0.1 + i0 * 0.0085,
            w1 = 0.1 + i1 * 0.0085,
            o = 0.82,
            E = (P, w) => P.map((v, j) => v + (s[j] / l) * w + (j === 1 ? o : 0));
          V(E(p, -w0), -1, q0, a * f.w, 1);
          V(E(p, w0), 1, q0, a * f.w, 1);
          V(E(q, w1), 1, q1, b * f.w, 1);
          V(E(p, -w0), -1, q0, a * f.w, 1);
          V(E(q, w1), 1, q1, b * f.w, 1);
          V(E(q, -w1), -1, q1, b * f.w, 1);
        }
      }
    }
    const [rain, , bow] = shower(st);
    if (bow > 0.01) {
      const c = [-0.9, 1.2, -3.4],
        S = 64,
        B = (k, r) => {
          const a = (k / S) * Math.PI;
          return [c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r, c[2]];
        };
      for (let k = 0; k < S; k++) {
        const u = (k + 0.5) / S,
          out = sstep(u * 0.72, u * 0.72 + 0.28, bow);
        if (out < 0.004) continue;
        Q(B(k, 8.7), B(k, 10.3), B(k + 1, 10.3), B(k + 1, 8.7), [1, k / S], [0, k / S], [0, (k + 1) / S], [1, (k + 1) / S], out, 2);
      }
    }
    if (rain > 0.01) {
      const c = finds[FIND['Rain cloud']].f.at,
        wall = W.FALL.z0;
      streaks.forEach(({ s, e, f }) => {
        const x = c[0] + (s - 0.5) * 4.3,
          z = c[2] + (e - 0.5) * 2.4,
          y0 = c[1] - 0.5,
          g = z < wall ? Math.max(W.TARN.y, W.heightAt(x, z)) : Math.max(0, W.heightAt(x, z)),
          a = (st.time * (1.15 + f * 0.35) + f * 9) % 1,
          y = lerp(y0, g, a),
          h = 1.05,
          w = 0.045;
        if (y - h < g) return;
        const P = (i, d) => [x + right[0] * i * w, y - d * h, z + right[2] * i * w];
        Q(P(-1, 1), P(1, 1), P(1, 0), P(-1, 0), [-1, 0], [1, 0], [1, 1], [-1, 1], rain, 3);
      });
      if (st.realDt > 0 && !st.held[FIND['Rain cloud']])
        fx.trail('rain', 16 * rain, () => {
          const x = c[0] + fx.r() * 4,
            z = c[2] + fx.r() * 2.2,
            g = z < wall ? Math.max(W.TARN.y, W.heightAt(x, z)) : Math.max(0, W.heightAt(x, z));
          fx.drop(x, g + 0.05, z, fx.r() * 0.5, 0.8 + Math.random() * 0.5, fx.r() * 0.5, 0.035, 0.4);
        });
    }
    {
      const i = FIND.Bonfire,
        f = finds[i],
        a = st.act[LB + i];
      if (f.w && a > 0) {
        const k = sstep(0.01, 0.16, a) * (1 - sstep(0.8, 0.99, a)) * f.w * (0.94 + 0.06 * Math.sin(st.time * 11) * Math.sin(st.time * 7.3)),
          c = f.f.fire,
          T = (x, h, w, z) => {
            const P = (e, y) => [c[0] + right[0] * (x + e * w), c[1] + y * h, c[2] + right[2] * (x + e * w) + z];
            Q(P(-1, 0), P(1, 0), P(1, 1), P(-1, 1), [-1, 0], [1, 0], [1, 1], [-1, 1], k, 4);
          };
        const g = 2.7 * (0.6 + 0.4 * k),
          G = (e, y) => [0, 1, 2].map((d) => c[d] + (right[d] * e + upc[d] * y) * g + (d === 1 ? 0.55 : 0));
        Q(G(-1, -1), G(1, -1), G(1, 1), G(-1, 1), ...U, k * lerp(0.2, 0.52, st.tintPhase), 5);
        T(-0.16, 1.15 * k + 0.1, 0.34 * k + 0.05, -0.1);
        T(0.18, 1.3 * k + 0.1, 0.36 * k + 0.05, -0.04);
        T(0, 1.85 * k + 0.12, 0.5 * k + 0.06, 0.04);
        T(0.05, 1.0 * k + 0.1, 0.3 * k + 0.05, 0.14);
        embers.forEach(({ s, e }) => {
          const u = (st.time * (0.34 + e * 0.3) + e * 5) % 1,
            x = Math.sin(u * 5 + s * 9) * 0.28 * u + (s - 0.5) * 0.5,
            y = 0.5 + u * (2.2 + e * 1.6),
            w = 0.03 * (1 - u) + 0.006;
          const P = (i, j) => [0, 1, 2].map((d) => c[d] + (right[d] * i + upc[d] * j) * w + right[d] * x + (d === 1 ? y : 0));
          Q(P(-1, -1), P(1, -1), P(1, 1), P(-1, 1), ...U, k * 2.6 * (1 - u), 5);
        });
        if (st.realDt > 0 && !st.held[i])
          fx.trail('smoke', 5 * k, () =>
            fx.drop(c[0] + fx.r() * 0.3, c[1] + 1.5, c[2], -0.25 + fx.r() * 0.2, 3.0, fx.r() * 0.2, 0.16, 1.0, 0.35),
          );
      }
    }
    const lit0 = n;
    {
      const bill = (p, s, a, k, tall = 1) => {
          if (a < 0.012) return;
          const P = (i, j) => [0, 1, 2].map((d) => p[d] + (right[d] * i + upc[d] * j * tall) * s);
          Q(P(-1, -1), P(1, -1), P(1, 1), P(-1, 1), ...U, Math.min(1, a), k);
        },
        dot = (p, c, a, s, tall) => bill(p, s, a, 16 + c, tall);
      const spark = (h, q, c, a, w) => {
        if (a < 0.012) return;
        const d = [0, 1, 2].map((i) => h[i] - q[i]),
          e = [0, 1, 2].map((i) => camP[i] - h[i]),
          l = Math.hypot(...d);
        if (l < 0.02) return dot(h, c, a, w * 1.6);
        let s = [d[1] * e[2] - d[2] * e[1], d[2] * e[0] - d[0] * e[2], d[0] * e[1] - d[1] * e[0]];
        const m = Math.hypot(...s) || 1;
        s = s.map((v) => (v / m) * w);
        const n1 = d.map((v) => (v / l) * w),
          A = (i) => q.map((v, j) => v + s[j] * i * 0.5),
          B = (i) => h.map((v, j) => v + s[j] * i + n1[j]);
        Q(A(-1), A(1), B(1), B(-1), ...U, a, 6 + c);
      };
      const dark = Math.max(misc3(st), 0),
        ny = festive('New Year ball', st),
        j4 = festive('Rockets', st),
        gh = festive('Ghost', st),
        xm = festive('Christmas tree', st);
      if (ny) {
        const run = ny.calm ? 1 : ny.t < 0 ? 0 : sstep(1.4, 2.6, ny.t) * (1 - sstep(17.5, 20, ny.t));
        if (ny.f.f.glow) dot(ny.f.f.glow, 0, ny.w * (0.26 * dark + 0.55 * run), 1.7 + 0.1 * Math.sin(st.time * 2));
        if (ny.t > 0) fireworks(st, ny, SHOWS.newyear, null, spark, dot);
      }
      if (j4 && j4.t > 0) {
        fireworks(st, j4, SHOWS.july4, j4.f.f.from, spark, dot);
        const c = j4.f.f.from;
        for (const b of SHOWS.july4.bursts) {
          const u = j4.t - b.t + 1.05;
          if (u > -0.25 && u < 0.5) dot(c, 5, (1 - Math.abs(u - 0.1) / 0.45) * 0.8, 0.75);
          if (u > 0 && u < 0.12 && st.realDt > 0 && !st.held[j4.i])
            fx.trail('mortar', 60, () =>
              fx.drop(c[0] + fx.r() * 0.2, c[1], c[2] + fx.r() * 0.2, fx.r() * 0.7, 0.9 + Math.random(), fx.r() * 0.7, 0.13, 1.1, 0.3),
            );
        }
      }
      if (gh && gh.t > 0)
        for (const [p, at] of gh.f.f.lamps) {
          const k = sstep(at, at + 0.5, gh.t) * (1 - sstep(16.4, 18.2, gh.t)) * gh.w * dark;
          if (k > 0.02) dot(p, 5, k * (0.62 + 0.06 * Math.sin(st.time * 9 + p[0] * 3)), 0.85);
        }
      if (gh && gh.t > GHOST.on) {
        const k = GHOST.k(gh.t) * gh.w,
          M4 = (x, y, z) =>
            [0, 1, 2].map((d) => ghostCars[96 + d] * x + ghostCars[100 + d] * y + ghostCars[104 + d] * z + ghostCars[108 + d]);
        dot(M4(2.2, 1.55, 0), 7, k * 0.8, 0.55);
        dot(M4(0.2, 1.0, 0.3), 7, k * 0.18, 2.4);
        if (st.realDt > 0 && !st.held[gh.i] && k > 0.3)
          fx.trail('wisp', 7, () => {
            const p = M4(1.7, 2.1, 0);
            fx.drop(...p, fx.r() * 0.3, 1.9, fx.r() * 0.3, 0.15, 1.3, 0.3);
          });
      }
      if (xm) {
        const a0 = xm.t < 0 && !xm.calm ? 0 : 1,
          f = xm.f.f,
          up = xm.calm ? 1 : xm.t < 0 ? 0 : sstep(2.6, 7, xm.t) * (1 - sstep(14.6, 17, xm.t)),
          rest = xm.t < 0 && !xm.calm ? dark * 0.62 : xm.calm ? 0 : dark * 0.62 * (1 - sstep(0, 0.8, xm.t));
        dot(f.glow, 0, xm.w * (rest * 0.3 + up * 0.46), 2.3);
        for (const [x, y, z, at, c] of f.lights) {
          const k = Math.max(rest, xm.calm ? 1 : xm.t < 0 ? 0 : sstep(at, at + 0.15, xm.t) * (1 - sstep(14.6, 17, xm.t)));
          if (k > 0.02) dot([x, y, z], c, xm.w * k * (0.8 + 0.2 * Math.sin(st.time * 2.2 + c * 2 + y * 5)), 0.17);
        }
        dot(f.star, 0, xm.w * (rest * 0.4 + (xm.calm ? 1 : xm.t < 0 ? 0 : sstep(7.0, 7.4, xm.t) * (1 - sstep(14.6, 17, xm.t)))), 1.05);
        if (st.showTrain)
          for (const { c, p, u } of TRAIN_BULBS) {
            const on = a0 ? (xm.calm ? 1 : sstep(4.2 + u * 0.055, 4.6 + u * 0.055, xm.t) * (1 - sstep(14.6, 17, xm.t))) : 0,
              k = Math.max(rest * 1.3, on);
            if (k > 0.02) dot(carPt(c, ...p), [0, 1, 3, 2, 5][u % 5], xm.w * k * (0.88 + 0.12 * Math.sin(st.time * 2.4 + u * 2.1)), 0.19);
          }
      }
    }
    fxV.c = n;
    if (!n) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, fxV.b);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, fxD, 0, n * 7);
    see(fxP);
    if (lit0) {
      fxV.c = lit0;
      draw(fxV);
    }
    if (n > lit0) {
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.bindVertexArray(fxV.a);
      gl.drawArrays(gl.TRIANGLES, lit0, n - lit0);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    }
  }

  /* The opening view. A long lens square on to the monument makes it a flat drawing that covers the page's flat logo exactly
     (intro.box, css px). From there the camera eases into the live view while the lens widens. */
  const [lm0, lm1] = M.lm.box,
    lerpV = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
  const openingView = (st) => {
    const { box, move, turn } = st.intro,
      s0 = ((cssH / 2) * (lm1[0] - lm0[0])) / box.w,
      s1 = st.dist * Math.tan(FOV / 2),
      f = lerp((5 * Math.PI) / 180, FOV, move);
    return {
      at: lerpV([LM.x, (lm0[1] + lm1[1]) / 2, lm1[2]], [TGT[0] + st.panX, TGT[1] + st.panY, TGT[2] + st.panZ], move),
      dist: (s0 * Math.pow(s1 / s0, move)) / Math.tan(f / 2),
      fov: f,
      yaw: st.yaw * move + turn,
      pitch: st.pitch * move,
      shift: lerp((box.y * 2) / cssH - 1, st.shift, move),
    };
  };
  let mark = null; // the letters by themselves, multisampled so their edges match the page's flat logo; alpha is .35 x coverage
  function paper(intro, filmAmt, warm) {
    const w = canvas.width,
      h = canvas.height;
    if (!mark) {
      mark = makeTarget(14);
      mark.ms = gl.createFramebuffer();
      mark.mr = gl.createRenderbuffer();
      mark.md = gl.createRenderbuffer();
    }
    if (mark.w !== w || mark.h !== h) {
      sizeTarget(mark, w, h);
      gl.bindFramebuffer(gl.FRAMEBUFFER, mark.ms);
      for (const [rb, fmt, at] of [
        [mark.mr, gl.RGBA8, gl.COLOR_ATTACHMENT0],
        [mark.md, gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT],
      ]) {
        gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
        gl.renderbufferStorageMultisample(gl.RENDERBUFFER, 4, fmt, w, h);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, rb);
      }
    }
    unit(14, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, mark.ms);
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.useProgram(lmP.p);
    draw(lmV);
    gl.disable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, mark.ms);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, mark.f);
    gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    unit(14, mark.t);
    const c = project(mVP, LM.x, (lm0[1] + lm1[1]) / 2, LM.z),
      pp = paperP(),
      u = pp.u;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(pp.p);
    gl.uniform4f(u.uWash, intro.stone, lerp(-150, 1.5 * Math.hypot(cssW, cssH), intro.wash), cssW, cssH);
    gl.uniform4f(u.uCen, c.x, c.y, intro.box.w, filmAmt);
    gl.uniform1f(u.uWarm, warm);
    gl.uniform3fv(u.uInk, intro.ink);
    gl.uniform3fv(u.uPaper, intro.paper);
    draw(quadV);
    gl.disable(gl.BLEND);
  }
  const dropPaper = () => {
    unit(14, null);
    gl.deleteTexture(mark.t);
    [mark.mr, mark.md].forEach((b) => gl.deleteRenderbuffer(b));
    [mark.ms, mark.f].forEach((f) => gl.deleteFramebuffer(f));
    mark = null;
  };

  function render(st) {
    if (filmed !== st.film > 0) {
      filmed = st.film > 0;
      resize(cssW, cssH);
    }
    stepFinds(st);
    const { palA, palB, palBlend, rawPhase, tintPhase: ph, dusk, motion } = st,
      G = (m, k) => mix3(palA.rgb[m][k], palB.rgb[m][k], palBlend),
      DN = (k) => mix3(G('day', k), G('night', k), ph);
    const nat = (k) => mix3(palA.nat[k], palB.nat[k], palBlend),
      amt = (k) => lerp(palA.amt[k], palB.amt[k], palBlend);
    // camera
    const intro = st.intro,
      eye = intro ? openingView(st) : st,
      dist = eye.dist,
      cp = Math.cos(eye.pitch),
      sp = Math.sin(eye.pitch),
      [tx, ty, tz] = eye.at || [TGT[0] + st.panX, TGT[1] + st.panY, TGT[2] + st.panZ];
    fov = eye.fov || FOV;
    camP[0] = tx + dist * cp * Math.sin(eye.yaw);
    camP[1] = ty + dist * sp;
    camP[2] = tz + dist * cp * Math.cos(eye.yaw);
    {
      let g = -9;
      for (const [a, b] of [
        [0, 0],
        [2, 0],
        [-2, 0],
        [0, 2],
        [0, -2],
      ])
        if (Math.abs(camP[0] + a) < 38 && Math.abs(camP[2] + b) < 38) g = Math.max(g, W.heightAt(camP[0] + a, camP[2] + b));
      camP[1] = Math.max(camP[1], g + 2.2, 1.4);
    }
    const near = Math.max(0.4, dist * 0.06);
    persp(mP, fov, aspect, near, 7000);
    shift = eye.shift;
    shiftX = intro ? 0 : st.shiftX || 0;
    mP[9] = shift;
    mP[8] = shiftX;
    look(mV, camP, [tx, ty, tz]);
    mulM(mVP, mP, mV);
    // Light: warm raking sun by day, cool moon by night. Each keeps one direction, so shadows never slide, and the sun is fully out
    // before the moon takes over. Sky light carries the scene between them: brightness only ever falls on the way to night.
    const day = rawPhase < 0.5,
      L = day ? [0.74, 0.6, 0.34] : [-0.52, 0.66, 0.46],
      ll = Math.hypot(...L),
      sd = L.map((v) => v / ll);
    const ease = (t) => {
        t = clamp(t);
        return t * t * (3 - 2 * t);
      },
      dir = (a, e) => [Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)],
      sT = ease(rawPhase / 0.56),
      mT0 = ease((1 - rawPhase) / 0.48),
      sunV = dir(0.262 + sT * 0.04, 0.05 - sT * 0.1),
      moonV = dir(0.262 - mT0 * 0.04, 0.05 - mT0 * 0.104),
      sv = 1 - sstep(0.47, 0.54, rawPhase),
      mv = sstep(0.53, 0.62, rawPhase),
      act = day ? sunV : moonV,
      glowV = mix3(sunV, moonV, sstep(0.36, 0.64, rawPhase));
    for (const p of [lmP, lmD]) {
      gl.useProgram(p.p);
      gl.uniform4f(p.u.uFlop, ...(st.flop ? [st.flop[0], st.flop[1], st.flop[2], 1] : [0, 0, 1, 0]));
    }
    const tw = (k) => {
        const c = DN(k),
          t = mix3(palA.rgb.twilight[k], palB.rgb.twilight[k], palBlend);
        return mix3(c, t, Math.min(1, dusk * 1.15));
      },
      top = tw('skyTop'),
      mid0 = tw('skyMid'),
      hor = tw('skyHor'),
      wash = tw('wash');
    const sc = mix3(nat('sunCol'), mix3(nat('sunCol'), [1, 0.5, 0.25], 0.6), Math.min(1, dusk * 1.2)),
      sI = day ? 2.75 * (1 - sstep(0.0, 0.49, rawPhase)) : 0.62 * sstep(0.51, 1, rawPhase);
    const sunC = day ? sc.map((v) => lin(v) * sI) : [0.46, 0.6, 1].map((v) => v * sI);
    const lift = 1 + dusk * 1.15,
      aI = lerp(1.02, 0.47, ph) * lift,
      aS = mix3(mix3(top, hor, dusk * 0.42), [0.62, 0.74, 0.92], 0.35).map((v) => lin(v) * aI),
      aG = mix3(mix3(nat('grass'), nat('sand'), 0.5), nat('snow'), amt('snow') * 0.6).map((v) => lin(v) * lerp(0.46, 0.11, ph) * lift);
    {
      const q = skyFlash(st);
      for (let d = 0; d < 3; d++) aS[d] += q[d];
    }
    // frame block
    mulM(
      mSM,
      ortho(mT, 33, 1, 110),
      look(
        mT2,
        sd.map((v) => v * 55),
        [0, 0, -4].map((v) => v * 0),
      ),
    );
    poseTrain(st.trainS);
    {
      const g = finds[FIND.Ghost];
      if (g.w && st.findT[FIND.Ghost] > 0)
        poseTrain((((GHOST.s(st.findT[FIND.Ghost]) + OFF[6]) % track.len) + track.len) % track.len, ghostCars, -1);
    }
    const mc = carPt(3, 0, 1, 0);
    mulM(mTM, ortho(mT, 14.5, 1, 60), look(mT2, [mc[0] + sd[0] * 30, mc[1] + sd[1] * 30, mc[2] + sd[2] * 30], mc));
    F.set(mSM, 16);
    F.set(mTM, 32);
    let o = 48;
    const v4 = (a, b, c, d) => {
        F[o++] = a;
        F[o++] = b;
        F[o++] = c;
        F[o++] = d;
      },
      th = Math.tan(fov / 2);
    v4(...camP, th * aspect);
    v4(...[0, 1, 2].map((i) => -mV[2 + i * 4] + mV[1 + i * 4] * shift * th + mV[i * 4] * shiftX * th * aspect), 0);
    v4(mV[0], mV[4], mV[8], 0);
    v4(mV[1], mV[5], mV[9], th);
    v4(...sd, 0);
    v4(...sunC, 0);
    v4(...aS, 0);
    v4(...aG, 0);
    v4(...top, 0);
    v4(...mid0, 0);
    v4(...hor, 0);
    v4(...DN('orbTop'), 0);
    v4(...DN('orbBot'), 0);
    v4(...mix3(DN('cloud'), wash, dusk * 0.45), 0);
    v4(...wash, glowV[0]);
    v4(st.time, motion, ph, dusk);
    v4(0, (dist > 60 ? 50 / dist : 1) * lerp(0.0068, 0.0085, ph), st.veil, glowV[2]);
    v4(...pulseLight(st.markAnimTime, lerp(6.0, 3.4, ph)));
    for (const k of CK) {
      const c = nat(k);
      v4(lin(c[0]), lin(c[1]), lin(c[2]), AMT[k] ? amt(AMT[k]) : 0);
    }
    for (const [u, t] of [
      [0, paintTex],
      [3, leafTex],
      [4, logoTex],
      [7, rockTex],
      [15, titleTex],
    ])
      unit(u, t);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.disable(gl.CULL_FACE);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE);

    // cached static shadow map: only redrawn when sun and moon change places or the leaves come and go
    const key =
      (day ? 'sun' : 'moon') +
      Math.round(amt('bare') * 4) +
      (palBlend < 0.5 ? palA : palB).id +
      finds.map((f) => (f.holiday && f.w ? f.name[0] + Math.round(f.w * 4) : '')).join('') +
      (st.flop ? Math.floor(st.flop[3] * 20) : '');
    const bindSh = (on) => {
      unit(1, on ? shS.t : null);
      unit(2, on ? shT.t : null);
    };
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1.5, 2);
    bindSh(false);
    if (key !== shKey) {
      shKey = key;
      useU(2, mSM, camP, 0);
      gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, ubo[2]);
      gl.bindFramebuffer(gl.FRAMEBUFFER, shS.f);
      gl.viewport(0, 0, shS.n, shS.n);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      casters(st);
    }
    if (st.showTrain) {
      useU(3, mTM, camP, 0);
      gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, ubo[3]);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, shT.f);
    gl.viewport(0, 0, shT.n, shT.n);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    // --- DOM hit targets ---
    const projectTargets = () => {
      const seen = (p) => {
        for (let k = 1; k < 26; k++) {
          const t = k / 26,
            x = lerp(p[0], camP[0], t),
            y = lerp(p[1], camP[1], t),
            z = lerp(p[2], camP[2], t);
          if (y > 17) break;
          if (Math.abs(x) < 38 && Math.abs(z) < 38 && W.heightAt(x, z) > y + 0.15 && Math.hypot(x - p[0], z - p[2]) > 1.4) return false;
        }
        return true;
      };
      const hull = (pts) => {
        let a = 1e9,
          b = 1e9,
          c = -1e9,
          d = -1e9,
          ok = true,
          far = 0;
        for (const p of pts) {
          const q = project(mVP, ...p);
          far += Math.hypot(p[0] - camP[0], p[1] - camP[1], p[2] - camP[2]) / pts.length;
          ok = ok && q.ok;
          a = Math.min(a, q.x);
          b = Math.min(b, q.y);
          c = Math.max(c, q.x);
          d = Math.max(d, q.y);
        }
        return { x: a, y: b, w: c - a, h: d - b, d: far, ok };
      };
      const corners = (c, hx, y1, hz) => {
        const r = [];
        for (const x of [-hx, hx]) for (const y of [0.1, y1]) for (const z of [-hz, hz]) r.push(carPt(c, x, y, z));
        return r;
      };
      const carBoxes = [];
      for (let i = 0; i < 5; i++) {
        const b = hull(corners(i, 1.45, 1.9, 0.6));
        b.ok = b.ok && !W.inTunnel(st.trainS + OFF[i]) && seen(carPt(i, 0, 1.3, 0));
        carBoxes.push(b);
      }
      for (const [c, hx, h] of [
        [5, 1.0, 1.55],
        [6, 2.0, 2.0],
      ]) {
        const b = hull(corners(c, hx, h, 0.6));
        b.ok = b.ok && !W.inTunnel(st.trainS + OFF[c]) && seen(carPt(c, 0, 1.4, 0));
        carBoxes.push(b);
      } // coal car, engine
      const [m0, m1] = M.lm.box,
        mp = [];
      for (const x of [m0[0], m1[0]]) for (const y of [m0[1], m1[1]]) for (const z of [m0[2], m1[2]]) mp.push([x, y, z]);
      const markBox = hull(mp);
      markBox.ok = markBox.ok && seen([LM.x, m1[1] - 1, LM.z]);
      const landBoxes = M.land.boxes.map(([a, b], i) => {
        const m = M.land.mats[i],
          q = [];
        for (const x of [a[0], b[0]]) for (const y of [a[1], b[1]]) for (const z of [a[2], b[2]]) q.push(M.land.at(m, [x, y, z]));
        const h = hull(q),
          roof = M.land.at(m, [i === 0 ? 0 : (a[0] + b[0]) / 2, b[1], i === 0 ? 0 : (a[2] + b[2]) / 2]);
        h.tip = project(mVP, ...roof);
        h.ok = h.ok && seen(M.land.at(m, [(a[0] + b[0]) / 2, b[1] * 0.85, (a[2] + b[2]) / 2]));
        return h;
      });
      const oP = project(mVP, camP[0] + act[0] * 300, camP[1] + act[1] * 300, camP[2] + act[2] * 300),
        d = Math.max(48, (Math.tan(0.036) / th) * cssH);
      return {
        carBoxes,
        landBoxes,
        markBox,
        orbScreen: { x: oP.x, y: oP.y, d, ok: oP.ok && oP.x > -40 && oP.x < cssW + 40 && oP.y > 90 && oP.y < cssH - 40 },
      };
    };

    // While the opening wash hasn't started (t <= 0.42s), opaque paper hides the entire world: only render the stone mark + paper
    if (intro && intro.wash <= 0) {
      gl.disable(gl.POLYGON_OFFSET_FILL);
      bindSh(true);
      useU(0, mVP, camP, 0);
      gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, ubo[0]);
      gl.useProgram(lmP.p);
      gl.uniform1f(lmP.u.uGlow, st.markGlow);
      gl.uniform4f(lmP.u.uRun, ...runAt(st.markAnimTime));
      paper(intro, st.film, amt('warm'));
      return projectTargets();
    }
    if (st.showTrain) {
      gl.useProgram(trD.p);
      gl.uniformMatrix4fv(trD.u.uCar, false, cars);
      gl.uniform1f(trD.u.uDist, st.roll);
      draw(train);
    }
    // lamps' own views of the island
    const lit = Math.min(1, ph + dusk * 0.6),
      beamL = lit * 0.3 + st.act[2] * lerp(0.1, 0.14, ph),
      lead = st.trainS + OFF[6] + 1.7,
      hid = W.inTunnel(lead),
      beamH = st.showTrain && lit > 0.05 ? lit * (hid ? 0.25 : 1) : 0,
      reel = Math.max(sstep(0.15, 0.7, Math.max(ph, dusk)), st.show),
      hp = carPt(6, ...M.lamp),
      h1 = carPt(6, M.lamp[0] + 6.5, M.lamp[1] - 0.35, 0),
      hd = h1.map((v, i) => v - hp[i]),
      hl = Math.hypot(...hd);
    unit(11, null);
    unit(12, null);
    unit(13, null);
    if (beamL > 0.01) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, shM.f);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      if (st.showTrain) {
        // Only draw into the lighthouse cubemap faces that actually contain at least one train car
        let faceMask = 0;
        for (let c = 0; c < 7; c++) {
          const dx = cars[c * 16 + 12] - lampAt[0],
            dz = cars[c * 16 + 14] - lampAt[2];
          if (dx > -2.5 && Math.abs(dz) < dx + 3.5) faceMask |= 1;
          if (dx < 2.5 && Math.abs(dz) < -dx + 3.5) faceMask |= 2;
          if (dz > -2.5 && Math.abs(dx) < dz + 3.5) faceMask |= 4;
          if (dz < 2.5 && Math.abs(dx) < -dz + 3.5) faceMask |= 8;
        }
        if (faceMask) {
          gl.useProgram(trD.p);
          gl.uniformMatrix4fv(trD.u.uCar, false, cars);
          gl.uniform1f(trD.u.uDist, st.roll);
          for (let i = 0; i < 4; i++) {
            if (!(faceMask & (1 << i))) continue;
            useU(4, lhM.subarray(i * 16, i * 16 + 16), lampAt, 0);
            gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, ubo[4]);
            gl.viewport(i * 512, 0, 512, 256);
            draw(train);
          }
        }
      }
    }
    if (!lampDrawn && beamL > 0.01) {
      lampDrawn = true;
      gl.bindFramebuffer(gl.FRAMEBUFFER, shL.f);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      for (let i = 0; i < 4; i++) {
        useU(4, lhM.subarray(i * 16, i * 16 + 16), lampAt, 0);
        gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, ubo[4]);
        gl.viewport(i * 512, 0, 512, 256);
        casters(st);
      }
    }
    if (beamH) {
      mulM(mHl, hlP, look(mT2, hp, h1));
      useU(3, mHl, hp, 0);
      gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, ubo[3]);
      gl.bindFramebuffer(gl.FRAMEBUFFER, shH.f);
      gl.viewport(0, 0, shH.n, shH.n);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      cull(true);
      gl.useProgram(terrD.p);
      draw(terrain.lo);
      gl.useProgram(plainD.p);
      draw(fixed);
      cull(false);
      landState(laD, st);
      draw(landV);
    }
    gl.disable(gl.POLYGON_OFFSET_FILL);
    bindSh(true);

    const sky = { sun: sunV, moon: moonV, glow: glowV, sv, mv };
    // planar reflection
    mulM(mRef, mVP, MIR);
    const rc = [camP[0], -camP[1], camP[2]];
    useU(1, mRef, rc, 1);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, ubo[1]);
    unit(5, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, refl.f);
    gl.viewport(0, 0, refl.w, refl.h);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    world(st, true);
    skyDraw(sky);
    // main view
    unit(5, refl.t);
    useU(0, mVP, camP, 0);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, ubo[0]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, scn.f);
    gl.viewport(0, 0, scn.w, scn.h);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    prepass(st);
    world(st, false);
    skyDraw(sky);
    // hand the water a copy of colour and depth to look through
    const copy = () => {
      unit(9, null);
      unit(10, null);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, scn.f);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, cpy.f);
      gl.blitFramebuffer(0, 0, scn.w, scn.h, 0, 0, scn.w, scn.h, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, scn.f);
      unit(9, cpy.t);
      unit(10, cpy.d);
    };
    if (st.beast) {
      if (st.beast.fade < 1) copy();
      beastDraw(st.beast, st.beast.fade);
    }
    copy();
    gl.useProgram(waP.p);
    gl.uniform2f(waP.u.uRes, scn.w, scn.h);
    gl.uniform2f(waP.u.uZ, mP[10], mP[14]);
    gl.uniform3fv(
      waP.u.uGl,
      glowV.map((v, i) => (i === 1 ? Math.max(0.1, v) : v)),
    );
    gl.uniform1f(waP.u.uTar, 0);
    gl.uniform1f(waP.u.uWa, st.beast ? st.beast.wake : Math.min(1, wake / 4));
    if (!st.beast && wake) {
      const q = M.land.mats[LB + FIND.Seaplane],
        l = Math.hypot(q[0], q[2]);
      gl.uniform4f(waP.u.uWk, q[12], q[14], q[0] / l, q[2] / l);
    }
    if (st.beast) gl.uniform4f(waP.u.uWk, st.beast.x, st.beast.z, st.beast.dx, st.beast.dz);
    cull(true);
    draw(sea);
    gl.uniform1f(waP.u.uTar, 1);
    draw(tarnV);
    cull(false);
    gl.enable(gl.BLEND);
    unit(11, shL.t);
    unit(12, shH.t);
    unit(13, shM.t);
    const see = (p) => {
      gl.useProgram(p.p);
      const u = p.u;
      u.uZ && gl.uniform2f(u.uZ, mP[10], mP[14]);
      u.uRes && gl.uniform2f(u.uRes, scn.w, scn.h);
      u.uLh && gl.uniformMatrix4fv(u.uLh, false, lhM);
      u.uAt && gl.uniform3fv(u.uAt, lampAt);
      u.uHl && gl.uniformMatrix4fv(u.uHl, false, mHl);
      u.uHp && gl.uniform3fv(u.uHp, hp);
    };
    if (beamL > 0.01 || beamH || reel > 0.01) {
      const gp = glP();
      gl.disable(gl.DEPTH_TEST);
      gl.blendFunc(gl.ONE, gl.ONE);
      see(gp);
      gl.uniform4f(gp.u.uOn, beamL > 0.01 ? beamL * 5.5 : 0, beamH * 1.9, reel * lerp(0.5, 2.6, ph), st.show);
      gl.uniform3fv(
        gp.u.uHd,
        hd.map((v) => v / hl),
      );
      gl.uniform3fv(gp.u.uSp, scrAt);
      gl.uniform3fv(gp.u.uSn, scrN);
      gl.uniform1f(gp.u.uAng, st.beam);
      draw(quadV);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE);
      gl.enable(gl.DEPTH_TEST);
    }
    const gush = shower(st)[0];
    gl.depthMask(false);
    gl.useProgram(faP.p);
    gl.uniform1f(faP.u.uGush, gush);
    draw(fallV);
    const moved = lastS === null ? 0 : Math.abs(st.trainS - lastS),
      jump = Math.min(moved, track.len - moved) > 2; // the count starts again at every lap
    if (jump) {
      puffs.forEach((p) => {
        p.y = -99;
      });
      jets.forEach((p) => {
        p.a = 1;
      });
    }
    lastS = st.trainS;
    if (st.dt > 0) steam(st.dt, hid || !st.showTrain ? 0 : lerp(0.42, 1, clamp(st.trainV / 1.2)), clamp(st.trainV / 1.2));
    whistle(st.realDt, st.showTrain && !hid ? st.whistle : 0);
    mist(st.time, gush);
    spray(st.realDt);
    gl.bindBuffer(gl.ARRAY_BUFFER, puffV.ibuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, puffD);
    strokes(st, see);
    see(puP);
    draw(puffV);
    cloudDraw(st, see);
    {
      const g = festive('Ghost', st),
        k = g && g.t > 0 ? GHOST.k(g.t) * g.w : 0;
      if (k > 0.004) {
        const gp = ghP();
        gl.useProgram(gp.p);
        gl.uniformMatrix4fv(gp.u.uCar, false, ghostCars);
        gl.uniform1f(gp.u.uDist, GHOST.s(0) - GHOST.s(g.t));
        gl.uniform1f(gp.u.uOn, k);
        gl.colorMask(false, false, false, false);
        gl.depthMask(true);
        draw(train);
        gl.colorMask(true, true, true, true);
        gl.depthMask(false);
        draw(train);
      }
    } // its nearest side first, so it never shows its own insides
    if (beamH) {
      const bp = beP();
      gl.blendFunc(gl.ONE, gl.ONE);
      see(bp);
      gl.uniform1f(bp.u.uFilm, 0);
      gl.uniformMatrix4fv(bp.u.uM, false, cars.subarray(96, 112));
      gl.uniform1f(bp.u.uOn, beamH);
      draw(beamV);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    }
    if (reel > 0.01) {
      const bp = beP();
      gl.blendFunc(gl.ONE, gl.ONE);
      see(bp);
      gl.uniform1f(bp.u.uFilm, 1);
      gl.uniformMatrix4fv(bp.u.uM, false, landM.subarray(80, 96));
      gl.uniform1f(bp.u.uOn, reel * lerp(0.01, 0.026, ph));
      draw(filmV);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    }
    if (beamL > 0.01) {
      const lp = lbP();
      gl.blendFunc(gl.ONE, gl.ONE);
      see(lp);
      gl.uniform1f(lp.u.uOn, beamL);
      for (const h of [0, Math.PI]) {
        gl.uniform1f(lp.u.uAng, st.beam + h);
        draw(lbV);
      }
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    }
    const ba = 0.9 * (1 - sstep(0.28, 0.64, ph));
    if (st.showBirds && ba > 0.02) {
      gl.useProgram(biP.p);
      gl.uniform1f(biP.u.uOn, ba);
      gl.uniform1f(biP.u.uFlee, st.flee);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);
      draw(birdV);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    } // birds stay crisp under the brushwork
    if (st.air) {
      // outgoing and incoming seasons share the air while one turns into the other
      gl.useProgram(airP.p);
      gl.uniform3f(airP.u.uCtr, 0, 11, -2);
      const nd = Math.min(8.5, dist * 0.8);
      gl.uniform3f(airP.u.uNear, ...[0, 1, 2].map((i) => camP[i] - mV[2 + i * 4] * nd));
      for (const [p, w] of palA === palB
        ? [[palB, 1]]
        : [
            [palA, 1 - palBlend],
            [palB, palBlend],
          ]) {
        const k = AIR[p.air],
          on = w * (k === 1 ? sstep(0.35, 0.9, ph) : 1);
        if (on < 0.01) continue;
        if (k === 1) gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE);
        else gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);
        gl.uniform4f(airP.u.uAir, k, on, 0, 0);
        draw(airV, AIR_N[k] / airV.n);
      }
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    }
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    for (const u of [9, 10, 11, 12, 13]) unit(u, null);
    unit(8, scn.t);
    const resolve = (T) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, T.f);
      gl.viewport(0, 0, T.w, T.h);
      gl.useProgram(aaP.p);
      gl.uniform2f(aaP.u.uPx, 1 / scn.w, 1 / scn.h);
      draw(quadV);
    };
    if (filmed) applyLook(resolve, scn, canvas, { amount: st.film, cssW, cssH, quality, night: ph, clock: st.time, warm: amt('warm') });
    else resolve({ f: null, w: canvas.width, h: canvas.height });
    if (intro && intro.wash < 1) paper(intro, st.film, amt('warm'));
    else if (mark) dropPaper();
    unit(8, null);
    return projectTargets();
  }
  const setQuality = (q) => {
    quality = q;
    resize(cssW, cssH);
  };
  // World point under the pointer on the island's mid level; drives zoom-to-pointer
  const pick = (sx, sy) => {
    const a = (sx / cssW) * 2 - 1,
      b = 1 - (sy / cssH) * 2,
      th = Math.tan(fov / 2),
      d = [0, 1, 2].map((i) => -mV[2 + i * 4] + mV[i * 4] * (a + shiftX) * th * aspect + mV[1 + i * 4] * (b + shift) * th);
    let t = 0;
    for (let k = 0; k < 160; k++) {
      t += 0.8;
      const x = camP[0] + d[0] * t,
        y = camP[1] + d[1] * t,
        z = camP[2] + d[2] * t;
      if (y < Math.max(0, Math.abs(x) < 38 && Math.abs(z) < 38 ? W.heightAt(x, z) : 0)) return [x - TGT[0], z - TGT[2]];
    }
    return null;
  };
  /* A stretch of open water the visitor can see: deep enough to hide in, never less than a body's depth under it, clear of the railway, the sea arch and the edges of the
     screen, and long enough for a swim across the view. `length` is how far it swims, `avoid` the page's own controls (css px). */
  const arch = (() => {
    const v = M.arch.v,
      n = v.length / (M.arch.i.reduce((a, b) => Math.max(a, b), 0) + 1),
      b = [99, 99, -99, -99];
    for (let i = 0; i < v.length; i += n) {
      b[0] = Math.min(b[0], v[i]);
      b[1] = Math.min(b[1], v[i + 2]);
      b[2] = Math.max(b[2], v[i]);
      b[3] = Math.max(b[3], v[i + 2]);
    }
    return b;
  })();
  const openWater = (length, avoid = []) => {
    const bed = (x, z) => (Math.abs(x) < 38 && Math.abs(z) < 38 ? W.heightAt(x, z) : -4.2),
      R = [mV[0], mV[8]],
      far = Math.hypot(...R),
      dir = [R[0] / far, R[1] / far],
      ways = mV[5] < 0.8 ? [0, 0.8, -0.8, 1.45] : [0];
    /* across the view; seen from above, any heading reads well */ let best = null,
      top = Math.min(30, cssH * 0.05);
    const free = (x, z) =>
      bed(x, z) < -3.2 &&
      Math.hypot(x - MOOR[0], z - MOOR[1]) > 2.05 &&
      !(Math.abs(x) < 38 && Math.abs(z) < 38 && W.trackDist(x, z) < 2.6) &&
      !(x > arch[0] - 1.5 && x < arch[2] + 1.5 && z > arch[1] - 1.5 && z < arch[3] + 1.5);
    for (let i = 0; i <= 12; i++)
      for (let j = 0; j <= 29; j++) {
        const g = pick(cssW * (0.14 + 0.06 * i), cssH * (0.3 + 0.0235 * j));
        if (!g) continue;
        const x = g[0] + TGT[0],
          z = g[1] + TGT[2];
        if (bed(x, z) > -3.2) continue;
        for (const s of [1, -1])
          for (const w of ways) {
            const C = Math.cos(w) * s,
              S = Math.sin(w),
              d = [dir[0] * C - dir[1] * S, dir[1] * C + dir[0] * S];
            let ok = true,
              h = 1e9;
            for (let t = -5.5; ok && t <= length + 7; t += 1.05) {
              const px = x + d[0] * t,
                pz = z + d[1] * t;
              if (![-1, 0, 1].every((o) => free(px - d[1] * o, pz + d[0] * o))) {
                ok = false;
                break;
              }
              if (t > length + 3.4) continue;
              const a = project(mVP, px, 0, pz),
                b = project(mVP, px, 2.8, pz);
              ok =
                a.ok &&
                b.ok &&
                a.x > cssW * 0.04 &&
                a.x < cssW * 0.96 &&
                a.y < cssH - 26 &&
                b.y > 110 &&
                !avoid.some((r) => a.x > r.left - 24 && a.x < r.right + 24 && a.y > r.top - 14 && b.y < r.bottom + 14);
              const c = project(mVP, px + dir[0] * 2.8, 0, pz + dir[1] * 2.8);
              h = Math.min(h, Math.hypot(a.y - b.y, c.x - a.x));
              /* how big it looks, from the side or from above */ if (ok)
                for (let k = 1; ok && k < 48; k++) {
                  const u = k / 48,
                    y = lerp(1, camP[1], u),
                    qx = lerp(px, camP[0], u),
                    qz = lerp(pz, camP[2], u);
                  if (y > 17) break;
                  if (Math.abs(qx) < 38 && Math.abs(qz) < 38 && ((g) => g + (g > 0.6 ? 3 : 0) > y)(W.heightAt(qx, qz))) ok = false;
                }
            }
            if (!ok) continue;
            const v = Math.min(h, 150) * (0.8 + 0.4 * Math.random()) * (w ? 0.7 : 1);
            if (v > top) {
              top = v;
              best = { x, z, dx: d[0], dz: d[1], side: s };
            }
          }
      }
    return best;
  };
  const yawTo = (s) => {
    const p = track.pos(s);
    return Math.atan2(p[0] - TGT[0], p[2] - TGT[2]);
  };
  /* Pure-CPU 3D raycast against target boxes, terrain heightfield, and (optionally) tree canopies:
     never stalls the GPU pipeline on hover, click, or landmark marker occlusion checks. */
  const targetBoxes = () => [
    ...OFF.map((_, c) => {
      const [hx, h] = c < 5 ? [1.45, 1.9] : c === 5 ? [1.0, 1.55] : [2.0, 2.0];
      return [cars.slice(c * 16, c * 16 + 16), [-hx, 0.1, -0.6], [hx, h, 0.6]];
    }),
    ...M.land.boxes.map(([a, b], i) => [M.land.mats[i], a, b]),
    [[1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], ...M.lm.box],
  ];
  const rayAt = (p, th) => {
    const a = (p[0] / cssW) * 2 - 1,
      b = 1 - (p[1] / cssH) * 2;
    return [0, 1, 2].map((i) => -mV[2 + i * 4] + mV[i * 4] * (a + shiftX) * th * aspect + mV[1 + i * 4] * (b + shift) * th);
  };
  const enter = (d, c, [m, a, b]) => {
    let t0 = 0,
      t1 = 1e9;
    for (let k = 0; k < 3; k++) {
      let l = 0,
        o = 0,
        v = 0;
      for (let i = 0; i < 3; i++) {
        const e = m[k * 4 + i];
        l += e * e;
        o += e * (c[i] - m[12 + i]);
        v += e * d[i];
      }
      o /= l;
      v /= l;
      if (Math.abs(v) < 1e-9) {
        if (o < a[k] || o > b[k]) return null;
        continue;
      }
      const p = (a[k] - o) / v,
        q = (b[k] - o) / v;
      t0 = Math.max(t0, Math.min(p, q));
      t1 = Math.min(t1, Math.max(p, q));
    }
    return t0 <= t1 ? [t0, t1] : null;
  };
  const cast = (pts, withTrees = false) => {
    const th = Math.tan(fov / 2),
      c = [...camP],
      list = targetBoxes();
    const blocked = (d, maxT) => {
      const end = maxT - 0.35;
      for (let t = 1; t < end; t += 0.65) {
        const y = c[1] + d[1] * t;
        if (y > 17) {
          if (d[1] >= 0) break;
          continue;
        }
        const x = c[0] + d[0] * t,
          z = c[2] + d[2] * t;
        if (Math.abs(x) < 38 && Math.abs(z) < 38 && W.heightAt(x, z) > y + 0.15) return true;
      }
      if (!withTrees) return false;
      const invD2 = 1 / (d[0] * d[0] + d[1] * d[1] + d[2] * d[2]);
      for (let i = 0; i < canopy.length; i += 4) {
        const rx = canopy[i] - c[0],
          ry = canopy[i + 1] - c[1],
          rz = canopy[i + 2] - c[2];
        const proj = (rx * d[0] + ry * d[1] + rz * d[2]) * invD2;
        if (proj <= 0 || proj >= end) continue;
        const ex = rx - d[0] * proj,
          ey = ry - d[1] * proj,
          ez = rz - d[2] * proj;
        if (ex * ex + ey * ey + ez * ez < canopy[i + 3]) return true;
      }
      return false;
    };
    return pts.map((p) => {
      const d = rayAt(p, th);
      return {
        sky: () => !(d[1] < -0.02 && c[1] > 0) && !blocked(d, 120),
        at: (k) => enter(d, c, list[k]),
        clear: (t0) => !blocked(d, t0),
      };
    });
  };
  // Where to stand for a closer look: a landmark by number, or a wagon as it is now
  const viewOf = (i) => {
    const m = M.land.mats[i],
      [a, b] = M.land.boxes[i],
      p = M.land.at(m, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]);
    return { pan: p.map((v, k) => v - TGT[k]), yaw: Math.atan2(m[8], m[10]) };
  };
  const viewCar = (c, s0, yaw) => {
    const s = s0 + OFF[c],
      f = track.frame(s),
      n = Math.atan2(-f.fz, f.fx),
      d = (a) => Math.abs(Math.atan2(Math.sin(a - yaw), Math.cos(a - yaw)));
    return {
      pan: [f.p[0] - TGT[0], f.p[1] + 1.1 - TGT[1], f.p[2] - TGT[2]],
      yaw: d(n) < d(n + Math.PI) ? n : n + Math.PI,
      hidden: W.inTunnel(s),
    };
  };
  return {
    pick,
    cast,
    openWater,
    viewOf,
    viewCar,
    setView,
    resize,
    render,
    hydrateFinds,
    getMissingFinds: () => {
      const s = new Set();
      finds.forEach((f, i) => {
        if (!f.vao && !f.f.v) s.add(i);
      });
      return s;
    },
    world: W,
    warmNight: B.warmNight,
    heroDist,
    setQuality,
    track,
    OFF,
    TRAIN_MID,
    yawTo,
    HERO_S: track.nearest(-1.2, 12) - TRAIN_MID,
  };
}
