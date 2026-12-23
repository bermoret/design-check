#!/usr/bin/env node
// Contrôle de cinq règles de design sur la page rendue, dans un Chrome sans fenêtre.
// Node 22+, aucune dépendance. Lecture seule : ouvre les pages, ne clique sur rien.
import { spawn, execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const opt = { pages: 5, width: 1440, ignore: [] }, targets = []
const argv = process.argv.slice(2)
for (let i = 0; i < argv.length; i++) {
  const a = argv[i]
  if (a === '--json' || a === '--vercel') opt[a.slice(2)] = true
  else if (a === '--pages' || a === '--width') opt[a.slice(2)] = Number(argv[++i]) || opt[a.slice(2)]
  else if (a === '--ignore') opt.ignore = String(argv[++i]).split(',')
  else if (/^https?:\/\//.test(a)) targets.push({ name: a, url: a })
  else { console.error(`argument inconnu : ${a}`); process.exit(2) }
}
const RULES = ['rayons', 'espacements', 'profondeur', 'elevation', 'couleurs']
// widgets posés par un tiers : ce n'est pas le design du site
const VENDOR = ['.leaflet-container > *', '.mapboxgl-map > *', '.maplibregl-map > *', '.gm-style', '[id^="cookiescript_"]', '#onetrust-consent-sdk', '#CybotCookiebotDialog', '#usercentrics-root', '#axeptio_overlay', '#didomi-host', '#tarteaucitronRoot', '.cky-consent-container', '.cc-window', '.grecaptcha-badge', '.crisp-client', '.intercom-lightweight-app', '#hubspot-messages-iframe-container'].join(',')
const IDP = /(^|\.)(login\.microsoftonline\.com|login\.live\.com|accounts\.google\.com|github\.com|appleid\.apple\.com|auth0\.com|okta\.com|clerk\.accounts\.dev|cloudflareaccess\.com)$/
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// ---------- Chrome, piloté par le protocole DevTools ----------
function findChrome() {
  const c = [process.env.CHROME_PATH,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
    'C:/Program Files/Google/Chrome/Application/chrome.exe'].find((p) => p && existsSync(p))
  if (!c) { console.error('Chrome introuvable : indique son chemin dans CHROME_PATH'); process.exit(2) }
  return c
}

async function launch() {
  const dir = mkdtempSync(join(tmpdir(), 'design-check-'))
  const args = ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}`, '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--mute-audio', '--disable-background-networking', '--disable-component-update', '--force-color-profile=srgb']
  if (process.getuid?.() === 0) args.push('--no-sandbox')
  const proc = spawn(findChrome(), [...args, 'about:blank'], { stdio: 'ignore' })
  const portFile = join(dir, 'DevToolsActivePort')
  let lines = []
  for (let i = 0; i < 150 && lines.length < 2; i++) { await sleep(100); if (existsSync(portFile)) lines = readFileSync(portFile, 'utf8').trim().split('\n') }
  if (lines.length < 2) { proc.kill(); throw new Error('Chrome ne démarre pas') }
  const ws = new WebSocket(`ws://127.0.0.1:${lines[0]}${lines[1]}`)
  await new Promise((ok, ko) => { ws.onopen = ok; ws.onerror = () => ko(new Error('connexion à Chrome impossible')) })
  let id = 0
  const wait = new Map(), listeners = new Set()
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data)
    if (d.id) { const w = wait.get(d.id); wait.delete(d.id); clearTimeout(w?.t); d.error ? w?.ko(new Error(d.error.message)) : w?.ok(d.result) }
    else for (const l of listeners) l(d)
  }
  const send = (method, params = {}, sessionId) => new Promise((ok, ko) => {
    const n = ++id
    wait.set(n, { ok, ko, t: setTimeout(() => { wait.delete(n); ko(new Error(`${method} sans réponse`)) }, 60e3) })
    ws.send(JSON.stringify({ id: n, method, params, sessionId }))
  })
  const close = async () => {
    const gone = new Promise((r) => proc.once('exit', r))
    await send('Browser.close').catch(() => proc.kill())
    await Promise.race([gone, sleep(5000)])
    try { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }) } catch {}
  }
  return { send, listeners, close }
}

async function openTab(b) {
  const { browserContextId } = await b.send('Target.createBrowserContext')
  const { targetId } = await b.send('Target.createTarget', { url: 'about:blank', browserContextId })
  const { sessionId } = await b.send('Target.attachToTarget', { targetId, flatten: true })
  const s = (m, p) => b.send(m, p, sessionId)
  const state = { status: 0, loaded: false, frame: null }
  const on = (e) => {
    if (e.sessionId !== sessionId) return
    if (e.method === 'Page.loadEventFired') state.loaded = true
    if (e.method === 'Page.javascriptDialogOpening') s('Page.handleJavaScriptDialog', { accept: false }).catch(() => {})
    if (e.method === 'Network.responseReceived' && e.params.type === 'Document' && e.params.frameId === state.frame) state.status = e.params.response.status
  }
  b.listeners.add(on)
  await Promise.all([s('Page.enable'), s('Runtime.enable'), s('Network.enable')])
  // les visites du contrôle ne doivent pas gonfler les statistiques des sites
  await s('Network.setBlockedURLs', { urls: ['*/_vercel/insights/*', '*/_vercel/speed-insights/*', '*google-analytics.com*', '*googletagmanager.com*', '*plausible.io*', '*posthog.com*'] })
  const size = (width) => s('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false })
  const scheme = (value) => s('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value }, { name: 'prefers-reduced-motion', value: 'reduce' }] })
  const run = async (fn, ...args) => {
    const r = await s('Runtime.evaluate', { expression: `(${fn})(...${JSON.stringify(args)})`, returnByValue: true, awaitPromise: true })
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description?.split('\n')[0] || 'erreur dans la page')
    return r.result.value
  }
  const go = async (url) => {
    Object.assign(state, { status: 0, loaded: false })
    // le cadre principal porte le même identifiant que la cible
    state.frame = targetId
    const r = await s('Page.navigate', { url })
    if (r.errorText) return { error: r.errorText }
    for (let i = 0; i < 200 && !state.loaded; i++) await sleep(100)
    await sleep(800)
    return { status: state.status }
  }
  const shot = async () => (await s('Page.captureScreenshot', { format: 'png' })).data
  const close = async () => { b.listeners.delete(on); await b.send('Target.disposeBrowserContext', { browserContextId }).catch(() => {}) }
  return { go, run, size, scheme, shot, close }
}

// ---------- fonctions exécutées dans la page ----------
/* c8 ignore start */
function inPageLinks() {
  return {
    url: location.href, login: !!document.querySelector('input[type=password]') || /\/(log-?in|sign-?in|connexion|se-connecter)(\/|$)/i.test(location.pathname), title: document.title,
    text: (document.body?.innerText || '').length,
    links: [...new Set([...document.querySelectorAll('a[href]')].map((a) => { try { const u = new URL(a.href); u.hash = ''; return u.origin === location.origin && !/\.(pdf|png|jpe?g|svg|webp|zip|xml|ics|csv|docx?|xlsx?)$/i.test(u.pathname) && !/log-?out|sign-?out|deconnexion|\/api\//i.test(u.pathname) ? u.href : null } catch { return null } }).filter(Boolean))],
  }
}

function inPageMeasure(vendor) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 1
  const cx = cv.getContext('2d', { willReadFrequently: true }), cache = new Map()
  const rgba = (c) => { // toute syntaxe CSS, oklch compris, ramenée à sRGB
    if (cache.has(c)) return cache.get(c)
    cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1)
    const d = cx.getImageData(0, 0, 1, 1).data, v = [d[0], d[1], d[2], d[3] / 255]
    cache.set(c, v); return v
  }
  const lab = ([r, g, b]) => {
    const f = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), h = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116)
    const [R, G, B] = [f(r), f(g), f(b)]
    const x = h((0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047), y = h(0.2126 * R + 0.7152 * G + 0.0722 * B), z = h((0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883)
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)]
  }
  const name = (el) => {
    const cls = (typeof el.className === 'string' ? el.className : '').trim().split(/\s+/).filter(Boolean).slice(0, 3).join('.')
    return el.tagName.toLowerCase() + (el.id ? `#${el.id}` : '') + (cls ? `.${cls}` : '')
  }
  const round = (n) => Math.round(n * 10) / 10
  const all = [...document.body.querySelectorAll('*')].filter((el) => el instanceof HTMLElement && !el.closest(`svg,nextjs-portal,[aria-hidden="true"][hidden],${vendor}`)).slice(0, 6000)
  const info = new Map()
  for (const el of all) {
    const st = getComputedStyle(el), r = el.getBoundingClientRect()
    if (st.display === 'none' || st.display === 'contents' || st.visibility !== 'visible' || Number(st.opacity) === 0 || r.width < 1 || r.height < 1) continue
    const bg = rgba(st.backgroundColor)
    const sides = ['Top', 'Right', 'Bottom', 'Left'].map((k) => st[`border${k}Style`] !== 'none' && parseFloat(st[`border${k}Width`]) > 0 && rgba(st[`border${k}Color`])[3] > 0.03)
    const layers = st.boxShadow === 'none' ? [] : st.boxShadow.split(/,(?![^(]*\))/).map((s) => {
      const color = s.match(/[a-z-]+\([^)]*\)|#[0-9a-f]+/i)?.[0] || 'rgb(0,0,0)'
      const n = (s.replace(color, '').match(/-?[\d.]+(?=px)/g) || []).map(Number)
      return { x: n[0] || 0, y: n[1] || 0, blur: n[2] || 0, spread: n[3] || 0, inset: /inset/.test(s), a: rgba(color)[3] }
    }).filter((l) => l.a > 0.005 && (l.x || l.y || l.blur || l.spread))
    const image = st.backgroundImage !== 'none'
    const media = /^(IMG|VIDEO|CANVAS|IFRAME)$/.test(el.tagName)
    info.set(el, { st, r, bg, image, media, layers, border: sides.every(Boolean), edge: sides.some(Boolean), visible: bg[3] > 0.03 || image || media || sides.every(Boolean) || layers.length > 0 })
  }

  // 1. rayons concentriques : distance entre les bords extérieurs, bordure comprise
  const corners = ['TopLeft', 'TopRight', 'BottomRight', 'BottomLeft']
  const radius = (i, k) => { const v = i.st[`border${k}Radius`].split(' ')[0], m = Math.min(i.r.width, i.r.height) / 2; return Math.min(v.endsWith('%') ? (parseFloat(v) / 100) * i.r.width : parseFloat(v) || 0, m) }
  const radii = { checked: 0, bad: [] }
  for (const [el, c] of info) {
    if (!c.visible || c.r.width < 12 || c.r.height < 12 || c.st.position === 'fixed' || c.st.transform !== 'none') continue
    let p = el.parentElement, clipped = false
    while (p && p !== document.body) {
      const o = info.get(p)
      if (o && o.st.overflow !== 'visible') clipped = true
      if (o?.visible && corners.some((k) => radius(o, k) > 0)) break
      p = p.parentElement
    }
    const o = p && p !== document.body ? info.get(p) : null
    if (!o || o.st.transform !== 'none') continue
    let worst = null, seen = false
    for (const k of corners) {
      const R = radius(o, k), r = radius(c, k)
      const dx = /Left/.test(k) ? c.r.left - o.r.left : o.r.right - c.r.right, dy = /Top/.test(k) ? c.r.top - o.r.top : o.r.bottom - c.r.bottom
      const gap = Math.min(dx, dy)
      if (R < 4 || gap < 0 || Math.abs(dx - dy) > 2 || R - gap <= 4) continue // coin éloigné : la règle ne dit rien
      const flush = gap <= Math.max(parseFloat(o.st.borderTopWidth) || 0, 1)
      if (flush && clipped) continue // le parent découpe déjà le coin
      seen = true
      const want = R - gap
      if (Math.abs(r - want) > 2 && (!worst || Math.abs(r - want) > Math.abs(worst.r - worst.want))) worst = { r: round(r), want: round(want), R: round(R), gap: round(gap) }
    }
    if (seen) radii.checked++
    if (worst) radii.bad.push({ el: name(el), parent: name(p), ...worst })
  }

  // 2. espacements déclarés ; les marges auto et les pourcentages ne comptent pas
  const spacing = []
  const props = ['padding-top', 'padding-right', 'padding-bottom', 'padding-left', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left', 'row-gap', 'column-gap']
  let index = 0
  for (const [el, i] of info) {
    index++
    if (i.st.display === 'inline' || !el.computedStyleMap) continue
    const map = el.computedStyleMap(), n = (q) => parseFloat(i.st[q]) || 0
    // trois astuces qui ne créent aucun espace visible, ou seulement celui d'un mot
    const trick = (q, v) => {
      const side = q.split('-')[1], size = /left|right/.test(side) ? el.offsetWidth : el.offsetHeight
      if (/^margin/.test(q) && v < 0 && Math.abs(-v * 2 - size) < 1) return true // recentrage d'un point placé en absolu
      if (/^(margin|padding)/.test(q) && n(`margin-${side}`) < 0 && Math.abs(n(`margin-${side}`) + n(`padding-${side}`)) < 0.05) return true // marge négative qui annule le padding
      return /^margin-(left|right)$/.test(q) && i.st.display === 'inline-block' && v > 0 && v <= n('font-size') * 0.35 && el.parentElement.children.length > 1 && !!el.textContent.trim() // espace entre deux mots animés
    }
    for (const q of props) {
      if (/gap/.test(q) && !/flex|grid/.test(i.st.display)) continue
      const v = map.get(q)
      if (v?.unit !== 'px' || Math.abs(v.value) < 0.01 || trick(q, v.value)) continue
      spacing.push([`${index}|${q}`, Math.abs(Math.round(v.value * 100) / 100), name(el)])
    }
  }

  // 3. profondeur : les couches de chaque ombre portée, hors boutons et champs, qui ne flottent pas
  const depth = { shadowed: 0, full: 0, partial: [] }
  for (const [el, i] of info) {
    const drop = i.layers.filter((l) => !l.inset && l.blur > 0)
    if (!drop.length || i.r.width < 24 || i.r.height < 24 || el.matches('button,input,select,textarea,[role=button]') || (el.tagName === 'A' && i.r.height <= 64)) continue
    depth.shadowed++
    const blur = drop.map((l) => l.blur), max = Math.max(...blur)
    const ambient = max >= 8, contact = blur.some((v) => v <= 6 && v < max) || (!ambient && max <= 6)
    const edge = i.edge || i.layers.some((l) => l.blur <= 1 && (l.inset || (!l.x && !l.y && l.spread > 0)))
    const missing = [!ambient && 'ombre ambiante', !contact && 'ombre de contact', !edge && 'liseré'].filter(Boolean)
    missing.length ? depth.partial.push({ el: name(el), missing }) : depth.full++
  }

  // 4. élévation : chaque surface sombre comparée à celle qui la porte
  const over = (top, under) => [0, 1, 2].map((k) => top[k] * top[3] + under[k] * (1 - top[3]))
  const rootBg = rgba(getComputedStyle(document.documentElement).backgroundColor), bodyBg = rgba(getComputedStyle(document.body).backgroundColor)
  const canvasBase = /dark/.test(getComputedStyle(document.documentElement).colorScheme) && matchMedia('(prefers-color-scheme: dark)').matches ? [18, 18, 18] : [255, 255, 255]
  const base = over(bodyBg, over(rootBg, canvasBase))
  const surf = new Map([[document.body, { c: base, known: getComputedStyle(document.body).backgroundImage === 'none' }]])
  const elev = { page: Math.round(lab(base)[0]), lighter: 0, same: 0, darker: [], areas: 0 }
  for (const [el, i] of info) {
    const under = surf.get(el.parentElement) || surf.get(document.body)
    if (i.image || i.media) { surf.set(el, { c: under.c, known: false }); continue }
    if (i.bg[3] <= 0.03) { surf.set(el, under); continue }
    // fond visible seulement dans des gouttières de 1 ou 2 px : ce sont des filets, pas une surface
    const gap = Math.max(parseFloat(i.st.rowGap) || 0, parseFloat(i.st.columnGap) || 0)
    if (/flex|grid/.test(i.st.display) && gap > 0 && gap <= 2) { surf.set(el, { ...under, hair: true }); continue }
    const c = over(i.bg, under.c), known = under.known || i.bg[3] > 0.95
    surf.set(el, { c, known })
    if (!under.known || !known || i.r.width < 80 || i.r.height < 40 || /^(INPUT|TEXTAREA|SELECT|PRE|CODE|BUTTON|A)$/.test(el.tagName)) continue
    if (i.r.width >= innerWidth * 0.98 && !/fixed|sticky/.test(i.st.position)) continue // bande pleine largeur : une section, pas une surface posée
    const a = lab(c), u = lab(under.c)
    if (under.hair && Math.abs(a[0] - u[0]) < 1.5) continue // case d'un tableau à filets
    if ([...el.querySelectorAll('img,video,canvas,iframe')].some((x) => { const b = x.getBoundingClientRect(); return b.width * b.height > 0.9 * i.r.width * i.r.height })) continue // cadre caché par son image
    if (u[0] > 30 || a[0] > 60 || Math.hypot(a[1], a[2]) > 30) continue // seulement du sombre sur du sombre, hors couleur d'accent
    elev.areas++
    const d = a[0] - u[0]
    if (d >= 1.5) elev.lighter++
    else if (d <= -3) elev.darker.push({ el: name(el), from: Math.round(u[0]), to: Math.round(a[0]) })
    else elev.same++
  }
  return { elements: info.size, root: parseFloat(getComputedStyle(document.documentElement).fontSize), radii, spacing, depth, elev, height: document.documentElement.scrollHeight }
}

function inPageHideMedia(vendor) {
  // par le CSSOM : une balise <style> serait refusée par la CSP de certains sites
  const s = new CSSStyleSheet()
  s.replaceSync(`img,video,canvas,iframe,picture,${vendor}{visibility:hidden!important}*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}`)
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, s]
  for (const el of document.querySelectorAll('body, body *')) if (/url\(/.test(getComputedStyle(el).backgroundImage)) el.style.setProperty('background-image', 'none', 'important')
}

async function inBlankColors(shots) { // dans un onglet vide : la CSP du site ne s'applique pas
  const bins = new Map(); let total = 0
  for (const b64 of shots) {
    const img = new Image(); img.src = `data:image/png;base64,${b64}`; await img.decode()
    const c = document.createElement('canvas'), w = (c.width = Math.round(img.width / 3)), h = (c.height = Math.round(img.height / 3)), x = c.getContext('2d')
    x.imageSmoothingEnabled = false; x.drawImage(img, 0, 0, w, h)
    const d = x.getImageData(0, 0, w, h).data
    for (let i = 0; i < d.length; i += 4) { const k = ((d[i] >> 2) << 12) | ((d[i + 1] >> 2) << 6) | (d[i + 2] >> 2); bins.set(k, (bins.get(k) || 0) + 1); total++ }
  }
  const f = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
  const oklab = (r, g, b) => {
    [r, g, b] = [f(r), f(g), f(b)]
    const l = Math.cbrt(0.4122 * r + 0.5363 * g + 0.0515 * b), m = Math.cbrt(0.2119 * r + 0.6807 * g + 0.1074 * b), s = Math.cbrt(0.0883 * r + 0.2817 * g + 0.63 * b)
    return [0.2105 * l + 0.7936 * m - 0.0041 * s, 1.978 * l - 2.4286 * m + 0.4506 * s, 0.0259 * l + 0.7828 * m - 0.8087 * s]
  }
  const groups = []
  for (const [k, n] of [...bins].sort((a, b) => b[1] - a[1])) {
    const up = (v) => (v << 2) | (v >> 4), rgb = [up(k >> 12), up((k >> 6) & 63), up(k & 63)], o = oklab(...rgb)
    const g = groups.find((g) => Math.hypot(g.o[0] - o[0], g.o[1] - o[1], g.o[2] - o[2]) < 0.045)
    if (g) g.n += n
    else groups.push({ rgb, o, n })
  }
  return groups.sort((a, b) => b.n - a.n).slice(0, 12).map((g) => ({
    hex: `#${g.rgb.map((v) => v.toString(16).padStart(2, '0')).join('')}`, pct: Math.round((g.n / total) * 1000) / 10,
    chroma: Math.round(Math.hypot(g.o[1], g.o[2]) * 1000) / 1000, hue: Math.round(((Math.atan2(g.o[2], g.o[1]) * 180) / Math.PI + 360) % 360),
  }))
}
/* c8 ignore stop */

// ---------- lecture d'un site ----------
async function readPage(tab, blank, url) {
  await tab.size(opt.width); await tab.scheme('light')
  const nav = await tab.go(url)
  if (nav.error || nav.status >= 400) return { url, error: nav.error || `HTTP ${nav.status}` }
  const page = await tab.run(inPageLinks)
  // fait défiler pour déclencher les chargements différés, puis revient en haut
  await tab.run(async function () { const h = Math.min(document.documentElement.scrollHeight, 12000); for (let y = 0; y < h; y += 700) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 40)) } scrollTo(0, 0); await new Promise((r) => setTimeout(r, 400)) })
  const m = await tab.run(inPageMeasure, VENDOR)
  // une valeur qui bouge quand la fenêtre rétrécit un peu est fluide (clamp, vw) : elle est voulue
  await tab.size(opt.width - 24); await sleep(150)
  const narrowed = await tab.run(inPageMeasure, VENDOR), narrow = new Map(narrowed.spacing.map((s) => [s[0], s[1]]))
  await tab.size(opt.width); await sleep(100)
  const fixed = m.spacing.filter((s) => !narrow.has(s[0]) || Math.abs(narrow.get(s[0]) - s[1]) < 0.02)
  if (narrowed.root !== m.root) m.root = 16 // 1rem fluide
  m.fluid = m.spacing.length - fixed.length; m.spacing = fixed
  // second passage en thème sombre
  if (m.elev.page > 30) {
    await tab.scheme('dark'); await sleep(400)
    const d = await tab.run(inPageMeasure, VENDOR)
    if (d.elev.page <= 30) m.elev = { ...d.elev, theme: true }
    await tab.scheme('light'); await sleep(200)
  }
  await tab.run(inPageHideMedia, VENDOR)
  const shots = [], step = 900
  for (let y = 0; y < Math.min(m.height, step * 5); y += step) { await tab.run(function (v) { scrollTo(0, v) }, y); await sleep(120); shots.push(await tab.shot()) }
  m.colors = await blank.run(inBlankColors, shots)
  return { url: page.url, login: page.login, title: page.title, text: page.text, links: page.links, m }
}

function verdict(pages) {
  const out = [], add = (rule, level, msg, extra) => { if (!opt.ignore.includes(rule)) out.push({ rule, level, msg, ...extra }) }
  const uniq = (list, key) => { const m = new Map(); for (const x of list) { const k = key(x); m.set(k, { x, n: (m.get(k)?.n || 0) + 1 }) } return [...m.values()].sort((a, b) => b.n - a.n) }
  const ms = pages.map((p) => p.m)
  // rayons
  const checked = ms.reduce((a, m) => a + m.radii.checked, 0), bad = ms.flatMap((m) => m.radii.bad)
  if (!checked) add('rayons', 'na', 'aucun arrondi posé assez près du bord d\'un parent arrondi')
  else if (!bad.length) add('rayons', 'ok', `${checked} arrondis imbriqués, tous concentriques`)
  else add('rayons', bad.length / checked > 0.2 ? 'error' : 'warn', `${bad.length} arrondis sur ${checked} ne suivent pas leur parent`, { examples: uniq(bad, (b) => `${b.el}|${b.parent}|${b.r}|${b.want}`).slice(0, 6).map(({ x, n }) => `${x.el} : ${x.r}px, attendu ${x.want}px (parent ${x.R}px, écart ${x.gap}px, dans ${x.parent})${n > 1 ? ` ×${n}` : ''}`) })
  // espacements : 1 et 2 px tolérés, corrections optiques
  const sp = ms.flatMap((m) => m.spacing).filter((s) => s[1] > 2.01), off = sp.filter((s) => Math.abs(s[1] / 4 - Math.round(s[1] / 4)) > 0.005)
  if (!sp.length) add('espacements', 'na', 'aucun espacement fixe')
  else {
    const root = ms.map((m) => m.root).find((v) => v % 4)
    const pct = Math.round((1 - off.length / sp.length) * 100)
    add('espacements', pct >= 95 ? 'ok' : pct >= 80 ? 'warn' : 'error', `${pct} % des espacements sur la grille de 4 (${sp.length} lus)${root ? ` ; 1rem vaut ${root}px, une échelle en rem tombe donc à côté` : ''}`, off.length ? { examples: uniq(off, (s) => s[1]).slice(0, 6).map(({ x, n }) => `${x[1]}px ×${n}, par ex. ${x[2]}`) } : {})
  }
  // profondeur
  const sh = ms.reduce((a, m) => a + m.depth.shadowed, 0), part = ms.flatMap((m) => m.depth.partial)
  if (!sh) add('profondeur', 'na', 'aucune ombre portée, design à plat')
  else if (!part.length) add('profondeur', 'ok', `${sh} éléments ombrés, trois couches partout`)
  else add('profondeur', 'warn', `${part.length} éléments ombrés sur ${sh} sans les trois couches`, { examples: uniq(part, (p) => `${p.el}|${p.missing}`).slice(0, 5).map(({ x, n }) => `${x.el} : manque ${x.missing.join(' et ')}${n > 1 ? ` ×${n}` : ''}`) })
  // élévation
  const dark = ms.filter((m) => m.elev.page <= 30 || m.elev.areas), areas = dark.reduce((a, m) => a + m.elev.areas, 0), low = dark.flatMap((m) => m.elev.darker), lighter = dark.reduce((a, m) => a + m.elev.lighter, 0)
  if (!areas) add('elevation', 'na', dark.length ? 'fond sombre, sans surface posée dessus' : 'pas de surface sombre')
  else if (low.length > lighter) add('elevation', 'warn', `${low.length} surfaces sur ${areas} plus sombres que leur fond, ${lighter} plus claires`, { examples: uniq(low, (d) => d.el).slice(0, 5).map(({ x }) => `${x.el} : clarté ${x.from} vers ${x.to}`) })
  else if (!lighter) add('elevation', 'warn', `${areas} surfaces sombres, aucune ne se détache du fond`)
  else add('elevation', 'ok', `${lighter} surfaces sur ${areas} plus claires que leur fond`)
  // couleurs : moyenne des pages, images masquées
  const col = ms.map((m) => {
    const [first, second] = m.colors
    // une deuxième couleur vive et large est la secondaire, pas l'accent
    const vivid = m.colors.slice(1).filter((c) => c.chroma > 0.07), acc = vivid.filter((c) => c !== second || c.pct < 10)
    const hues = []; for (const c of acc.filter((c) => c.pct >= 0.5)) if (!hues.some((h) => Math.min(Math.abs(h - c.hue), 360 - Math.abs(h - c.hue)) < 35)) hues.push(c.hue)
    return { first, second, accent: acc.reduce((a, c) => a + c.pct, 0), hues: hues.length, vivid: vivid.length + (first?.chroma > 0.07 ? 1 : 0) }
  })
  const avg = (f) => Math.round(col.reduce((a, c) => a + f(c), 0) / col.length)
  const d1 = avg((c) => c.first?.pct || 0), d2 = avg((c) => c.second?.pct || 0), ac = avg((c) => c.accent), hues = Math.max(...col.map((c) => c.hues))
  const why = [d1 < 45 && 'pas de couleur dominante', ac > 20 && 'accent trop présent', !col.some((c) => c.vivid) && 'aucune couleur vive', hues > 3 && `${hues} teintes d'accent sur une même page`].filter(Boolean)
  add('couleurs', why.length ? 'warn' : 'ok', `dominante ${d1} % (${col[0].first?.hex}), deuxième ${d2} % (${col[0].second?.hex ?? 'aucune'}), accents ${ac} %${why.length ? ` : ${why.join(', ')}` : ''}`)
  return out
}

async function check(b, t) {
  const site = (h) => h.split('.').slice(-2).join('.')
  const tab = await openTab(b), blank = await openTab(b)
  try {
    const first = await readPage(tab, blank, t.url)
    if (first.error) return { ...t, kind: /HTTP 40[13]|INVALID_AUTH_CREDENTIALS/.test(first.error) ? 'protégé' : 'injoignable', status: first.error, pages: 0, findings: [] }
    const host = new URL(first.url).hostname
    if (host !== new URL(t.url).hostname && /(^|\.)vercel\.com$/.test(host)) return { ...t, final: first.url, kind: 'protégé', pages: 0, findings: [] }
    // renvoi vers un fournisseur d'identité : la page lue n'est pas celle du projet
    if (site(host) !== site(new URL(t.url).hostname) && IDP.test(host)) return { ...t, final: `https://${host}`, kind: 'connexion externe', pages: 0, findings: [] }
    const pages = [first], errors = [], key = (u) => u.replace(/[?#].*$/, '').replace(/\/$/, ''), done = new Set([key(first.url)]), queue = [...first.links]
    // une page par gabarit d'abord : /blog/a et /blog/b se ressemblent
    const shape = (u) => new URL(u).pathname.split('/').slice(0, 2).join('/'), shapes = new Set([shape(first.url)])
    while (pages.length < opt.pages && queue.length) {
      let i = queue.findIndex((u) => !done.has(key(u)) && !shapes.has(shape(u)))
      if (i < 0) i = queue.findIndex((u) => !done.has(key(u)))
      if (i < 0) break
      const [u] = queue.splice(i, 1); done.add(key(u)); shapes.add(shape(u))
      const p = await readPage(tab, blank, u).catch((e) => ({ url: u, error: e.message }))
      if (p.error) { errors.push(`${u} (${p.error})`); if (errors.length > 5) break; continue }
      if (new URL(p.url).origin !== new URL(first.url).origin || (key(p.url) !== key(u) && done.has(key(p.url)))) continue
      done.add(key(p.url)); pages.push(p); queue.push(...p.links)
    }
    return { ...t, final: first.url, title: first.title, kind: first.login ? 'page de connexion' : 'site', pages: pages.length, read: pages.map((p) => p.url), errors, findings: verdict(pages) }
  } finally { await tab.close(); await blank.close() }
}

function fromVercel() {
  const api = (p) => JSON.parse(execFileSync('vercel', ['api', p], { encoding: 'utf8', maxBuffer: 5e7, stdio: ['ignore', 'pipe', 'pipe'] }))
  const res = []
  for (const t of api('/v2/teams?limit=100').teams) {
    let from
    do {
      let page
      try { page = api(`/v9/projects?limit=100&teamId=${t.id}${from ? `&from=${from}` : ''}`) } catch (e) { console.error(`! team ${t.slug} illisible : ${String(e.stderr || e.message).trim().split('\n')[0]}`); break }
      for (const p of page.projects) {
        let d = []
        try { d = api(`/v9/projects/${p.id}/domains?teamId=${t.id}&limit=100`).domains } catch { console.error(`! domaines illisibles : ${t.slug}/${p.name}`) }
        d = d.filter((x) => !x.redirect && !x.gitBranch && !x.customEnvironmentId && x.verified).map((x) => x.name)
        // le domaine principal d'abord : ni *.vercel.app, ni sous-domaine technique, puis le plus court
        const rank = (x) => (x.endsWith('.vercel.app') ? 100 : 0) + (/^(mta-sts|autoconfig|autodiscover)\./.test(x) ? 50 : 0) + x.replace(/^www\./, '').split('.').length
        const best = d.sort((a, b) => rank(a) - rank(b))[0]
        res.push({ name: `${t.slug}/${p.name}`, url: best && `https://${best}` })
      }
      from = page.pagination?.next
    } while (from)
  }
  return res
}

const unknown = opt.ignore.filter((r) => !RULES.includes(r))
if (unknown.length) { console.error(`règle inconnue : ${unknown.join(', ')} (${RULES.join(', ')})`); process.exit(2) }
if (opt.vercel) targets.push(...fromVercel())
if (!targets.length) { console.error('usage : design-check.mjs <url...> | --vercel  [--pages 5] [--width 1440] [--ignore profondeur,couleurs] [--json]'); process.exit(2) }
const browser = await launch(), results = []
try {
  let next = 0
  await Promise.all([0, 1, 2, 3, 4].map(async () => {
    while (next < targets.length) {
      const i = next++, t = targets[i]
      results[i] = t.url ? await check(browser, t).catch((e) => ({ ...t, kind: 'erreur du script', status: e.message, pages: 0, findings: [] })) : { ...t, kind: 'sans domaine', pages: 0, findings: [] }
      if (targets.length > 1) console.error(`${results.filter(Boolean).length}/${targets.length} ${t.name}`)
    }
  }))
  // une page trop lente à répondre a droit à un second essai, seule
  for (const [i, x] of results.entries()) if (x.kind === 'erreur du script') results[i] = await check(browser, targets[i]).catch(() => x)
} finally { await browser.close() }
if (opt.json) console.log(JSON.stringify(results, null, 1))
else for (const r of results) {
  console.log(`\n## ${r.name}  ${r.final || r.url || ''}\n${r.kind}${r.status ? ` (${r.status})` : ''}, ${r.pages} page(s) lue(s)`)
  for (const f of r.findings) { console.log(`${{ error: '✗', warn: '△', ok: '✓', na: '–' }[f.level]} ${f.rule} : ${f.msg}`); for (const e of f.examples || []) console.log(`    ${e}`) }
  for (const e of r.errors || []) console.log(`! page non lue : ${e}`)
}
process.exitCode = results.some((r) => r.findings.some((f) => f.level === 'error')) ? 1 : 0
