const $ = s => document.querySelector(s)
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches

// Name: letters near the cursor get wider, the rest get narrower, so the word keeps its length.
const words = [...document.querySelectorAll('.stretch')].map(w => { w.innerHTML = [...w.textContent].map(c => `<i>${c}</i>`).join(''); return [...w.children] })
// Each word's background flips between two invisible values so the browser repaints its whole (tall) box each step. Without that, slivers of the old letters can stay behind.
let flip = 0
const stretch = f => { flip ^= 1; for (const w of document.querySelectorAll('.stretch')) w.style.backgroundColor = flip ? '#0a202701' : '#0a202702'; words.forEach(ls => { const g = ls.map((_, i) => f((i + .5) / ls.length)), avg = g.reduce((a, b) => a + b) / g.length; ls.forEach((l, i) => l.style.setProperty('--wd', Math.max(50, Math.min(150, 100 + (g[i] - avg) * 90)).toFixed(1))) }) }
if (!calm) {
  let t0 = 0; const intro = t => { t0 = t0 || t; const k = Math.min(1, (t - t0) / 1600), c = -.3 + 1.6 * k; stretch(x => Math.exp(-(((x - c) / .25) ** 2))); if (k < 1) requestAnimationFrame(intro); else { stretch(() => 0); setTimeout(() => stretch(() => 0), 60) } }
  requestAnimationFrame(intro)
  if (matchMedia('(hover:hover)').matches) $('#hero').addEventListener('pointermove', e => { const r = $('h1').getBoundingClientRect(), c = (e.clientX - r.left) / Math.min(r.width, innerWidth * .4); stretch(x => Math.exp(-(((x - c) / .3) ** 2))) })
}

// Power mix: 100 dots
$('#mix').innerHTML = Array.from({ length: 100 }, (_, i) => `<i class="${i < 57 ? 'g' : i < 67 ? 'r' : ''}"></i>`).join('')

// Baseball simulator. Runs follow a negative binomial, which spreads out more than a coin-flip model, like real scores do.
const cdf = m => { const v = 1.1, r = m / v, p = 1 / (1 + v); let q = p ** r, s = q; const out = [s]; for (let k = 1; k < 40; k++) { q *= (k - 1 + r) / k * (1 - p); s += q; out.push(s) } return out }
const pick = c => { const u = Math.random(); let k = 0; while (k < 39 && u > c[k]) k++; return k }
let run = 0
function draw(b, n) {
  const max = Math.max(...b, 1), w = 620 / 21
  $('#hist').innerHTML = b.map((v, i) => { if (i === 10) return ''; const h = Math.max(3, v / max * 145); return `<rect x="${i * w + 2}" y="${150 - h}" width="${w - 4}" height="${h}" rx="3" fill="${i > 10 ? '#ff7b39' : '#9fe3dc'}"/>` }).join('') +
    '<text x="0" y="178">Away wins by 10+</text><text x="310" y="178" text-anchor="middle">1-run games</text><text x="620" y="178" text-anchor="end">Home wins by 10+</text>'
}
function play() {
  const id = ++run, H = +$('#h').value, A = +$('#a').value, ch = cdf(H), ca = cdf(A), xh = cdf(H / 9), xa = cdf(A / 9), b = Array(21).fill(0), T = 100000; let n = 0, win = 0
  const step = () => {
    if (id !== run) return
    for (let i = 0; i < (calm ? T : 2500); i++) { let d = pick(ch) - pick(ca); while (!d) d = pick(xh) - pick(xa); if (d > 0) win++; b[Math.max(-10, Math.min(10, d)) + 10]++; n++ }
    draw(b, n)
    if (n < T) { $('#res').textContent = `${n.toLocaleString()} games played`; requestAnimationFrame(step) }
    else $('#res').textContent = `Home wins ${(win / T * 100).toFixed(1)}%, away wins ${(100 - win / T * 100).toFixed(1)}%.`
  }
  step()
  if (window.FIELD) FIELD.set($('#mlb'), 'games', .9)
}
draw(Array(21).fill(0), 0)
$('#sim').addEventListener('submit', e => { e.preventDefault(); play() })
for (const k of ['h', 'a']) $('#' + k).addEventListener('input', e => { $('#' + k + 'o').textContent = (+e.target.value).toFixed(1) })

// Well-rounded ball: each side is something real.
const SIDES = [
  ['Code', 'The games and models on this page are live, from an NBA auction game to a baseball simulator.'],
  ['AI', 'I put Gemini to work sorting 4,500+ news stories at my co-op and answering questions on my NFL site. My master\'s will be in AI.'],
  ['Basketball', 'I play it, coach it, referee it and build games about it.'],
  ['Baseball', 'I tested whether hot hitters stay hot. They didn\'t: .240 the next game, against .248 for hitters on a normal stretch. So I took hot streaks out of my model.'],
  ['Teaching', 'I helped teach intro data science to 240+ students.'],
  ['Business', 'I grew a basketball page to 50 million+ views and got paid brand deals from it. Before that I led a team of 4 interns at a startup.'],
]
const on = [1, 0, 0, 0, 0, 0]
$('#sides').innerHTML = SIDES.map(([n], i) => `<button type="button" aria-pressed="${!i}" data-i="${i}">${n}</button>`).join('')
$('#say').textContent = SIDES[0][1]
$('#sides').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return
  const i = +b.dataset.i; on[i] ^= 1; b.setAttribute('aria-pressed', !!on[i])
  const n = on.reduce((a, c) => a + c)
  $('#say').textContent = (on[i] ? SIDES[i][1] : `Without ${SIDES[i][0] === 'AI' ? 'AI' : SIDES[i][0].toLowerCase()}, that side caves in.`) + (n === 6 ? ' That\'s all six, and now it rolls.' : '')
  if (window.FIELD) FIELD.set($('#round'), 'round:' + on.join(''), .06)
})

// Experience map: [lane, short label, title, place, dates, start, end, details]. Dates are decimal years.
const Y0 = 2022, Y1 = 2027, m = (y, mo) => y + mo / 12
const LANES = ['Data and AI', 'Sports', 'Business and media', 'Retail and food']
const JOBS = [
  [0, 'Research co-op', 'AI Research Assistant Co-op', 'Northeastern Sustainability Incubator', 'Jun to Dec 2026', m(2026, 5), m(2026, 12), 'Built data tools for the university\'s sustainability office: a public map of 506 faculty and staff, a map of 7,800+ courses, an automatic news tracker, and a model trained on about 5,000 courses that suggests sustainability labels for staff to check.'],
  [0, 'Teaching assistant', 'Teaching Assistant, Foundations of Data Science', 'Khoury College, Northeastern', 'Jan to May 2026', m(2026, 0), m(2026, 5), 'Taught, graded and proctored for 240+ students across 3 sections, covering Python and linear algebra.'],
  [1, 'Referee', 'Intramural Sports Official', 'Northeastern', 'May 2025 to now', m(2025, 4), Y1, 'Referee basketball and flag football, make the calls in real time, and keep games running.'],
  [1, 'USC sports events', 'Recreational Sports Production Manager', 'Trojan Event Services, USC', 'Dec 2023 to May 2024', m(2023, 11), m(2024, 5), 'Scheduled 330+ events on USC\'s courts and fields for 800 clients, and helped run 5 special events.'],
  [1, 'Boston Hurricanes', 'Volunteer Assistant Coach', 'Boston Hurricanes youth basketball', 'clinics since Sep 2019, coaching since 2021', m(2019, 8), Y1, 'Help run free clinics in Malden, Quincy and Chinatown, coach players ages 10 to 18, and help organize 1 to 3 tournaments a year.'],
  [2, 'Jomo Hoops', 'Founder and Content Creator', 'Jomo Hoops', 'Jul 2024 to Jul 2025, with a few posts since', m(2024, 6), m(2025, 7), 'Started and ran a basketball page on Instagram, TikTok and YouTube: 50 million+ views, about 20,000 followers, and paid deals with Ballogy, HoopFuel and Taller.'],
  [2, 'Growth Street', 'Business Development Intern', 'Growth Street', 'Jun to Aug 2024', m(2024, 5), m(2024, 8), 'Researched 700 possible school and university clients, reached out to 150+, and led a team of 4 interns at an early-stage startup.'],
  [2, 'Luxe Grillz', 'Marketing Intern', 'Luxe Grillz, Los Angeles', 'Dec 2023 to Mar 2024', m(2023, 11), m(2024, 3), 'Emailed 200+ possible clients for a custom grillz business, which led to 10 bookings, and wrote 7 published articles.'],
  [3, 'DICK\'S', 'Footwear Operations Associate', 'DICK\'S Sporting Goods, Boston', 'Jun 2025 to Apr 2026', m(2025, 5), m(2026, 4), 'Kept the shoe wall and the back room stocked, helped people find the right pair, and unloaded shipments.'],
  [3, 'Ginger Exchange', 'Front of House', 'Ginger Exchange, Watertown', 'Jan to Jul 2023', m(2023, 0), m(2023, 7), 'Took orders in person and by phone, ran the register, and worked with the kitchen to get food out faster.'],
  [3, 'Shaw\'s', 'Store Associate', 'Shaw\'s Supermarkets, Belmont', 'Jun to Sep 2022', m(2022, 5), m(2022, 9), 'Stocked shelves and coolers, kept the aisles neat and helped customers.'],
]
const pc = y => (Math.max(Y0, y) - Y0) / (Y1 - Y0) * 100
$('#chart').innerHTML = `<div class="yrs" aria-hidden="true">${[2022, 2023, 2024, 2025, 2026].map(y => `<span style="left:${pc(y)}%">${y}</span>`).join('')}</div>` +
  LANES.map((n, l) => `<div class="lane l${l}"><h3>${n}</h3>${JOBS.map((j, i) => j[0] !== l ? '' : `<button type="button" data-i="${i}" aria-label="${j[2]}, ${j[3]}, ${j[4]}"><i style="left:${pc(j[5])}%;width:${pc(j[6]) - pc(j[5])}%"${j[5] < Y0 ? ' class="early"' : ''}></i><span style="${j[5] < Y0 ? 'left:14px' : pc(j[5]) > 45 ? `right:${100 - pc(j[5])}%` : `left:${pc(j[6])}%`}"${j[5] < Y0 ? ' class="in"' : ''}>${j[1]}${j[5] < Y0 ? ', since 2019' : ''}</span></button>`).join('')}</div>`).join('')
const show = i => { const [l, , t, p, d, , , x] = JOBS[i]; $('#job').className = 'job l' + l; $('#job').innerHTML = `<small>${LANES[l]}</small><h3>${t}</h3><p class="where">${p}<br>${d}</p><p>${x}</p>`; for (const b of document.querySelectorAll('#chart button')) b.setAttribute('aria-pressed', +b.dataset.i === i) }
$('#chart').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; show(+b.dataset.i)
  // When the card sits under the chart, bring it on screen.
  if (getComputedStyle($('#job')).position === 'static') $('#job').scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' }) })
show(0)

// Photos
if (SITE.PHOTOS.length) { const g = $('#gallery'); g.hidden = false; for (const { src, text } of SITE.PHOTOS) { const f = document.createElement('figure'), im = new Image(), c = document.createElement('figcaption'); im.src = src; im.alt = text; im.loading = 'lazy'; c.textContent = text; f.append(im, c); g.append(f) } }


// A YouTube video loads only when it is tapped, then plays in place.
for (const a of document.querySelectorAll('[data-yt]')) a.addEventListener('click', e => {
  if (e.metaKey || e.ctrlKey || e.shiftKey) return
  e.preventDefault()
  const box = document.createElement('div'), f = document.createElement('iframe')
  box.className = 'tall'
  f.src = `https://www.youtube-nocookie.com/embed/${a.dataset.yt}?autoplay=1&playsinline=1&rel=0`
  f.title = 'Day 1 of Training to Dunk, by Jomo Hoops'
  f.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen'
  f.referrerPolicy = 'strict-origin-when-cross-origin'
  box.append(f); a.replaceWith(box); f.focus()
})

// Each gameplay clip loads and plays only while it is on screen.
for (const clip of document.querySelectorAll('.clip')) {
  if (calm) clip.controls = true
  else new IntersectionObserver(([e]) => { if (e.isIntersecting) clip.play().catch(() => { clip.controls = true }); else clip.pause() }, { threshold: .3 }).observe(clip)
}
