// The particle cloud. Raw WebGL, no libraries. Each section names a shape; scrolling blends between them.
(() => {
  const cv = document.getElementById('field')
  const gl = cv.getContext('webgl', { alpha: true, antialias: false, premultipliedAlpha: false })
  if (!gl) return
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches
  const small = innerWidth < 821, stacked = matchMedia('(max-width:560px),(max-width:820px) and (min-height:501px)')
  const N = small ? 12000 : 26000
  let s = 7; const R = () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }
  const gauss = () => Math.sqrt(-2 * Math.log(R() + 1e-9)) * Math.cos(6.28318 * R())
  const O = [1, .482, .224], I = [.624, .89, .863], S = [.94, .81, .48], D = [.2, .4, .46]
  const make = f => { const p = new Float32Array(N * 3), c = new Float32Array(N * 3); for (let i = 0; i < N; i++) { const [x, y, z, k] = f(i); p.set([x, y, z], i * 3); c.set(k, i * 3) } return { p, c } }
  const sphere = () => { const u = 2 * R() - 1, a = 6.28318 * R(), r = Math.sqrt(1 - u * u); return [r * Math.cos(a), u, r * Math.sin(a)] }

  // Four seams: two rings and a curve on each side.
  const seam = i => { const j = i % 4, g = 6.28318 * R(), c = Math.cos(g), n = Math.sin(g); if (j === 0) return [0, c, n]; if (j === 1) return [c, 0, n]; const y = .6813 * c, x = .5 + .5 * y * y; return [j === 2 ? x : -x, y, Math.sign(n) * Math.sqrt(Math.max(0, 1 - x * x - y * y))] }
  const ball = () => make(i => i % 10 < 3 ? [...seam(Math.floor(i / 10)).map(v => v * (1.005 + .012 * R())), I] : [...sphere(), O])

  // Baseball: the seam is a closed curve on the sphere, with little stitches crossing it.
  const W0 = [.95, .97, .94]
  const seamAt = t => [.75 * Math.sin(t) + .25 * Math.sin(3 * t), .75 * Math.cos(t) - .25 * Math.cos(3 * t), .866 * Math.sin(2 * t)]
  const baseball = () => make(i => {
    if (i % 10 > 3) return [...sphere(), W0.map(v => v * (.55 + .4 * R()))]
    const st = i % 10 < 3, t = 6.28318 * (st ? Math.floor(R() * 108) / 108 : R()), p = seamAt(t), n = seamAt(t + .01), d = n.map((v, j) => v - p[j]), l = Math.hypot(...d)
    const c = [p[1] * d[2] - p[2] * d[1], p[2] * d[0] - p[0] * d[2], p[0] * d[1] - p[1] * d[0]].map(v => v / l), w = st ? R() * 2 - 1 : 0
    const q = p.map((v, j) => v + c[j] * w * .085 + d[j] / l * Math.abs(w) * .04), m = Math.hypot(...q) / 1.015
    return [...q.map(v => v / m), O]
  })

  // Well-rounded: six sides. A side that is off stays caved in; all six on makes a true sphere.
  const AX = [[0, 0, 1], [1, 0, 0], [0, 1, 0], [-1, 0, 0], [0, -1, 0], [0, 0, -1]], TINT = [O, I, S, O, W0, I]
  const round = bits => make(i => {
    const y = 1 - 2 * (i + .5) / N, a = i * 2.399963, q = Math.sqrt(1 - y * y), p = [q * Math.cos(a), y, q * Math.sin(a)]
    const w = AX.map(v => Math.exp(7 * (v[0] * p[0] + v[1] * p[1] + v[2] * p[2]))), T = w.reduce((a, b) => a + b)
    let on = 0, k = 0; w.forEach((v, j) => { if (bits[j] === '1') on += v / T; if (v > w[k]) k = j })
    const rad = .3 + .7 * on, dir = AX[k], hot = bits[k] === '1'
    return [p[0] * rad, p[1] * rad, p[2] * rad, hot ? TINT[k] : [.34, .6, .64]]
  })

  // Half court in feet, drawn from real NBA dimensions.
  const court = () => {
    const q = 1 / 27, line = (x1, z1, x2, z2) => ({ n: Math.hypot(x2 - x1, z2 - z1), f: t => [x1 + (x2 - x1) * t, 0, z1 + (z2 - z1) * t] })
    const arc = (cx, cz, r, a, b, y = 0) => ({ n: r * Math.abs(b - a), f: t => { const g = a + (b - a) * t; return [cx + r * Math.cos(g), y, cz + r * Math.sin(g)] } })
    const th = Math.acos(22 / 23.75), zc = 5.25 + 23.75 * Math.sin(th)
    const L = [line(-25, 0, 25, 0), line(-25, 47, 25, 47), line(-25, 0, -25, 47), line(25, 0, 25, 47), line(-8, 0, -8, 19), line(8, 0, 8, 19), line(-8, 19, 8, 19), arc(0, 19, 6, 0, 6.283), line(-22, 0, -22, zc), line(22, 0, 22, zc), arc(0, 5.25, 23.75, th, Math.PI - th), arc(0, 5.25, 4, 0, Math.PI), arc(0, 47, 6, Math.PI, 6.283)]
    const T = L.reduce((a, l) => a + l.n, 0)
    const shots = Array.from({ length: 46 }, () => { const g = .15 + 2.84 * R(), d = R() < .5 ? 24 + 2 * R() : 4 + 15 * R(); return [Math.max(-24, Math.min(24, d * Math.cos(g))), 5.25 + d * Math.sin(g), d] })
    return make(i => {
      let p, k
      if (i % 10 < 5) { let r = R() * T, l = L[0]; for (l of L) { if (r < l.n) break; r -= l.n } p = l.f(R()); k = I }
      else if (i % 40 === 5) { const g = 6.283 * R(); p = [.95 * Math.cos(g), 10, 5.25 + .95 * Math.sin(g)]; k = S }
      else if (i % 40 === 15) { p = [6 * R() - 3, 9.5 + 3.5 * R(), 4]; k = S }
      else { const [x, z, d] = shots[i % 46], t = R(), h = 7 + d * .42; p = [x * (1 - t), 7 + 3 * t + 4 * (h - 4) * t * (1 - t) * .75, z + (5.25 - z) * t]; k = O }
      return [p[0] * q, p[1] * q - .45, (p[2] - 22) * q, k]
    })
  }

  // Guesses circling in on one player: warmer means closer.
  const search = () => make(i => {
    if (i % 12 === 0) { const p = sphere(); return [p[0] * .1, p[1] * .1, p[2] * .1, S] }
    const ring = 1 + i % 7, r = .16 + ring * .145 + gauss() * .012, a = 6.283 * R(), m = ring / 7
    return [r * Math.cos(a), gauss() * .012 + .05 * Math.sin(3 * a + ring), r * Math.sin(a), O.map((v, j) => v + (I[j] - v) * Math.max(0, m * 1.3 - .3))]
  })

  // A stack of simulated games: how far each one was won or lost by.
  const games = () => {
    const B = 27, h = Array.from({ length: B }, (_, b) => Math.exp(-(((b - 14.2) / 5) ** 2) / 2)), T = h.reduce((a, b) => a + b)
    return make(() => { let r = R() * T, b = 0; while (b < B - 1 && r > h[b]) r -= h[b++]; return [(b - 13) * .078 + (R() - .5) * .058, h[b] * R() * 1.45 - .75, (R() - .5) * .3, b >= 13 ? O : I] })
  }

  const football = () => make(i => {
    const k = i % 20; let x = 2 * R() - 1, a = 6.283 * R(), c = O
    if (k < 2) { x = (R() < .5 ? -1 : 1) * (.62 + .05 * R()); c = I }
    const rad = x => .6 * Math.pow(1 - x * x, .72)
    if (k === 2) { a = 1.5708; x = .7 * R() - .35; c = I }
    if (k === 3) { x = (Math.floor(R() * 8) - 3.5) * .085; a = 1.5708 + (R() - .5) * .32; c = I }
    const r = rad(x) * (c === I ? 1.02 : 1); return [x * 1.15, r * Math.sin(a), r * Math.cos(a), c]
  })

  // Real counts from the Northeastern sustainability network: people per theme.
  const themes = () => {
    const G = [[[71, 140, 80, 84, 59, 2], S], [[57, 77, 140, 70, 49, 105, 248, 21, 42], I], [[185, 8, 29, 45, 27], O]], C = []
    G.forEach(([ns, k], g) => ns.forEach(n => { const p = sphere(); C.push({ n, k, r: Math.cbrt(n) * .043, p: [p[0] * .35 + (g - 1) * .7, p[1] * .5, p[2] * .35] }) }))
    for (let it = 0; it < 300; it++) for (const a of C) { for (const b of C) { if (a === b) continue; const d = a.p.map((v, j) => v - b.p[j]), l = Math.hypot(...d) || .01, o = a.r + b.r + .05 - l; if (o > 0) for (let j = 0; j < 3; j++) { a.p[j] += d[j] / l * o * .3; b.p[j] -= d[j] / l * o * .3 } } a.p = a.p.map(v => v * .997) }
    const T = C.reduce((a, c) => a + c.n, 0)
    return make(() => { let r = R() * T, c; for (c of C) { if (r < c.n) break; r -= c.n } const p = sphere(), m = .82 + .18 * R(); return [c.p[0] + p[0] * c.r * m, c.p[1] + p[1] * c.r * m, c.p[2] + p[2] * c.r * m, c.k] })
  }

  const floor = () => make(() => { const x = 5 * R() - 2.5, z = 4 * R() - 2; return [x, -.75 + .1 * Math.sin(x * 2.4 + z) + .08 * Math.cos(z * 3), z, R() < .08 ? O : D] })

  // Samples dots from a picture: bright areas get more dots. Used for the initials and, later, Josh's face.
  const fromPixels = (draw, isPhoto) => {
    const W = 260, H = 300, c = document.createElement('canvas'); c.width = W; c.height = H
    const x = c.getContext('2d', { willReadFrequently: true }); draw(x, W, H)
    const d = x.getImageData(0, 0, W, H).data, lum = i => d[i * 4 + 3] / 255 * (.3 * d[i * 4] + .59 * d[i * 4 + 1] + .11 * d[i * 4 + 2]) / 255
    return make(() => {
      let i = 0, l = 0
      for (let t = 0; t < 400; t++) { i = Math.floor(R() * W * H); l = lum(i); if (isPhoto) { const ex = (i % W / W - .5) / .5, ey = (i / W / H - .5) / .5; if (ex * ex + ey * ey > 1) continue } if (R() < (isPhoto ? l ** 1.7 : l)) break }
      const px = (i % W + R()) / W - .5, py = .5 - (Math.floor(i / W) + R()) / H
      return [px * 1.75, py * 2, isPhoto ? (l - .5) * .35 : (R() - .5) * .22, isPhoto ? (l > .62 ? [1, .9, .8] : l > .3 ? O : I) : R() < .82 ? O : I]
    })
  }
  const initials = () => fromPixels((x, W, H) => { x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '900 150px Anybody, sans-serif'; x.fillText('JM', W / 2, H / 2, W * .96) })

  // A phone mid-swing: its outline, a glowing screen, and the path it just took.
  const phone = () => make(i => {
    const turn = (x, y, g) => [x * Math.cos(g) - y * Math.sin(g), x * Math.sin(g) + y * Math.cos(g)]
    if (i % 10 < 3) { const g = -.5 - 2.1 * R(), r = 1.12 + gauss() * .02 + (i % 3) * .1, f = 1 - (-.5 - g) / 2.1; return [r * Math.sin(-g) - .62, r * Math.cos(g) * .9 + .1, gauss() * .02, R() < f ? O : D] }
    const w = .36, h = .74, edge = i % 10 < 7; let x, y
    if (edge) { const t = R() * (4 * (w + h)); [x, y] = t < 2 * w ? [t - w, h] : t < 4 * w ? [t - 3 * w, -h] : t < 4 * w + 2 * h ? [w, t - 4 * w - h] : [-w, t - 4 * w - 3 * h]; const k = 1 - .1 * Math.max(0, Math.abs(x) / w + Math.abs(y) / h - 1.8) * 5; x *= k; y *= k }
    else { x = (2 * R() - 1) * w * .82; y = (2 * R() - 1) * h * .84 }
    const [a, b] = turn(x, y, .38); return [a, b, (edge ? (R() - .5) * .14 : .08), edge ? I : S]
  })

  // A play button.
  const play = () => make(i => {
    if (i % 5 < 2) { const g = 6.283 * R(), r = .92 + gauss() * .012; return [r * Math.cos(g), r * Math.sin(g), (R() - .5) * .12, I] }
    let a = R(), b = R(); if (a + b > 1) { a = 1 - a; b = 1 - b }
    return [-.3 + .82 * a, .48 - .96 * b - .48 * a, (R() - .5) * .26, O]
  })

  // A hurricane from above: arms winding into a calm eye.
  const hurricane = () => make(i => {
    const u = Math.sqrt(R()), r = .13 + .98 * u, arm = i % 4, stray = i % 7 === 0
    const g = stray ? 6.283 * R() : arm * 1.5708 + 3.4 * Math.log(r / .13) * .62 + gauss() * (.1 + .16 * u)
    return [r * Math.cos(g), gauss() * .035 * (1.4 - u) + .14 * (1 - u), r * Math.sin(g), stray ? D : u < .3 ? S : arm % 2 ? I : O]
  })

  const makers = { ball, phone, play, hurricane, baseball, court, search, games, football, themes, floor, portrait: initials }, cache = {}
  const shape = n => cache[n] || (cache[n] = n.startsWith('round') ? round(n.slice(6)) : makers[n]())
  if (window.SITE && SITE.FACE) { const im = new Image(); im.onload = () => { cache.portrait = fromPixels((x, W, H) => { const k = Math.max(W / im.width, H / im.height); x.drawImage(im, (W - im.width * k) / 2, (H - im.height * k) / 2, im.width * k, im.height * k) }, true); up = ''; ask() }; im.src = SITE.FACE }
  else document.fonts && document.fonts.load('900 150px Anybody').then(() => { delete cache.portrait; up = ''; ask() }).catch(() => {})

  const sh = (t, src) => { const o = gl.createShader(t); gl.shaderSource(o, src); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(o)); return o }
  const P = gl.createProgram()
  gl.attachShader(P, sh(gl.VERTEX_SHADER, `attribute vec3 a,b,ca,cb;attribute float e;uniform float m,t,z,px,dim,sw;uniform vec2 r,o,v;varying vec4 c;
  void main(){float k=smoothstep(0.,1.,clamp(m*1.6-e*.6,0.,1.));vec3 p=mix(a,b,k);float w=sin(k*3.14159);
  p+=w*sw*vec3(sin(e*91.+t*.4),cos(e*57.+t*.3),sin(e*133.));
  p.xz=mat2(cos(r.x),-sin(r.x),sin(r.x),cos(r.x))*p.xz;p.yz=mat2(cos(r.y),sin(r.y),-sin(r.y),cos(r.y))*p.yz;
  float d=3.6/(3.6-p.z);gl_Position=vec4(p.xy*d*z*v+o,0.,1.);if(p.z>3.)gl_Position=vec4(9.);
  gl_PointSize=clamp(px*d*(.75+e*.6),1.,9.);c=vec4(mix(ca,cb,k),clamp(.68+p.z*.62,.1,1.)*dim);}`))
  gl.attachShader(P, sh(gl.FRAGMENT_SHADER, 'precision mediump float;varying vec4 c;void main(){float d=length(gl_PointCoord-.5);if(d>.5)discard;gl_FragColor=vec4(c.rgb,c.a*smoothstep(.5,.32,d));}'))
  gl.linkProgram(P); gl.useProgram(P); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
  const U = n => gl.getUniformLocation(P, n), u = {}; for (const n of ['m', 't', 'z', 'px', 'dim', 'sw', 'r', 'o', 'v']) u[n] = U(n)
  const buf = {}; for (const [n, k] of [['a', 3], ['b', 3], ['ca', 3], ['cb', 3], ['e', 1]]) { buf[n] = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf[n]); const l = gl.getAttribLocation(P, n); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, k, gl.FLOAT, false, 0, 0) }
  const put = (n, d) => { gl.bindBuffer(gl.ARRAY_BUFFER, buf[n]); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW) }
  put('e', Float32Array.from({ length: N }, R))

  // Resting tilt for each shape: [yaw, pitch, size, spin speed]
  const pose = { phone: [-.25, .08, .78, 0], play: [-.3, .1, .74, 0], hurricane: [.2, .85, .7, .5], baseball: [.4, .25, .8, .22], round: [.55, .3, .8, .2], ball: [.5, .3, .8, .22], court: [.5, .5, .72, .06], search: [0, .75, .74, .16], games: [-.35, .12, .8, 0], football: [.5, .3, .74, .25], themes: [.2, .12, .8, .12], floor: [0, .1, 1, 0], portrait: [-.12, 0, .74, 0] }
  const secs = [...document.querySelectorAll('[data-shape]')]
  let W, H, up = '', spin = 0, vel = 0, tilt = 0, last = 0, mx = 0, my = 0, req = 0, wide
  const size = () => { W = innerWidth; H = cv.clientHeight; wide = !stacked.matches; const d = Math.min(devicePixelRatio || 1, 2); cv.width = W * d; cv.height = H * d; gl.viewport(0, 0, cv.width, cv.height); ask() }
  const place = (el, as) => { const n = as || el.dataset.shape, q = pose[n.split(':')[0]], fl = n === 'floor'; return { n, q, x: fl || !wide ? 0 : el.dataset.side === 'left' ? -.48 : .48, y: fl || wide ? 0 : .42, z: q[2] * (wide || fl ? 1 : .5), dim: fl ? .5 : 1 } }
  const mix = (a, b, k) => a + (b - a) * k, ease = k => k * k * (3 - 2 * k)

  // Change a section's shape in place (used by the baseball simulator and the well-rounded ball).
  let morph = null
  window.FIELD = { set(el, name, swirl = .55) { if (el.dataset.shape === name) return; morph = { el, from: el.dataset.shape, t: 0, swirl }; el.dataset.shape = name; ask() } }

  function frame(now) {
    req = 0
    const dt = Math.min(.05, (now - last) / 1000 || 0); last = now
    const mid = innerHeight * .5; let i = 0
    while (i < secs.length - 1 && secs[i + 1].getBoundingClientRect().top < mid * 1.75) i++
    // Blend while the boundary between two sections crosses the screen.
    const top = secs[i].getBoundingClientRect().top, k0 = i ? Math.max(0, Math.min(1, (mid * 1.75 - top) / (innerHeight * .62))) : 1
    if (morph && (morph.el !== secs[i] || k0 < 1 || (morph.t += dt / 1.1) >= 1 || still)) morph = null
    const A = morph ? place(secs[i], morph.from) : place(secs[Math.max(0, i - 1)]), B = place(secs[i]), k = morph ? morph.t : still ? +(k0 > .5) : k0, e = ease(k), id = A.n + B.n
    if (id !== up) { up = id; const a = shape(A.n), b = shape(B.n); put('a', a.p); put('ca', a.c); put('b', b.p); put('cb', b.c) }
    vel *= .95; spin += vel; if (!still) spin += dt * mix(A.q[3], B.q[3], e)
    const held = mix(+(A.q[3] > 0), +(B.q[3] > 0), e)
    const w = wide ? Math.min(1, W / H / 1.75) : Math.min(1, W / H * 2.1), z = mix(A.z, B.z, e) * w
    gl.uniform1f(u.m, k); gl.uniform1f(u.t, still ? 0 : now / 1000); gl.uniform1f(u.z, z)
    gl.uniform1f(u.px, (wide ? 2.9 : 2.1) * cv.width / W); gl.uniform1f(u.sw, morph ? morph.swirl : .55); gl.uniform1f(u.dim, mix(A.dim, B.dim, e))
    // spin is wrapped so shapes that sit still always face forward
    const turn = Math.atan2(Math.sin(spin), Math.cos(spin)) * held
    gl.uniform2f(u.r, mix(A.q[0], B.q[0], e) + turn + mx * .16, mix(A.q[1], B.q[1], e) + tilt * held + my * .1)
    gl.uniform2f(u.o, mix(A.x, B.x, e), mix(A.y, B.y, e)); gl.uniform2f(u.v, H / W, 1)
    gl.clear(gl.COLOR_BUFFER_BIT); gl.drawArrays(gl.POINTS, 0, N)
    if (!still && !document.hidden) ask()
  }
  function ask() { if (!req) req = requestAnimationFrame(frame) }
  let drag = null
  addEventListener('pointermove', e => { if (still) return; if (e.pointerType === 'mouse') { mx = e.clientX / W * 2 - 1; my = e.clientY / H * 2 - 1 } if (drag) { vel = (e.clientX - drag.x) * .0016; tilt = Math.max(-.7, Math.min(.7, tilt + (e.clientY - drag.y) * .004)); drag = { x: e.clientX, y: e.clientY } } })
  addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse' || e.target.closest('a,button,input,label,summary,p,h1,h2,h3,dl,figure,form')) return; drag = { x: e.clientX, y: e.clientY }; e.preventDefault(); document.body.style.cursor = 'grabbing' })
  addEventListener('pointerup', () => { drag = null; document.body.style.cursor = '' })
  addEventListener('resize', size); addEventListener('scroll', ask, { passive: true }); document.addEventListener('visibilitychange', ask)
  size()
})()
