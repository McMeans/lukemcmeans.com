// The print curve on its own, for anything drawn over the finished frame that has to match it
export const FILM_CURVE = `vec3 film(vec3 c, float warm){ const vec3 W=vec3(.299,.587,.114); float L=dot(c,W); c=mix(c,c*c*(3.-2.*c),.40); c*=mix(vec3(.93,1.005,1.07),mix(vec3(.985,1.,1.02),vec3(1.018,1.,.970),warm),smoothstep(.12,.80,L)); c=mix(vec3(dot(c,W)),c,.94); return vec3(.028,.036,.045)+c*mix(vec3(.905,.908,.915),vec3(.910,.905,.895),warm); }\n`;
/* Film look, applied to the finished frame: light brushwork under a soft film print.
   Brushwork: structure tensor -> anisotropic Kuwahara, mixed in at part strength.
   Film: halation, print curve, grain, vignette and the odd speck of dust. */
export function createPost(gl, prog, draw, unit, makeTarget, sizeTarget, lite, eager = true) {
  const VS = `layout(location=0) in vec2 a; out vec2 v; void main(){ v=a*.5+.5; gl_Position=vec4(a,0.,1.); }`;
  const FS =
    `#version 300 es
precision highp float; precision highp int; in vec2 v; out vec4 o;
const vec3 LW=vec3(.299,.587,.114);
float h12(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
` + FILM_CURVE;
  // scene alpha is a detail mask: 1 = paint freely, 0 = keep crisp (train, cargo logos, monument)
  let progs = null;
  const buildProgs = (sync) => {
    const mk = (vs, fs, label) => prog(vs, fs, label, sync);
    const tensorP = mk(
      VS,
      FS +
        `uniform sampler2D uA; uniform vec2 uPx;
void main(){ vec4 a=textureLod(uA,v+uPx*vec2(-1.,-1.),0.),b=textureLod(uA,v+uPx*vec2(0.,-1.),0.),c=textureLod(uA,v+uPx*vec2(1.,-1.),0.),d=textureLod(uA,v+uPx*vec2(-1.,0.),0.),e=textureLod(uA,v+uPx*vec2(1.,0.),0.),f=textureLod(uA,v+uPx*vec2(-1.,1.),0.),g=textureLod(uA,v+uPx*vec2(0.,1.),0.),h=textureLod(uA,v+uPx*vec2(1.,1.),0.);
  vec3 u=(c+2.*e+h-a-2.*d-f).rgb*.25,w=(f+2.*g+h-a-2.*b-c).rgb*.25; float m=min(min(min(a.a,b.a),min(c.a,d.a)),min(min(e.a,f.a),min(g.a,h.a))); o=vec4(sqrt(min(1.,dot(u,u))),sqrt(min(1.,dot(w,w))),clamp(dot(u,w)*2.,-1.,1.)*.5+.5,m); // alpha: the crisp mask, spread a little so it also covers the air beside a thin line
  }`,
      'tensor',
    );
    const blurP = mk(
      VS,
      FS +
        `uniform sampler2D uTn; uniform vec2 uDir;
void main(){ vec4 s=textureLod(uTn,v,0.)*.1964; s+=(textureLod(uTn,v+uDir*1.411,0.)+textureLod(uTn,v-uDir*1.411,0.))*.2969; s+=(textureLod(uTn,v+uDir*3.294,0.)+textureLod(uTn,v-uDir*3.294,0.))*.0945; s+=(textureLod(uTn,v+uDir*5.18,0.)+textureLod(uTn,v-uDir*5.18,0.))*.0104; o=s; }`,
      'blur',
    );
    const K8 = [0, 1, 2, 3, 4, 5, 6, 7]; // the eight brush sectors are written out: indexed arrays are very slow on some GPUs
    // Compact 10-pair rotated-ellipse Kuwahara table in normalized half-disk |q| <= 0.5:
    // keeps a small non-divergent loop (zero register spill, mediump FP16 accumulators, precomputed sector weights).
    const K_N = 10;
    const kuwaharaConst = (() => {
      const pts = [];
      for (const [r, n, areaWt] of [
        [0.2, 4, 1.1],
        [0.4, 6, 1.68],
      ])
        for (let k = 0; k < n; k++) {
          const a = ((k + 0.5) / n) * Math.PI;
          pts.push([r * Math.cos(a), r * Math.sin(a), areaWt]);
        }
      const f = (x) => x.toFixed(4);
      const qs = [],
        wa = [],
        wb = [];
      for (const [qx, qy, areaWt] of pts) {
        const w = Array(8).fill(0);
        let vx = 0.33 - 3.77 * qx * qx,
          vy = 0.33 - 3.77 * qy * qy;
        w[0] = Math.max(0, qy + vx) ** 2;
        w[2] = Math.max(0, -qx + vy) ** 2;
        w[4] = Math.max(0, -qy + vx) ** 2;
        w[6] = Math.max(0, qx + vy) ** 2;
        const rx = 0.70710678 * (qx - qy),
          ry = 0.70710678 * (qx + qy);
        vx = 0.33 - 3.77 * rx * rx;
        vy = 0.33 - 3.77 * ry * ry;
        w[1] = Math.max(0, ry + vx) ** 2;
        w[3] = Math.max(0, -rx + vy) ** 2;
        w[5] = Math.max(0, -ry + vx) ** 2;
        w[7] = Math.max(0, rx + vy) ** 2;
        const g = (Math.exp(-3.125 * (qx * qx + qy * qy)) / Math.max(w.reduce((a, b) => a + b, 0), 1e-5)) * areaWt;
        qs.push(`vec2(${f(qx)},${f(qy)})`);
        wa.push(`vec4(${f(g * w[0])},${f(g * w[1])},${f(g * w[2])},${f(g * w[3])})`);
        wb.push(`vec4(${f(g * w[4])},${f(g * w[5])},${f(g * w[6])},${f(g * w[7])})`);
      }
      return `const vec2 KQ[${K_N}]=vec2[${K_N}](${qs.join()});
const mediump vec4 KWA[${K_N}]=vec4[${K_N}](${wa.join()});
const mediump vec4 KWB[${K_N}]=vec4[${K_N}](${wb.join()});`;
    })();
    const brushP = mk(
      VS,
      FS +
        `uniform sampler2D uA,uTn,uPaint; uniform vec2 uPx,uCss; uniform float uRad,uLod;
${kuwaharaConst}
void main(){ vec4 src=textureLod(uA,v,0.); vec4 tm=textureLod(uTn,v,0.); vec3 t=tm.rgb; float keep=min(src.a,smoothstep(.45,1.,tm.a));
  if(keep<.004){ o=vec4(src.rgb,.5); return; }
  float E=t.x*t.x,G=t.y*t.y,F=(t.z-.5);
  float D=sqrt((E-G)*(E-G)+4.*F*F),l1=.5*(E+G+D),l2=.5*(E+G-D); vec2 dir=vec2(l1-E,-F); float dl=length(dir);
  vec2 lazy=normalize(textureLod(uPaint,v*vec2(.62,.40),0.).bg-.5+vec2(.30,.03)); // flat areas follow a loose hand direction
  float lum=dot(src.rgb,LW),dim=clamp(lum*2.2,.12,1.); float flow=smoothstep(.0004*dim,.006*dim,l1); vec2 tn=dl>1e-5?dir/dl:lazy; if(dot(tn,lazy)<0.) tn=-tn; tn=normalize(mix(lazy,tn,flow));
  mediump vec3 painted=src.rgb;
  if(l1>.00004*dim){
    float A=(l1+l2>1e-6?(l1-l2)/(l1+l2):0.)*flow+.45*(1.-flow);
    float R=uRad*mix(.34,1.,keep),ra=R*clamp(1.+A,1.,2.),rb=R*clamp(1./(1.+A),.5,1.);
    vec2 U=tn*(2.*ra)*uPx,V=vec2(-tn.y,tn.x)*(2.*rb)*uPx;
    mediump vec3 sc=src.rgb,sc2=sc*sc;
    ${K8.map((k) => `mediump vec4 m${k}=vec4(sc*.125,.125); mediump vec3 s${k}=sc2*.125;`).join(' ')}
    for(int i=0;i<${K_N};i++){
      vec2 of=U*KQ[i].x+V*KQ[i].y;
      mediump vec3 c0=textureLod(uA,v+of,uLod).rgb,c1=textureLod(uA,v-of,uLod).rgb,d0=c0*c0,d1=c1*c1;
      mediump vec4 p0=vec4(c0,1.),p1=vec4(c1,1.),ka=KWA[i],kb=KWB[i];
      m0+=p0*ka.x+p1*kb.x; s0+=d0*ka.x+d1*kb.x; m1+=p0*ka.y+p1*kb.y; s1+=d0*ka.y+d1*kb.y;
      m2+=p0*ka.z+p1*kb.z; s2+=d0*ka.z+d1*kb.z; m3+=p0*ka.w+p1*kb.w; s3+=d0*ka.w+d1*kb.w;
      m4+=p0*kb.x+p1*ka.x; s4+=d0*kb.x+d1*ka.x; m5+=p0*kb.y+p1*ka.y; s5+=d0*kb.y+d1*ka.y;
      m6+=p0*kb.z+p1*ka.z; s6+=d0*kb.z+d1*ka.z; m7+=p0*kb.w+p1*ka.w; s7+=d0*kb.w+d1*ka.w;
    }
    mediump vec4 acc=vec4(0.); mediump vec3 mu,q; mediump float z,a,invL=160./(.12+lum);
    ${K8.map((k) => `mu=m${k}.rgb/m${k}.w; q=abs(s${k}/m${k}.w-mu*mu); z=invL*(q.r+q.g+q.b); a=1./(1.+z*z*z*z); acc+=vec4(mu*a,a);`).join(' ')}
    painted=mix(sc,acc.rgb/acc.w,smoothstep(.0,.8,keep));
  }
  // bristle height: noise combed along the stroke (7 bilinear taps spanning the same bristle length)
  vec2 px=v*uCss*1.25; mediump float b=0.; for(int i=-3;i<=3;i++){ mediump float aw=1.-abs(float(i))*.25; vec2 q=px+tn*float(i)*3.4; b+=aw*(textureLod(uPaint,q/83.,0.).a*.45+textureLod(uPaint,q.yx/61.,0.).r*.55); } b*=.25;
  // thin paint on open sky and sea, thick on the land. The thinnest reading nearby wins, so the sky beside an edge stays sky
  float near=length(t.xy);
  if(near>.045){ vec2 w1=uPx*6.5,w2=uPx*vec2(6.5,-6.5); near=min(near,min(min(length(textureLod(uTn,v+w1,0.).xy),length(textureLod(uTn,v-w1,0.).xy)),min(length(textureLod(uTn,v+w2,0.).xy),length(textureLod(uTn,v-w2,0.).xy)))); }
  float body=mix(.15,1.,smoothstep(.045,.15,near))*keep;
  o=vec4(painted,.5+(b-.5)*body); }`,
      'brush',
    );
    const hotP = mk(
      VS,
      FS +
        `uniform sampler2D uA; uniform vec2 uPx;
void main(){ mediump vec3 s=vec3(0.); for(int j=0;j<2;j++) for(int i=0;i<2;i++){ mediump vec3 c=textureLod(uA,v+uPx*(vec2(i,j)-.5)*3.,1.).rgb; s+=c*smoothstep(.58,1.,dot(c,LW)); } o=vec4(s*.25,1.); }`,
      'highlights',
    );
    const gradeP = mk(
      VS,
      FS +
        `uniform sampler2D uA,uB,uTn; uniform vec2 uBx; uniform vec4 uSet; uniform float uClock,uWarm; // uSet: amount, css width, css height, night
const mediump float PAINT=.62;
void main(){ vec2 size=uSet.yz,css=v*size; float f=floor(uClock*18.);
  vec2 u=v+(vec2(h12(vec2(f,1.)),h12(vec2(f,2.)))-.5)*.35/size,ab=(u-.5)*dot(u-.5,u-.5)*.0042; // gate weave and lens fringing
  mediump vec4 uc=textureLod(uA,u,0.),base=uSet.x>.999?uc:textureLod(uA,v,0.);
  mediump vec3 c=vec3(textureLod(uA,u+ab,0.).r,uc.g,textureLod(uA,u-ab,0.).b);
  // brushwork
  mediump float k=PAINT*(.15+.85*base.a); mediump vec4 b=textureLod(uB,u,0.); vec2 X=vec2(uBx.x,0.),Y=vec2(0.,uBx.y); c=mix(c,b.rgb,k);
  mediump float relief=(textureLod(uB,u-X,0.).a-textureLod(uB,u+X,0.).a)*.62+(textureLod(uB,u+Y,0.).a-textureLod(uB,u-Y,0.).a)*.78; c*=1.+k*((b.a-.5)*.14+clamp(relief,-.10,.08));
  // halation and print curve
  mediump vec3 hot=textureLod(uTn,u,0.).rgb; c=1.-(1.-c)*(1.-hot*.09)*(1.-dot(hot,LW)*vec3(.17,.07,.03)); mediump float L=dot(c,LW);
  c=film(c,uWarm);
  // grain, vignette (lighter behind the header text) and dust
  vec2 g=floor(css*1.25); c+=(h12(g+f*17.3)+h12(g*.5+f*9.1+40.)*.6-.8)*.115*(.35+.65*(1.-abs(2.*L-1.)))*mix(1.,.75,uSet.w);
  vec2 q=(v-.5)*vec2(1.,.92); c*=1.-smoothstep(.10,.62,dot(q,q))*.62*(1.-.72*smoothstep(.72,.92,v.y));
  float r=h12(vec2(f,7.)); if(r>.80){ vec2 d=css-vec2(h12(vec2(f,8.)),h12(vec2(f,9.)))*size; d.x+=sin(d.y*.35)*2.; c=mix(c,vec3(.93,.90,.84),smoothstep(1.6,.4,length(d*vec2(1.,.45+r*.4)))*.55); }
  o=vec4(mix(base.rgb,clamp(c,0.,1.),uSet.x),1.); }`,
      'grade',
    );
    return (progs = { tensorP, blurP, brushP, hotP, gradeP });
  };
  if (eager) buildProgs(false);

  let A,
    B,
    T,
    T2,
    H,
    H2,
    fitted = ''; // targets are created the first time the look is switched on
  // A holds the full-size frame; brushwork is worked out at well under one megapixel, whatever the screen
  const fit = (scn, out, cssW, cssH, quality) => {
    const key = [scn.w, scn.h, out.width, out.height].join();
    if (key === fitted) return;
    fitted = key;
    const full = Math.min(1, out.width / scn.w),
      w = Math.round(scn.w * full),
      h = Math.round(scn.h * full),
      k = Math.min(1, Math.sqrt(((lite ? 0.38e6 : 0.48e6) * quality) / (w * h))),
      bw = Math.round(w * k),
      bh = Math.round(h * k);
    sizeTarget(A, w, h);
    unit(11, A.t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, 1);
    unit(11, null);
    sizeTarget(B, bw, bh);
    for (const t of [T, T2]) sizeTarget(t, bw >> 1, bh >> 1);
    for (const t of [H, H2]) sizeTarget(t, Math.ceil(w / 7), Math.ceil(h / 7));
    B.stroke = 3.4 * Math.sqrt((bw * bh) / 1.0e6) * Math.min(1.25, Math.sqrt(1.1e6 / (cssW * cssH)) + 0.15);
  };
  const pass = (P, target, set) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.f);
    gl.viewport(0, 0, target.w, target.h);
    gl.useProgram(P.p);
    set(P.u);
    draw();
  };
  const blur = (a, b, r) => {
    for (const [from, to, x, y] of [
      [a, b, r / a.w, 0],
      [b, a, 0, r / a.h],
    ]) {
      unit(13, from.t);
      pass(progs.blurP, to, (u) => gl.uniform2f(u.uDir, x, y));
    }
    unit(13, a.t);
  };
  // `resolve(target)` draws the anti-aliased scene; returns having drawn the finished picture to the canvas
  function applyLook(resolve, scn, canvas, s) {
    if (!progs) buildProgs(true);
    const { tensorP, brushP, hotP, gradeP } = progs;
    if (!A) [A, B, T, T2, H, H2] = [11, 12, 13, 14, 13, 14].map((u) => makeTarget(u));
    fit(scn, canvas, s.cssW, s.cssH, s.quality);
    for (const u of [11, 12, 13, 14]) unit(u, null);
    resolve(A);
    unit(11, A.t);
    gl.generateMipmap(gl.TEXTURE_2D);
    pass(tensorP, T, (u) => gl.uniform2f(u.uPx, 1 / B.w, 1 / B.h));
    blur(T, T2, 1.35);
    const lod = Math.min(1, Math.max(0, Math.log2(A.w / B.w)));
    pass(brushP, B, (u) => {
      gl.uniform2f(u.uPx, 1 / B.w, 1 / B.h);
      gl.uniform2f(u.uCss, s.cssW, s.cssH);
      gl.uniform1f(u.uRad, B.stroke);
      gl.uniform1f(u.uLod, lod);
    });
    unit(12, B.t);
    unit(13, null);
    pass(hotP, H, (u) => gl.uniform2f(u.uPx, 1 / A.w, 1 / A.h));
    blur(H, H2, 1);
    blur(H, H2, 2);
    pass(gradeP, { f: null, w: canvas.width, h: canvas.height }, (u) => {
      gl.uniform2f(u.uBx, 1 / B.w, 1 / B.h);
      gl.uniform4f(u.uSet, s.amount, s.cssW, s.cssH, s.night);
      gl.uniform1f(u.uClock, s.clock);
      gl.uniform1f(u.uWarm, s.warm);
    });
  }
  applyLook.progs = () => progs;
  return applyLook;
}
