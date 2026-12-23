#!/usr/bin/env node
// Contrôle de onze règles de design sur la page rendue, dans un Chrome sans fenêtre.
// Node 22+, aucune dépendance. Lecture seule : ouvre les pages, ne clique sur rien.
import { spawn, execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'

const opt = { pages: 5, widths: [1440], ignore: [], cookies: [], routes: [] }, targets = []
const argv = process.argv.slice(2)
const USAGE = `usage : design-check.mjs <url...> | --vercel
  --pages 5                 pages lues par site, en suivant les liens
  --routes /a,/b            pages à lire d'abord, sur la première URL
  --width 1440,390          une ou plusieurs largeurs (sous 500 px : émulation de téléphone)
  --cookie nom=valeur       cookie de session d'un environnement de dev (répétable)
  --cookie-fichier <f>      les mêmes, un nom=valeur par ligne, ou un fichier cookies.txt de curl
  --captures <dossier>      enregistre une capture par page, largeur et thème
  --barres                  barres de défilement classiques (15 px), comme Windows ou un Mac avec une souris
  --ignore profondeur,...   règles que la charte du projet écarte
  --json                    sortie complète en JSON`
const cookieLines = (txt) => txt.split('\n').map((l) => l.trim()).filter((l) => l && (!l.startsWith('#') || l.startsWith('#HttpOnly_'))).map((l) => { const t = l.split('\t'); return t.length >= 7 ? `${t[5]}=${t[6]}` : l }).filter((l) => l.includes('='))
for (let i = 0; i < argv.length; i++) {
  const a = argv[i]
  if (a === '--json' || a === '--vercel' || a === '--barres') opt[a.slice(2)] = true
  else if (a === '--help' || a === '-h') { console.log(USAGE); process.exit(0) }
  else if (a === '--pages') opt.pages = Number(argv[++i]) || opt.pages
  else if (a === '--width') opt.widths = String(argv[++i]).split(',').map(Number).filter((n) => n >= 240)
  else if (a === '--ignore') opt.ignore = String(argv[++i]).split(',')
  else if (a === '--routes') opt.routes.push(...String(argv[++i]).split(',').filter(Boolean))
  else if (a === '--cookie') opt.cookies.push(String(argv[++i]))
  else if (a === '--cookie-fichier') { const f = argv[++i]; if (!existsSync(f)) { console.error(`fichier de cookies introuvable : ${f}`); process.exit(2) } opt.cookies.push(...cookieLines(readFileSync(f, 'utf8'))) }
  else if (a === '--captures') { opt.captures = argv[++i]; mkdirSync(opt.captures, { recursive: true }) }
  else if (/^https?:\/\//.test(a)) targets.push({ name: a, url: a })
  else { console.error(`argument inconnu : ${a}\n${USAGE}`); process.exit(2) }
}
if (!opt.widths.length) opt.widths = [1440]
const RULES = ['rayons', 'espacements', 'profondeur', 'elevation', 'couleurs', 'contraste', 'typo', 'coherence', 'debordement', 'images', 'etats']
// widgets posés par un tiers : ce n'est pas le design du site
const VENDOR = ['.leaflet-container > *', '.mapboxgl-map > *', '.maplibregl-map > *', '.gm-style', '[id^="cookiescript_"]', '#onetrust-consent-sdk', '#CybotCookiebotDialog', '#usercentrics-root', '#axeptio_overlay', '#didomi-host', '#tarteaucitronRoot', '.cky-consent-container', '.cc-window', '.grecaptcha-badge', '.crisp-client', '.intercom-lightweight-app', '#hubspot-messages-iframe-container'].join(',')
const IDP = /(^|\.)(login\.microsoftonline\.com|login\.live\.com|accounts\.google\.com|github\.com|appleid\.apple\.com|auth0\.com|okta\.com|clerk\.accounts\.dev|cloudflareaccess\.com)$/
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// ---------- Chrome, piloté par le protocole DevTools ----------
function findChrome() {
  // un Chromium posé par Playwright sert aussi : le plus récent de son cache
  const playwright = [process.env.PLAYWRIGHT_BROWSERS_PATH, join(homedir(), '.cache/ms-playwright'), join(homedir(), 'Library/Caches/ms-playwright'), '/opt/pw-browsers'].filter((d) => d && existsSync(d)).flatMap((d) => readdirSync(d).filter((n) => /^chromium-\d+$/.test(n)).sort().reverse().flatMap((n) => ['chrome-linux64/chrome', 'chrome-linux/chrome', 'chrome-mac/Chromium.app/Contents/MacOS/Chromium', 'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing', 'chrome-win/chrome.exe'].map((f) => join(d, n, f))))
  const c = [process.env.CHROME_PATH,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
    'C:/Program Files/Google/Chrome/Application/chrome.exe', ...playwright].find((p) => p && existsSync(p))
  if (!c) { console.error('Chrome introuvable : installe Chrome ou Chromium, ou indique son chemin dans CHROME_PATH'); process.exit(2) }
  return c
}

async function launch() {
  const dir = mkdtempSync(join(tmpdir(), 'design-check-'))
  const args = ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}`, '--no-first-run', '--no-default-browser-check', ...(opt.barres ? [] : ['--hide-scrollbars']), '--mute-audio', '--disable-background-networking', '--disable-component-update', '--force-color-profile=srgb']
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
  // sous 500 px, un téléphone : la balise viewport est respectée comme sur l'appareil
  const size = (width) => s('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 500 })
  const cookies = async (url, list) => { for (const c of list) { const k = c.indexOf('='); await s('Network.setCookie', { name: c.slice(0, k), value: c.slice(k + 1), url }) } }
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
  const shot = async (clip) => (await s('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { x: 0, y: 0, scale: 1, ...clip }, captureBeyondViewport: true } : {}) })).data
  const close = async () => { b.listeners.delete(on); await b.send('Target.disposeBrowserContext', { browserContextId }).catch(() => {}) }
  return { go, run, size, scheme, shot, cookies, close }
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
    let up = el.parentElement; while (up && !surf.has(up)) up = up.parentElement // un parent en display: contents n'a pas de surface
    const under = surf.get(up) || surf.get(document.body)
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

  // 6. contraste (WCAG 1.4.3) et 7. typographie : chaque élément qui porte du texte en propre
  const lum = (c) => { const f = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]) }
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }
  const hex = (c) => `#${c.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`
  const fade = new Map() // opacité cumulée depuis la racine
  const alpha = (el) => { if (!el || el === document.documentElement) return 1; if (!fade.has(el)) fade.set(el, Number(getComputedStyle(el).opacity) * alpha(el.parentElement)); return fade.get(el) }
  const contrast = { checked: 0, unknown: 0, low: [] }, suspects = []
  const typo = { sizes: {}, weights: {}, families: {}, small: [], tight: [], long: [], signs: { dots: 0, quotes: 0, spaces: 0, examples: [] }, lang: (document.documentElement.lang || '').toLowerCase() }
  const french = typo.lang.startsWith('fr'), sign = (kind, txt, at) => { typo.signs[kind]++; if (typo.signs.examples.length < 6) typo.signs.examples.push(txt.slice(Math.max(0, at - 14), at + 14).replace(/\s+/g, ' ').trim()) }
  const clipped = []
  for (const [el, i] of info) {
    if (/^(SCRIPT|STYLE|OPTION|TEXTAREA|SELECT)$/.test(el.tagName)) continue
    const own = [...el.childNodes].filter((n) => n.nodeType === 3 && n.nodeValue.trim().length > 1).map((n) => n.nodeValue).join(' ')
    if (!own) continue
    const size = parseFloat(i.st.fontSize), weight = Number(i.st.fontWeight) || 400, text = own.replace(/\s+/g, ' ').trim()
    const mono = el.closest('code,pre,kbd,samp')
    typo.sizes[round(size)] = (typo.sizes[round(size)] || 0) + 1
    typo.weights[weight] = (typo.weights[weight] || 0) + 1
    const family = i.st.fontFamily.split(',')[0].replace(/["']/g, '').trim(); typo.families[family] = (typo.families[family] || 0) + 1
    if (size < 12 && typo.small.length < 40) typo.small.push({ el: name(el), size: round(size), text: text.slice(0, 30) })
    // un paragraphe d'au moins trois lignes : interligne et longueur de ligne
    const lh = parseFloat(i.st.lineHeight) || size * 1.2, lines = Math.round((i.r.height - parseFloat(i.st.paddingTop) - parseFloat(i.st.paddingBottom)) / lh)
    if (lines >= 3 && text.length > 120 && !mono) {
      if (size <= 20 && lh / size < 1.3) typo.tight.push({ el: name(el), ratio: round(lh / size) })
      const perLine = Math.round(text.length / lines); if (perLine > 90) typo.long.push({ el: name(el), chars: perLine })
    }
    // signes : trois points, apostrophe droite, et en français l'espace ordinaire devant un signe double
    if (!mono && !el.closest('[contenteditable],[translate="no"]')) {
      let m
      if ((m = /\.\.\./.exec(text))) sign('dots', text, m.index)
      if ((m = /[A-Za-zÀ-ÿ]'[A-Za-zÀ-ÿ]/.exec(text))) sign('quotes', text, m.index)
      if (french && (m = /[^\s] [;!?»]|[^\s\d] :(?!\/)|« /.exec(text))) sign('spaces', text, m.index)
    }
    // texte coupé net : une ligne qui déborde, cachée, sans points de suspension
    if (/hidden|clip/.test(i.st.overflowX) && /nowrap|pre$/.test(i.st.whiteSpace) && i.st.textOverflow === 'clip' && el.scrollWidth > el.clientWidth + 2 && i.r.width > 4 && i.r.height > 4 && clipped.length < 20) clipped.push({ el: name(el), text: text.slice(0, 30) })
    // contraste, hors éléments inactifs (exemptés par WCAG) et texte en dégradé
    const fg = rgba(i.st.color), a = fg[3] * alpha(el)
    if (a < 0.1 || el.closest('[disabled],[aria-disabled="true"],[inert]')) continue
    const under = surf.get(el) || surf.get(document.body)
    if (!under.known) { contrast.unknown++; continue }
    const shown = [0, 1, 2].map((k) => fg[k] * a + under.c[k] * (1 - a)), big = size >= 24 || (size >= 18.66 && weight >= 700), need = big ? 3 : 4.5, got = ratio(shown, under.c)
    contrast.checked++
    if (got < need - 0.05) suspects.push({ node: el, el: name(el), ratio: round(got), need, fg: hex(shown), bg: hex(under.c), text: text.slice(0, 30) })
  }
  // un suspect posé sur autre chose que ses ancêtres (photo, calque en absolu) ne se calcule pas : à juger
  const sx = scrollX, sy = scrollY
  for (const sus of suspects.slice(0, 80)) {
    sus.node.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' })
    const b = sus.node.getBoundingClientRect(), stack = document.elementsFromPoint(b.left + Math.min(b.width / 2, 12), b.top + b.height / 2)
    // la première chose opaque sous le texte : un fond translucide (verre, voile) laisse passer ce qui est derrière lui
    let foreign = false
    for (const x of stack) {
      if (x === sus.node || sus.node.contains(x)) continue
      const under = info.get(x); if (!under) continue
      if (under.image || under.media) { foreign = true; break }
      if (under.bg[3] >= 0.99) { foreign = !x.contains(sus.node); break }
    }
    delete sus.node
    if (foreign) { contrast.unknown++; contrast.checked-- } else contrast.low.push(sus)
  }
  for (const sus of suspects.slice(80)) { delete sus.node; contrast.low.push(sus) }
  scrollTo(sx, sy)

  // 8. cohérence : combien de valeurs différentes pour une même chose
  const tally = (m, k) => m.set(k, (m.get(k) || 0) + 1)
  const cohRadii = new Map(), cohShadows = new Map(), inks = []
  for (const [el, i] of info) {
    if (i.visible) { const v = parseFloat(i.st.borderTopLeftRadius) || 0; if (v > 0 && v < Math.min(i.r.width, i.r.height) / 2 - 0.5) tally(cohRadii, round(v)) }
    const drop = i.layers.filter((l) => !l.inset && l.blur > 0)
    if (drop.length) tally(cohShadows, drop.map((l) => `${l.x} ${l.y} ${l.blur} ${l.spread} ${Math.round(l.a * 100)}`).join(','))
  }
  for (const [el, i] of info) {
    if (![...el.childNodes].some((n) => n.nodeType === 3 && n.nodeValue.trim().length > 1)) continue
    const fg = rgba(i.st.color); if (fg[3] < 0.1) continue
    const under = surf.get(el) || surf.get(document.body), shown = lab([0, 1, 2].map((k) => fg[k] * fg[3] + under.c[k] * (1 - fg[3])))
    const g = inks.find((x) => Math.hypot(x.c[0] - shown[0], x.c[1] - shown[1], x.c[2] - shown[2]) < 4)
    g ? g.n++ : inks.push({ c: shown, n: 1 })
  }
  const coherence = { radii: Object.fromEntries(cohRadii), shadows: cohShadows.size, inks: inks.filter((x) => x.n >= 2).length }

  // 9. débordement : la page ne défile pas de côté, ni la boîte qui tient lieu de page
  // (une app qui défile dans son <main> ne fait jamais défiler le document)
  const vw = document.documentElement.clientWidth, docW = Math.max(document.documentElement.scrollWidth, document.body.scrollWidth)
  const overflow = { by: Math.max(0, Math.round(docW - vw)), culprits: [], clipped, viewport: !!document.querySelector('meta[name=viewport][content*=width]') }
  let limit = vw, root = document.body
  if (overflow.by <= 1) for (const [el, i] of info) {
    if (!/auto|scroll/.test(i.st.overflowY) || !/auto|scroll/.test(i.st.overflowX) || i.st.position === 'fixed' && i.r.height < innerHeight * 0.9) continue
    if (i.r.width < vw * 0.6 || i.r.height < innerHeight * 0.5 || el.scrollWidth <= el.clientWidth + 1) continue
    overflow.by = el.scrollWidth - el.clientWidth; overflow.inside = name(el); root = el; limit = i.r.left + el.clientLeft + el.clientWidth
    break
  }
  if (overflow.by > 1) for (const [el, i] of info) {
    if (i.r.right <= limit + 1 || i.r.width > vw * 3 || i.st.position === 'fixed' || el === root || (root !== document.body && !root.contains(el))) continue
    let p = el.parentElement, held = false
    while (p && p !== root && p !== document.body) { if (getComputedStyle(p).overflowX !== 'visible') { held = true; break } p = p.parentElement }
    if (!held && ![...el.children].some((c) => (info.get(c)?.r.right || 0) > limit + 1)) overflow.culprits.push({ el: name(el), right: Math.round(i.r.right - limit) })
  }
  overflow.culprits = overflow.culprits.sort((a, b) => b.right - a.right).slice(0, 5)

  // 10. images : ni déformées, ni agrandies au-delà de leur taille
  const images = { checked: 0, distorted: [], blurry: [], noAlt: 0 }
  for (const img of document.images) {
    const i = info.get(img); if (!i || !img.complete || !img.naturalWidth || i.r.width < 24 || i.r.height < 24) continue
    images.checked++
    if (!img.hasAttribute('alt')) images.noAlt++
    const src = img.currentSrc || img.src, vector = /\.svg(\?|#|$)|^data:image\/svg/i.test(src), label = `${name(img)} (${src.startsWith('data:') ? 'image en data:' : src.split('/').pop().split('?')[0].slice(0, 40)})`
    const fit = i.st.objectFit, bw = i.r.width - parseFloat(i.st.paddingLeft) - parseFloat(i.st.paddingRight), bh = i.r.height - parseFloat(i.st.paddingTop) - parseFloat(i.st.paddingBottom)
    const rw = bw / img.naturalWidth, rh = bh / img.naturalHeight
    const stretch = Math.max(rw / rh, rh / rw) - 1 // 4 % : sous ce seuil, l'arrondi d'un pixel suffit à l'expliquer
    if (fit === 'fill' && stretch > 0.04) images.distorted.push({ el: label, by: Math.round(stretch * 100) })
    const scale = fit === 'contain' || fit === 'scale-down' ? Math.min(rw, rh) : fit === 'none' ? 1 : Math.max(rw, rh)
    if (!vector && scale > 1.15) images.blurry.push({ el: label, scale: round(scale) })
  }
  // 11. états : une surface opaque au repos ne devient pas translucide au survol, au focus ou à l'appui.
  // Posée sur une image ou à cheval sur deux fonds, elle laisse alors voir ce qu'elle recouvre.
  const states = []
  {
    const STATE = /(?<!\\):(hover|focus-visible|focus-within|focus|active)\b/g, seen = new Set()
    const alphaOf = (c) => { // rgb(), rgba(), oklab(… / a), color(srgb … / a)
      if (!c || c === 'transparent') return 0
      const legacy = c.match(/^rgba?\(([^)]+)\)$/)
      if (legacy) { const p = legacy[1].split(/[,/\s]+/).filter(Boolean); return p.length > 3 ? (p[3].endsWith('%') ? parseFloat(p[3]) / 100 : parseFloat(p[3])) : 1 }
      const modern = c.match(/\/\s*([\d.]+%?)\s*\)$/)
      return modern ? (modern[1].endsWith('%') ? parseFloat(modern[1]) / 100 : parseFloat(modern[1])) : 1
    }
    const behind = (el, r) => { // ce qui se peint derrière l'élément, en cinq points
      const sig = new Set()
      for (const [x, y] of [[r.left + 6, r.top + 6], [r.right - 6, r.top + 6], [r.left + 6, r.bottom - 6], [r.right - 6, r.bottom - 6], [r.left + r.width / 2, r.top + r.height / 2]]) {
        if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue
        let found = 'page'
        for (const u of document.elementsFromPoint(x, y)) {
          if (u === el || el.contains(u)) continue
          const us = getComputedStyle(u)
          if (/^(IMG|CANVAS|VIDEO|PICTURE)$/.test(u.tagName) || (us.backgroundImage && us.backgroundImage !== 'none')) { found = 'image'; break }
          if (alphaOf(us.backgroundColor) > 0.5) { found = us.backgroundColor; break }
        }
        sig.add(found)
      }
      return sig.has('image') ? 'une image' : sig.size > 1 ? 'deux fonds' : 'un fond uni'
    }
    const visit = (sel, style) => {
      if (!sel || !sel.match(STATE)) return
      const bg = style.getPropertyValue('background'), value = style.getPropertyValue('background-color') || (bg && !/url\(|gradient/.test(bg) ? bg : '')
      if (!value || /^(inherit|initial|unset|revert)/.test(value)) return
      const which = [...new Set([...sel.matchAll(STATE)].map((x) => x[1]))]
      let els
      try { els = document.querySelectorAll(sel.replace(STATE, '')) } catch { return } // :not(:hover) devient :not() : sélecteur illisible, on passe
      for (const el of els) {
        const i = info.get(el); if (!i || i.r.width < 8 || i.r.height < 8 || alphaOf(i.st.backgroundColor) < 0.99) continue
        const probe = document.createElement('i'); probe.style.cssText = 'position:absolute;width:0;height:0;pointer-events:none'; probe.style.backgroundColor = value
        el.appendChild(probe); const alpha = alphaOf(getComputedStyle(probe).backgroundColor); probe.remove() // dans l'élément : ses variables s'appliquent
        if (alpha >= 0.95) continue
        const key = `${name(el)}|${which}|${Math.round(alpha * 100)}`; if (seen.has(key)) continue; seen.add(key)
        // amené à l'écran le temps de regarder derrière lui, puis chaque défilement est remis où il était
        const scrolls = []; for (let a = el.parentElement; a; a = a.parentElement) scrolls.push([a, a.scrollTop, a.scrollLeft])
        el.scrollIntoView({ block: 'center' })
        states.push({ el: name(el), text: (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40), state: which.join(', '), alpha: round(alpha), over: behind(el, el.getBoundingClientRect()) })
        for (const [a, top, left] of scrolls) { a.scrollTop = top; a.scrollLeft = left }
      }
    }
    const walk = (rules, parent) => { // CSS imbriqué (Tailwind 4) : « & » reprend le sélecteur du parent
      for (const rule of rules) {
        const kind = rule.constructor.name
        if (kind === 'CSSStyleRule') {
          const sel = parent ? rule.selectorText.split(',').map((x) => (x.includes('&') ? x.replaceAll('&', `:is(${parent})`) : `:is(${parent}) ${x}`)).join(',') : rule.selectorText
          visit(sel, rule.style); if (rule.cssRules?.length) walk(rule.cssRules, sel)
        } else if (kind === 'CSSNestedDeclarations') visit(parent, rule.style)
        else if (rule.cssRules) walk(rule.cssRules, parent)
      }
    }
    for (const sheet of document.styleSheets) { let rules; try { rules = sheet.cssRules } catch { continue } walk(rules, '') } // feuille d'une autre origine : illisible
  }
  const htmlStyle = getComputedStyle(document.documentElement)
  return { elements: info.size, root: parseFloat(htmlStyle.fontSize), radii, spacing, depth, elev, contrast, typo, coherence, overflow, images, states, scheme: htmlStyle.colorScheme, height: document.documentElement.scrollHeight }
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
const slug = (u) => (new URL(u).pathname.replace(/^\/|\/$/g, '').replace(/[^a-z0-9]+/gi, '-') || 'accueil').slice(0, 60)
async function capture(tab, url, width, theme, height) {
  if (!opt.captures) return
  // le haut de la page suffit à l'œil : 2 400 px au plus, pour une image lisible
  writeFileSync(join(opt.captures, `${slug(url)}-${width}-${theme}.png`), Buffer.from(await tab.shot({ width, height: Math.min(Math.max(height, 900), 2400) }), 'base64'))
}
/* c8 ignore start */
function inPageForceDark(on) { // thème sombre posé par une classe ou un attribut (Tailwind, shadcn, next-themes, DaisyUI)
  const h = document.documentElement
  if (on) { h.dataset.designCheck = `${h.className}|${h.dataset.theme ?? ''}|${h.style.colorScheme}`; h.classList.remove('light'); h.classList.add('dark'); h.dataset.theme = 'dark'; h.style.colorScheme = 'dark' }
  else if (h.dataset.designCheck !== undefined) { const [c, t, cs] = h.dataset.designCheck.split('|'); h.className = c; t ? (h.dataset.theme = t) : delete h.dataset.theme; h.style.colorScheme = cs; delete h.dataset.designCheck }
}
/* c8 ignore stop */
async function readPage(tab, blank, url, width) {
  await tab.size(width); await tab.scheme('light')
  const nav = await tab.go(url)
  if (nav.error || nav.status >= 400) return { url, error: nav.error || `HTTP ${nav.status}` }
  const page = await tab.run(inPageLinks)
  // fait défiler pour déclencher les chargements différés, puis revient en haut
  await tab.run(async function () { const h = Math.min(document.documentElement.scrollHeight, 12000); for (let y = 0; y < h; y += 700) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 40)) } scrollTo(0, 0); await new Promise((r) => setTimeout(r, 400)) })
  const m = await tab.run(inPageMeasure, VENDOR)
  m.width = width
  await capture(tab, page.url, width, 'clair', m.height)
  // une valeur qui bouge quand la fenêtre rétrécit un peu est fluide (clamp, vw) : elle est voulue
  await tab.size(width - 24); await sleep(150)
  const narrowed = await tab.run(inPageMeasure, VENDOR), narrow = new Map(narrowed.spacing.map((s) => [s[0], s[1]]))
  await tab.size(width); await sleep(100)
  const fixed = m.spacing.filter((s) => !narrow.has(s[0]) || Math.abs(narrow.get(s[0]) - s[1]) < 0.02)
  if (narrowed.root !== m.root) m.root = 16 // 1rem fluide
  m.fluid = m.spacing.length - fixed.length; m.spacing = fixed
  // second passage en thème sombre : par la préférence du système, sinon par la classe « dark »
  if (m.elev.page > 30) {
    await tab.scheme('dark'); await sleep(400)
    let d = await tab.run(inPageMeasure, VENDOR), how = 'préférence du système'
    if (d.elev.page > 30) { await tab.run(inPageForceDark, true); await sleep(300); d = await tab.run(inPageMeasure, VENDOR); how = 'classe dark' }
    if (d.elev.page <= 30) {
      m.elev = { ...d.elev, theme: true }
      m.dark = { how, contrast: d.contrast, scheme: d.scheme, states: d.states }
      await capture(tab, page.url, width, 'sombre', d.height)
    }
    await tab.run(inPageForceDark, false); await tab.scheme('light'); await sleep(200)
  } else m.dark = { how: 'page sombre', contrast: null, scheme: m.scheme }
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
  // sans color-scheme: dark, les barres de défilement et les champs natifs restent clairs sur fond sombre
  const elevLine = out.find((f) => f.rule === 'elevation'), darkRead = ms.find((m) => m.dark)
  if (elevLine && darkRead) { elevLine.msg += ` (thème sombre lu par ${darkRead.dark.how})`; if (!/dark/.test(darkRead.dark.scheme) && elevLine.level !== 'na') { elevLine.msg += ' ; color-scheme: dark absent de <html>'; if (elevLine.level === 'ok') elevLine.level = 'warn' } }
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
  // contraste : AA de WCAG 2.2, soit 4,5 pour 1, et 3 pour 1 dès 24 px ou 18,66 px en gras ; les deux thèmes
  const at = (m) => (opt.widths.length > 1 ? ` à ${m.width} px` : '')
  const cons = ms.flatMap((m) => [[m.contrast, '', m], [m.dark?.contrast, ' en sombre', m]]).filter(([c]) => c)
  const cChecked = cons.reduce((a, [c]) => a + c.checked, 0), cUnknown = cons.reduce((a, [c]) => a + c.unknown, 0)
  const weak = cons.flatMap(([c, theme, m]) => c.low.map((l) => ({ ...l, where: theme + at(m) })))
  if (!cChecked) add('contraste', 'na', cUnknown ? `${cUnknown} textes sur image ou dégradé, à juger à l'œil` : 'aucun texte mesurable')
  else if (!weak.length) add('contraste', 'ok', `${cChecked} textes mesurés, tous à 4,5 pour 1 ou plus${cUnknown ? ` ; ${cUnknown} sur image ou dégradé, à juger à l'œil` : ''}`)
  else {
    const kinds = uniq(weak, (l) => `${l.el}|${l.fg}|${l.bg}|${l.where}`), worst = Math.min(...weak.map((l) => l.ratio))
    // sous 3 pour 1, même un grand titre échoue : c'est un écart quel que soit le nombre ; au-dessus, un écart s'il est répandu
    add('contraste', worst < 3 || weak.length / cChecked > 0.1 ? 'error' : 'warn', `${weak.length} textes sur ${cChecked} sous le contraste AA (le plus faible : ${String(worst).replace('.', ',')} pour 1)${cUnknown ? ` ; ${cUnknown} sur image ou dégradé, à juger à l'œil` : ''}`,
      { examples: kinds.sort((a, b) => a.x.ratio - b.x.ratio).slice(0, 8).map(({ x, n }) => `${x.el} « ${x.text} » : ${x.ratio} pour 1, attendu ${x.need} (${x.fg} sur ${x.bg})${x.where}${n > 1 ? ` ×${n}` : ''}`) })
  }
  // typographie : une échelle courte, un texte lisible, les bons signes. Repères, jamais un ✗.
  const sum = (key) => { const t = {}; for (const m of ms) for (const [k, n] of Object.entries(m.typo[key])) t[k] = (t[k] || 0) + n; return t }
  // une taille vue une seule fois ne fait pas partie de l'échelle (un logo, un chiffre géant)
  const everySize = Object.entries(sum('sizes')), sizes = (everySize.some(([, n]) => n >= 2) ? everySize.filter(([, n]) => n >= 2) : everySize).map(([k]) => Number(k)).sort((a, b) => a - b), weights = Object.keys(sum('weights')), fams = Object.keys(sum('families'))
  const small = ms.flatMap((m) => m.typo.small), tight = ms.flatMap((m) => m.typo.tight), long = ms.flatMap((m) => m.typo.long)
  const signs = ms.reduce((a, m) => ({ dots: a.dots + m.typo.signs.dots, quotes: a.quotes + m.typo.signs.quotes, spaces: a.spaces + m.typo.signs.spaces, examples: [...a.examples, ...m.typo.signs.examples] }), { dots: 0, quotes: 0, spaces: 0, examples: [] })
  if (!sizes.length) add('typo', 'na', 'aucun texte')
  else {
    const ex = []
    // une échelle typographique tient en 6 à 9 tailles ; au-delà de 10, les tailles ne se distinguent plus à l'œil
    if (sizes.length > 10) ex.push(`${sizes.length} tailles de texte : ${sizes.join(', ')} px. Une échelle en a 6 à 9`)
    if (weights.length > 4) ex.push(`${weights.length} graisses : ${weights.join(', ')}. Trois suffisent en général`)
    if (fams.length > 3) ex.push(`${fams.length} polices : ${fams.join(', ')}`)
    if (small.length) ex.push(`${small.length} textes sous 12 px, par ex. ${uniq(small, (x) => `${x.el}|${x.size}`).slice(0, 3).map(({ x }) => `${x.el} à ${x.size} px (« ${x.text} »)`).join(' ; ')}`)
    if (tight.length) ex.push(`${tight.length} paragraphes à l'interligne serré (sous 1,3), par ex. ${tight[0].el} à ${tight[0].ratio}`)
    if (long.length) ex.push(`${long.length} paragraphes de plus de 90 signes par ligne (viser 45 à 75), par ex. ${long[0].el} : ${long[0].chars}`)
    if (signs.dots + signs.quotes + signs.spaces) ex.push(`signes : ${[signs.dots && `${signs.dots} « ... » au lieu de « … »`, signs.quotes && `${signs.quotes} apostrophes droites`, signs.spaces && `${signs.spaces} espaces ordinaires devant ; : ! ? ou dans « » (insécable attendue)`].filter(Boolean).join(', ')}, par ex. « ${[...new Set(signs.examples)].slice(0, 3).join(' » ; « ')} »`)
    add('typo', ex.length ? 'warn' : 'ok', `${sizes.length} tailles de ${sizes[0]} à ${sizes.at(-1)} px, ${weights.length} graisses, ${fams.length} police${fams.length > 1 ? 's' : ''}${ex.length ? ` : ${ex.length} point${ex.length > 1 ? 's' : ''} à juger` : ''}`, ex.length ? { examples: ex } : {})
  }
  // cohérence : un système a peu de valeurs. Au-delà, chaque composant a inventé la sienne.
  const rad = {}; for (const m of ms) for (const [k, n] of Object.entries(m.coherence.radii)) rad[k] = (rad[k] || 0) + n
  const radKinds = Object.entries(rad).filter(([, n]) => n >= 2).map(([k]) => Number(k)).sort((a, b) => a - b), shadows = Math.max(...ms.map((m) => m.coherence.shadows)), inks = Math.max(...ms.map((m) => m.coherence.inks))
  const loose = [radKinds.length > 6 && `${radKinds.length} rayons différents (${radKinds.join(', ')} px) : une échelle en a 3 à 5`, shadows > 4 && `${shadows} ombres différentes sur une même page : 2 ou 3 niveaux suffisent`, inks > 8 && `${inks} couleurs de texte sur une même page : viser 3 à 5 (titre, texte, secondaire, accent, état)`].filter(Boolean)
  add('coherence', loose.length ? 'warn' : 'ok', `${radKinds.length} rayons, ${shadows} ombres, ${inks} couleurs de texte au plus par page`, loose.length ? { examples: loose } : {})
  // débordement : la page ne défile jamais de côté (WCAG 1.4.10 à 320 px), un texte coupé garde ses points de suspension
  const wide = ms.filter((m) => m.overflow.by > 1), cut = ms.flatMap((m) => m.overflow.clipped.map((c) => ({ ...c, where: at(m) })))
  // sans balise viewport, un téléphone dessine la page en 980 px puis la réduit : tout devient minuscule
  const noViewport = ms.filter((m) => m.width < 500 && !m.overflow.viewport)
  if (noViewport.length) add('debordement', 'error', `pas de balise <meta name="viewport" content="width=device-width"> : sur téléphone, la page s'affiche en 980 px réduite (${noViewport.length} page${noViewport.length > 1 ? 's' : ''})`)
  else if (wide.length) add('debordement', 'error', `${wide.length} page${wide.length > 1 ? 's' : ''} sur ${ms.length} défile${wide.length > 1 ? 'nt' : ''} de côté`, { examples: wide.slice(0, 6).map((m) => `${pages[ms.indexOf(m)].url} à ${m.width} px : ${m.overflow.by} px de trop${m.overflow.inside ? ` dans ${m.overflow.inside}` : ''}${m.overflow.culprits.length ? `, à cause de ${m.overflow.culprits.map((c) => `${c.el} (+${c.right} px)`).join(', ')}` : ''}`) })
  else add('debordement', cut.length ? 'warn' : 'ok', cut.length ? `aucune page ne défile de côté ; ${cut.length} textes coupés net, sans points de suspension` : `aucune page ne défile de côté (${[...new Set(ms.map((m) => m.width))].join(', ')} px)`, cut.length ? { examples: uniq(cut, (c) => c.el).slice(0, 5).map(({ x, n }) => `${x.el} « ${x.text} »${x.where}${n > 1 ? ` ×${n}` : ''}`) } : {})
  // images : une image déformée est un écart ; agrandie au-delà de sa taille, elle est floue
  const imgs = ms.reduce((a, m) => a + m.images.checked, 0), bent = ms.flatMap((m) => m.images.distorted), blur = ms.flatMap((m) => m.images.blurry), noAlt = ms.reduce((a, m) => a + m.images.noAlt, 0)
  if (!imgs) add('images', 'na', 'aucune image')
  else if (bent.length) add('images', 'error', `${bent.length} image${bent.length > 1 ? 's' : ''} déformée${bent.length > 1 ? 's' : ''} sur ${imgs}`, { examples: uniq(bent, (x) => x.el).slice(0, 5).map(({ x, n }) => `${x.el} : étirée de ${x.by} %, poser object-fit: cover ou les bonnes proportions${n > 1 ? ` ×${n}` : ''}`) })
  else if (blur.length || noAlt) add('images', 'warn', `${imgs} images, aucune déformée${blur.length ? ` ; ${blur.length} agrandies au-delà de leur taille` : ''}${noAlt ? ` ; ${noAlt} sans attribut alt` : ''}`, blur.length ? { examples: uniq(blur, (x) => x.el).slice(0, 5).map(({ x, n }) => `${x.el} : affichée à ${x.scale} fois sa taille${n > 1 ? ` ×${n}` : ''}`) } : {})
  else add('images', 'ok', `${imgs} images, ni déformées ni agrandies`)
  // états : opaque au repos, translucide dans un état. Sur une image ou à cheval sur deux fonds, c'est un écart.
  const st = ms.flatMap((m) => [...m.states.map((x) => ({ ...x, where: at(m) })), ...(m.dark?.states || []).map((x) => ({ ...x, where: `${at(m)}, thème sombre` }))])
  const through = st.filter((x) => x.over !== 'un fond uni' && x.alpha < 0.7), faint = st.filter((x) => !through.includes(x))
  const say = (x, n) => `${x.el} « ${x.text} » : ${Math.round(x.alpha * 100)} % d'opacité au ${x.state.replace('hover', 'survol').replace('focus-visible', 'focus').replace('active', 'appui')}, sur ${x.over}${x.where}${n > 1 ? ` ×${n}` : ''}`
  if (through.length) add('etats', 'error', `${uniq(through, (x) => x.el + x.state).length} surface${through.length > 1 ? 's' : ''} opaque${through.length > 1 ? 's' : ''} au repos laisse${through.length > 1 ? 'nt' : ''} voir ce qu'elle${through.length > 1 ? 's' : ''} recouvre${through.length > 1 ? 'nt' : ''} dans un état`, { examples: uniq(through, (x) => x.el + x.state).slice(0, 5).map(({ x, n }) => say(x, n)) })
  else if (faint.length) add('etats', 'warn', `${uniq(faint, (x) => x.el + x.state).length} surface${faint.length > 1 ? 's' : ''} opaque${faint.length > 1 ? 's' : ''} au repos devien${faint.length > 1 ? 'nent' : 't'} translucide${faint.length > 1 ? 's' : ''} dans un état : à juger là où elle${faint.length > 1 ? 's' : ''} recouvre${faint.length > 1 ? 'nt' : ''} autre chose qu'un fond uni`, { examples: uniq(faint, (x) => x.el + x.state).slice(0, 5).map(({ x, n }) => say(x, n)) })
  else add('etats', 'ok', 'aucune surface opaque ne devient translucide au survol, au focus ou à l\'appui')
  return out
}

async function check(b, t) {
  const site = (h) => h.split('.').slice(-2).join('.')
  const tab = await openTab(b), blank = await openTab(b)
  try {
    const W = opt.widths[0]
    if (opt.cookies.length) await tab.cookies(t.url, opt.cookies)
    const first = await readPage(tab, blank, t.url, W)
    if (first.error) return { ...t, kind: /HTTP 40[13]|INVALID_AUTH_CREDENTIALS/.test(first.error) ? 'protégé' : 'injoignable', status: first.error, pages: 0, findings: [] }
    const host = new URL(first.url).hostname
    if (host !== new URL(t.url).hostname && /(^|\.)vercel\.com$/.test(host)) return { ...t, final: first.url, kind: 'protégé', pages: 0, findings: [] }
    // renvoi vers un fournisseur d'identité : la page lue n'est pas celle du projet
    if (site(host) !== site(new URL(t.url).hostname) && IDP.test(host)) return { ...t, final: `https://${host}`, kind: 'connexion externe', pages: 0, findings: [] }
    const pages = [first], errors = [], key = (u) => u.replace(/[?#].*$/, '').replace(/\/$/, ''), done = new Set([key(first.url)])
    // les routes demandées passent avant les liens trouvés
    const asked = t.routes ? opt.routes.map((r) => new URL(r, first.url).href) : [], queue = [...asked, ...first.links], limit = Math.max(opt.pages, asked.length + 1)
    // une page par gabarit d'abord : /blog/a et /blog/b se ressemblent
    const shape = (u) => new URL(u).pathname.split('/').slice(0, 2).join('/'), shapes = new Set([shape(first.url)])
    while (pages.length < limit && queue.length) {
      let i = queue.findIndex((u) => !done.has(key(u)) && (asked.includes(u) || !shapes.has(shape(u))))
      if (i < 0) i = queue.findIndex((u) => !done.has(key(u)))
      if (i < 0) break
      const [u] = queue.splice(i, 1); done.add(key(u)); shapes.add(shape(u))
      const p = await readPage(tab, blank, u, W).catch((e) => ({ url: u, error: e.message }))
      if (p.error) { errors.push(`${u} (${p.error})`); if (errors.length > 5) break; continue }
      if (new URL(p.url).origin !== new URL(first.url).origin || (key(p.url) !== key(u) && done.has(key(p.url)))) continue
      done.add(key(p.url)); pages.push(p); queue.push(...p.links)
    }
    // les mêmes pages aux autres largeurs
    const read = pages.map((p) => p.url), all = [...pages]
    for (const w of opt.widths.slice(1)) for (const u of read) { const p = await readPage(tab, blank, u, w).catch((e) => ({ url: u, error: e.message })); p.error ? errors.push(`${u} à ${w} px (${p.error})`) : all.push(p) }
    return { ...t, final: first.url, title: first.title, kind: first.login ? 'page de connexion' : 'site', pages: pages.length, widths: opt.widths, read, errors, findings: verdict(all) }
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
if (!targets.length) { console.error(USAGE); process.exit(2) }
if (opt.routes.length) targets[0].routes = true
if (opt.cookies.length && targets.some((t) => t.url && !/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/.test(t.url))) console.error('! cookie posé sur un site en ligne : seulement une session de dev ou de préversion, jamais la production')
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
  console.log(`\n## ${r.name}  ${r.final || r.url || ''}\n${r.kind}${r.status ? ` (${r.status})` : ''}, ${r.pages} page(s) lue(s)${r.widths ? ` à ${r.widths.join(' et ')} px` : ''}`)
  for (const f of r.findings) { console.log(`${{ error: '✗', warn: '△', ok: '✓', na: '–' }[f.level]} ${f.rule} : ${f.msg}`); for (const e of f.examples || []) console.log(`    ${e}`) }
  for (const e of r.errors || []) console.log(`! page non lue : ${e}`)
}
process.exitCode = results.some((r) => r.findings.some((f) => f.level === 'error')) ? 1 : 0
