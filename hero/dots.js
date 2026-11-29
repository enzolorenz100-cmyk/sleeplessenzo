/* Dot-Portrait-Hero: Enzo aus ~60.000 Punkten (WebGL, ohne Bibliothek).
   Daten: hero/enzo-dots.bin = 16 Byte Kopf (N, W, H, 0 als uint32) + N x 8 Byte
   (x uint16, y uint16, Tiefe, Helligkeit, Kante, Zufall je uint8). Erzeugt aus einem Foto. */
(function () {
  var root = document.getElementById('dh');
  if (!root) return;
  var cv = root.querySelector('canvas');
  var stick = root.querySelector('.dh-stick');
  var ring = root.querySelector('.dh-ring');
  var num = root.querySelector('.dh-num');
  var lab = root.querySelector('.dh-lab');
  var lamp = root.querySelector('.dh-lamp');
  var bigA = root.querySelector('.dh-big .a');
  var bigB = root.querySelector('.dh-big .b');
  var RM = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Ring aus 96 Punkten (wie im Vorbild)
  var NS = 'http://www.w3.org/2000/svg', circles = [];
  for (var i = 0; i < 96; i++) {
    var a = i / 96 * Math.PI * 2 - Math.PI / 2, c = document.createElementNS(NS, 'circle');
    c.setAttribute('cx', (92 * Math.cos(a)).toFixed(2));
    c.setAttribute('cy', (92 * Math.sin(a)).toFixed(2));
    c.setAttribute('r', '1.6');
    ring.appendChild(c); circles.push(c);
  }
  function progress(p) {
    var n = Math.round(p * 100);
    num.textContent = String(n).padStart(3, '0');
    root.querySelector('.dh-load').setAttribute('aria-valuenow', n);
    for (var i = 0; i < 96; i++) {
      if (i / 96 < p) circles[i].setAttribute('data-on', ''); else circles[i].removeAttribute('data-on');
    }
  }
  progress(0);

  var gl = cv.getContext('webgl', { antialias: false, alpha: true, premultipliedAlpha: true, powerPreference: 'high-performance' });
  if (!gl) { fail('WebGL fehlt'); return; }

  function fail(msg) {
    num.textContent = '—';
    lab.textContent = msg;
    root.setAttribute('data-phase', 'error');
  }

  // Laden mit echtem Fortschritt (Bytes)
  function load() {
    var url = cv.getAttribute('data-src');
    return fetch(url).then(function (r) {
      if (!r.ok) throw new Error('http ' + r.status);
      var total = +r.headers.get('Content-Length') || 0;
      if (!r.body || !r.body.getReader) return r.arrayBuffer();
      var reader = r.body.getReader(), chunks = [], got = 0;
      function pump() {
        return reader.read().then(function (res) {
          if (res.done) {
            var out = new Uint8Array(got), o = 0;
            chunks.forEach(function (c) { out.set(c, o); o += c.length; });
            return out.buffer;
          }
          chunks.push(res.value); got += res.value.length;
          progress(total ? Math.min(1, got / total) : Math.min(0.95, got / 560016));
          return pump();
        });
      }
      return pump();
    });
  }

  var VS = [
    'precision highp float;',
    'attribute vec2 aUV; attribute vec4 aP;',
    'uniform float uTime,uAssemble,uSize,uAspect,uTan,uD,uCamY,uRing,uScroll,uGlint,uShine,uDust,uImgA;',
    'uniform vec2 uHead,uMouse; uniform vec3 uLight;',
    'varying float vB,vA,vG,vS;',
    'mat3 rotY(float a){float c=cos(a),s=sin(a);return mat3(c,0.,-s,0.,1.,0.,s,0.,c);}',
    'mat3 rotX(float a){float c=cos(a),s=sin(a);return mat3(1.,0.,0.,0.,c,s,0.,-s,c);}',
    'void main(){',
    ' float r=aP.w, r2=fract(sin(r*91.7)*43758.5453);',
    ' vec3 p; float b; float edge=aP.z;',
    ' if(aUV.x>1.5){',            // Staub
    '  float t=uTime;',
    '  p=vec3((aUV.y-.5)*9.+sin(t*.2+r*40.)*.15, mod(aP.y*6.+t*(.02+r*.04),6.)-3., -3.+aP.x*4.);',
    '  b=(.08+r*.16)*uDust; edge=0.;',
    '  vG=0.;vS=0.;vA=1.;',
    ' } else {',
    '  vec3 home=vec3((aUV.x-.5)*uImgA*2.,(.5-aUV.y)*2.,aP.x*.42);',
    '  float head=smoothstep(.22,.46,home.y);',
    '  vec3 piv=vec3(.16,.18,0.);',
    '  mat3 R=rotY(uHead.x*(.25+.75*head))*rotX(uHead.y*head);',
    '  home=R*(home-piv)+piv;',
    '  home.z+=sin(uTime*1.4+r*60.)*.006;',
    // Maus schiebt Punkte sanft weg
    '  vec2 d=home.xy-uMouse; float f=exp(-dot(d,d)/.005)*.025*(1.-uScroll);',
    '  home.xy+=normalize(d+1e-4)*f;',
    // Auftritt: vom Ring in Bogen nach Hause
    '  float t=clamp((uAssemble-r*.45)/.55,0.,1.);',
    '  float e=t<.5?4.*t*t*t:1.-pow(-2.*t+2.,3.)/2.;',
    '  float ang=r*6.2831853;',
    '  vec3 st=vec3(cos(ang-1.5707963),-sin(ang-1.5707963)+0.,0.)*uRing*(1.+(r2-.5)*.06)+vec3(0.,uCamY,0.);',
    '  p=mix(st,home,e)+vec3(sin(r*40.+uTime*.3),cos(r*31.),.9+r2*1.4)*sin(e*3.14159)*.45;',
    // Scroll: Porträt zerfällt zu Staub
    '  float s=smoothstep(.3,1.,uScroll);',
    '  vec3 dir=normalize(vec3(cos(r*44.7),sin(r*31.3)*.8+.25,.5+r2));',
    '  p+=dir*s*s*(.5+r2*2.6);',
    // Licht
    '  vec3 tl=uLight-p; float lit=1./(1.+dot(tl,tl)*2.2);',
    '  float br=aP.y;',
    '  b=.05+pow(br,1.7)*1.45+edge*.22+lit*(.25+br*.8);',
    '  b*=(.75+r2*.45);',
    '  float g=smoothstep(.07,0.,abs(home.x-uGlint))*(.25+edge*1.2);',
    '  float band=home.y-home.x*.5-uShine; float sh=exp(-band*band*5.);',
    '  b+=sh*.9+g*1.1;',
    '  vG=g;vS=sh;vA=mix(.6,1.,e)*(1.-s*.85);',
    ' }',
    ' float vz=uD-p.z;',
    ' gl_Position=vec4(p.x/(uTan*uAspect),(p.y-uCamY)/uTan,0.,vz);',
    ' float sz=aUV.x>1.5?uSize*.9*(.5+r):uSize*(.35+aP.y*1.1+r2*r2*.5)*(1.+vS*.5);',
    ' gl_PointSize=vz>.2?sz/vz:0.;',
    ' vB=b;',
    '}'
  ].join('\n');
  var FS = [
    'precision mediump float;',
    'varying float vB,vA,vG,vS;',
    'uniform vec3 uInk,uBlue,uWhite;',
    'void main(){',
    ' vec2 q=gl_PointCoord-.5; float r2=dot(q,q); if(r2>.25)discard;',
    ' float a=exp(-16.*r2)*vA;',
    ' vec3 c=mix(uInk,uWhite,vS*.6); c=mix(c,uBlue,clamp(vG*.85,0.,1.));',
    ' vec3 o=c*vB*a; gl_FragColor=vec4(o,max(o.r,max(o.g,o.b)));',
    '}'
  ].join('\n');

  function sh(type, src) {
    var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }
  var prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS));
  gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { fail('Shader-Fehler'); return; }
  gl.useProgram(prog);
  var U = {};
  ['uTime', 'uAssemble', 'uSize', 'uAspect', 'uTan', 'uD', 'uCamY', 'uRing', 'uScroll', 'uGlint', 'uShine', 'uDust', 'uImgA', 'uHead', 'uMouse', 'uLight', 'uInk', 'uBlue', 'uWhite']
    .forEach(function (n) { U[n] = gl.getUniformLocation(prog, n); });
  gl.uniform3f(U.uInk, 0.80, 0.86, 0.95);       // kühles Weiß
  gl.uniform3f(U.uBlue, 0.04 * 2.2, 0.424 * 2.2, 0.94 * 2.2); // #0A6CF0, für additives Licht angehoben
  gl.uniform3f(U.uWhite, 1, 1, 1);

  var TAN = Math.tan(15 * Math.PI / 180), N = 0, DUST = 900, W = 1, H = 1, D = 8, camY = 0, dpr = 1;

  load().then(function (buf) {
    var hdr = new Uint32Array(buf, 0, 4);
    N = hdr[0]; W = hdr[1]; H = hdr[2];
    var dv = new DataView(buf, 16), uv = new Float32Array((N + DUST) * 2), pp = new Float32Array((N + DUST) * 4);
    for (var i = 0; i < N; i++) {
      var o = i * 8;
      uv[i * 2] = dv.getUint16(o, true) / 65535; uv[i * 2 + 1] = dv.getUint16(o + 2, true) / 65535;
      pp[i * 4] = dv.getUint8(o + 4) / 255; pp[i * 4 + 1] = dv.getUint8(o + 5) / 255;
      pp[i * 4 + 2] = dv.getUint8(o + 6) / 255; pp[i * 4 + 3] = dv.getUint8(o + 7) / 255;
    }
    for (var j = N; j < N + DUST; j++) {
      uv[j * 2] = 2; uv[j * 2 + 1] = Math.random();
      pp[j * 4] = Math.random(); pp[j * 4 + 1] = Math.random(); pp[j * 4 + 2] = 0; pp[j * 4 + 3] = Math.random();
    }
    bind('aUV', uv, 2); bind('aP', pp, 4);
    gl.uniform1f(U.uImgA, W / H);
    progress(1);
    setTimeout(start, RM ? 0 : 380);
  }).catch(function (e) { fail('Konnte nicht laden'); if (window.console) console.warn('[dots]', e); });

  function bind(name, data, size) {
    var b = gl.createBuffer(), loc = gl.getAttribLocation(prog, name);
    gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = stick.clientWidth, h = stick.clientHeight;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    gl.viewport(0, 0, cv.width, cv.height);
    var asp = w / h, imgA = W / H;
    // Porträt (2 Einheiten hoch) füllt ~96 % der Höhe; schmal: Breite passt hinein
    D = Math.max(2 / (0.86 * 2 * TAN), (imgA * 2) / (0.92 * 2 * TAN * asp));
    // Kopf knapp unter der Navigation, Schultern laufen unten aus dem Bild
    var viewH = 2 * D * TAN;
    camY = 1 - viewH / 2 + viewH * 0.115;
    gl.uniform1f(U.uAspect, asp); gl.uniform1f(U.uTan, TAN); gl.uniform1f(U.uD, D);
    gl.uniform1f(U.uCamY, camY);
    gl.uniform1f(U.uSize, 2.1 * dpr * (h / 900) * D);
    gl.uniform1f(U.uRing, 92 * viewH / h);
    pxW = viewH / h;
  }
  var pxW = 0.003;

  // Eingaben
  var mouse = { x: 0, y: 0, on: false, last: 0 }, light = [-1.2, 1.0, 1.6], head = [0, 0], mW = [9, 9];
  stick.addEventListener('pointermove', function (e) {
    var r = stick.getBoundingClientRect();
    mouse.x = (e.clientX - r.left) / r.width * 2 - 1; mouse.y = -((e.clientY - r.top) / r.height * 2 - 1);
    mouse.on = true; mouse.last = performance.now();
    lamp.style.transform = 'translate(' + (e.clientX - r.left) + 'px,' + (e.clientY - r.top) + 'px)';
  });
  stick.addEventListener('pointerleave', function () { mouse.on = false; });

  var scroll = 0;
  function readScroll() {
    var r = root.getBoundingClientRect(), span = r.height - window.innerHeight;
    scroll = span > 0 ? Math.min(1, Math.max(0, -r.top / span)) : 0;
  }
  window.addEventListener('scroll', readScroll, { passive: true });

  var visible = true;
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (es) { visible = es[0].isIntersecting; if (visible) kick(); }).observe(root);
  }

  var t0 = 0, last = 0, raf = 0, started = false, readySet = false, nextGlint = 4.6;
  function start() {
    started = true; resize(); readScroll();
    window.addEventListener('resize', resize);
    gl.clearColor(0, 0, 0, 0);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    t0 = performance.now(); last = t0;
    if (RM) { root.setAttribute('data-phase', 'ready'); }
    kick();
  }
  function kick() { if (started && !raf) raf = requestAnimationFrame(frame); }
  function ease(v, tgt, rate, dt) { return v + (tgt - v) * (1 - Math.exp(-dt * rate)); }

  function frame(now) {
    raf = 0;
    var dt = Math.min(0.05, (now - last) / 1000); last = now;
    var t = (now - t0) / 1000;
    var asm = RM ? 1 : Math.min(1, t / 2.6);
    if (!readySet && asm > 0.55) { readySet = true; root.setAttribute('data-phase', 'ready'); }
    var sc = RM ? 0 : scroll;

    // Ziel für Licht und Kopf
    var viewH = 2 * D * TAN, asp = cv.width / cv.height;
    var lx, ly, hx, hy;
    var idle = !mouse.on || (now - mouse.last > 6000);
    if (!idle) {
      lx = mouse.x * viewH * asp / 2 * (D - 1.4) / D; ly = camY + mouse.y * viewH / 2 * (D - 1.4) / D;
      hx = 0.14 * mouse.x; hy = 0.07 * mouse.y;
      mW[0] = mouse.x * viewH * asp / 2; mW[1] = camY + mouse.y * viewH / 2;
    } else {
      lx = 1.3 * Math.sin(0.45 * t); ly = 0.45 + 0.6 * Math.cos(0.33 * t);
      hx = 0.07 * Math.sin(0.45 * t); hy = 0.03 * Math.cos(0.33 * t);
      mW[0] = 9; mW[1] = 9;
    }
    if (RM) { hx = 0; hy = 0; light = [lx, ly, 1.4]; }
    else {
      light[0] = ease(light[0], lx, 5, dt); light[1] = ease(light[1], ly, 5, dt); light[2] = 1.4;
      head[0] = ease(head[0], hx + sc * 0.22, idle ? 1.5 : 3, dt); head[1] = ease(head[1], hy - sc * 0.15, idle ? 1.5 : 3, dt);
    }

    var shine = 99, glint = -9;
    if (!RM) {
      if (t > 2.34 && t < 4.54) { var s = (t - 2.34) / 2.2; shine = 1.6 - (1 - (1 - s) * (1 - s)) * 4.2; }
      if (t > nextGlint + 0.9) nextGlint += 4.2;
      if (t > nextGlint) { var g = (t - nextGlint) / 0.9; glint = -0.6 + g * 1.4; }
    }

    gl.uniform1f(U.uTime, RM ? 0 : t);
    gl.uniform1f(U.uAssemble, asm);
    gl.uniform1f(U.uScroll, sc);
    gl.uniform1f(U.uGlint, glint);
    gl.uniform1f(U.uShine, shine);
    gl.uniform1f(U.uDust, RM ? 1 : Math.min(1, t / 2));
    gl.uniform2f(U.uHead, RM ? 0 : head[0], RM ? 0 : -head[1]);
    gl.uniform2f(U.uMouse, mW[0], mW[1]);
    gl.uniform3f(U.uLight, light[0], light[1], light[2]);

    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.POINTS, 0, N + DUST);

    // Riesentext wandert beim Scrollen auseinander
    if (bigA) { bigA.style.transform = 'translateX(' + (-sc * 18) + 'vw)'; bigB.style.transform = 'translateX(' + (sc * 18) + 'vw)'; }
    root.style.setProperty('--sc', sc.toFixed(3));

    if (visible && !(RM && t > 0.2)) raf = requestAnimationFrame(frame);
  }
  // reduzierte Bewegung: bei Größenänderung neu zeichnen
  if (RM) window.addEventListener('resize', function () { t0 = performance.now(); kick(); });
})();
