import http from 'node:http'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert'

const page = (css, body) => `<!doctype html><html><head><title>t</title><style>*{margin:0;padding:0;box-sizing:border-box}${css}</style></head><body>${body}</body></html>`
const svg = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"><rect width="200" height="100" fill="#345"/></svg>')}`
const good = page(`
  html{color-scheme:dark}body{background:#0f1115;color:#eee;min-height:900px;font:16px/1.5 sans-serif}
  header{background:#1b1f27;height:280px;padding:16px}img{display:block;width:200px;height:100px}
  .card{background:#262b35;border-radius:24px;padding:8px;width:400px;margin:24px auto;border:0;
    box-shadow:0 12px 32px rgba(0,0,0,.3),0 1px 3px rgba(0,0,0,.4),inset 0 1px 0 rgba(255,255,255,.08)}
  .in{background:#323846;border-radius:16px;padding:clamp(13px,1.37vw,40px);height:120px}
  .clip{overflow:hidden;border-radius:20px;width:300px;background:#262b35}.clip div{background:#323846;height:60px}
  .far{background:#262b35;border-radius:12px;padding:32px;width:300px}.far i{display:block;background:#323846;height:40px;border-radius:4px}
  .cta{background:#4f7cff;height:90px;width:700px}`,
  `<header>x</header><p>Un texte clair sur fond sombre, lisible.</p><img alt="" src="${svg}"><div class="card"><div class="in">a</div></div>` + '<div class="clip"><div>b</div></div><div class="far"><i></i></div><div class="cta"></div><a href="/b">b</a>')
const bad = page(`
  body{background:#222630;color:#eee;min-height:900px}
  .card{background:#0c0e12;border-radius:24px;padding:7px;width:400px;margin:13px;box-shadow:0 4px 20px rgba(0,0,0,.5)}
  .in{background:#07080a;border-radius:24px;padding:11px;height:100px}
  .r{background:#e11;height:200px}.g{background:#1b2;height:200px}.b{background:#22e;height:200px}.y{background:#ec1;height:200px}
  .dim{color:#3d4352;font-size:9px}.wide{width:2000px;height:10px}img{width:200px;height:200px}`,
  `<p class="dim">Texte presque invisible...</p><img src="${svg}"><div class="wide"></div>` + '<div class="card"><div class="in">a</div></div><div class="r"></div><div class="g"></div><div class="b"></div><div class="y"></div>')
const themed = page(`html{color-scheme:light dark}body{background:#fff}.c{background:#f2f2f2;width:300px;height:200px}@media(prefers-color-scheme:dark){body{background:#111}.c{background:#222}}`, '<div class="c">x</div>')
// ce qui ressemble à un écart sans en être un
const traps = page(`html{color-scheme:dark}body{background:#101318;color:#eee;min-height:900px}
  .dot{position:absolute;left:50%;top:50%;width:9px;height:9px;margin:-4.5px 0 0 -4.5px;background:#ccc;border-radius:50%}
  .w{display:inline-block;font-size:30px;margin-right:.22em;padding-bottom:.14em;margin-bottom:-.14em}
  .far{background:#1c212a;border-radius:24px;padding:20px;width:300px}.far i{display:block;width:52px;height:52px;border-radius:16px;background:#2a303c}
  .band{background:#07090c;height:120px}.up{background:#1c212a;width:300px;height:60px}.grid{display:grid;grid-template-columns:1fr 1fr;gap:1px;background:#2b303a;width:600px}.grid div{background:#101318;height:100px;padding:16px}
  button{background:#1c212a;color:#eee;border:0;padding:8px 16px;height:40px;box-shadow:0 1px 2px rgba(0,0,0,.5)}
  #cookiescript_injected{position:fixed;left:0;right:0;bottom:0;height:400px;padding:15px;background:#e11;box-shadow:0 0 9px #000}
  canvas{position:absolute;left:0;top:500px;width:100%;height:400px;background:#1b2}`,
  '<div class="dot"></div><p><span class="w">deux</span><span class="w">mots</span></p><div class="far"><i></i></div><div class="grid"><div>a</div><div>b</div></div><button>ok</button><div class="band"></div><div class="band"></div><div class="up"></div><div id="cookiescript_injected">cookies</div><canvas></canvas>').replace('<style>', '<style nonce="a">')
const second = page('html{font-size:14px}body{background:#f7f7f7;min-height:900px}aside{background:#0c5128;width:27%;height:900px}form{padding:1.5rem}', '<aside></aside><form>x</form>')
const serve = (html, head = {}) => new Promise((ok) => { const s = http.createServer((q, r) => { r.writeHead(q.url === '/x' ? 500 : 200, { 'content-type': 'text/html', ...head }); r.end(html) }).listen(0, () => ok(`http://localhost:${s.address().port}`)) })

const script = fileURLToPath(new URL('../scripts/design-check.mjs', import.meta.url))
const run = (...a) => new Promise((ok) => { const p = spawn(process.execPath, [script, ...a, '--json'], { stdio: ['ignore', 'pipe', 'inherit'] }); let o = ''; p.stdout.on('data', (d) => (o += d)); p.on('close', (code) => ok({ code, r: JSON.parse(o) })) })
const levels = (x) => Object.fromEntries(x.findings.map((f) => [f.rule, f.level]))

const [g, b, t] = await Promise.all([good, bad, themed].map(serve))
const { code, r } = await run(g, b, t, `${t}/x`)
if (process.env.DEBUG) console.log(JSON.stringify(r, null, 1))
const five = (x) => { const { rayons, espacements, profondeur, elevation, couleurs } = levels(x); return { rayons, espacements, profondeur, elevation, couleurs } }
const msg = (x, rule) => { const f = x.findings.find((f) => f.rule === rule); return `${f.msg} ${(f.examples || []).join(' ')}` }
assert.deepEqual(levels(r[0]), { rayons: 'ok', espacements: 'ok', profondeur: 'ok', elevation: 'ok', couleurs: 'ok', contraste: 'ok', typo: 'ok', coherence: 'ok', debordement: 'ok', images: 'ok', etats: 'ok' })
assert.equal(r[0].pages, 2)
assert.deepEqual(levels(r[1]), { rayons: 'error', espacements: 'error', profondeur: 'warn', elevation: 'warn', couleurs: 'warn', contraste: 'error', typo: 'warn', coherence: 'ok', debordement: 'error', images: 'error', etats: 'ok' })
assert.match(r[1].findings[0].examples[0], /24px, attendu 17px/)
assert.match(msg(r[1], 'contraste'), /p\.dim .*pour 1, attendu 4\.5/)
assert.match(msg(r[1], 'typo'), /sous 12 px.*« \.\.\. »/s)
assert.match(msg(r[1], 'debordement'), /div\.wide/)
assert.match(msg(r[1], 'images'), /étirée de 100 %/)
assert.match(msg(r[1], 'elevation'), /color-scheme: dark absent/)
assert.equal(levels(r[2]).elevation, 'ok', 'thème sombre non lu')
assert.match(msg(r[2], 'elevation'), /préférence du système/)
assert.equal(levels(r[2]).rayons, 'na')
assert.equal(r[3].kind, 'injoignable')
assert.equal(code, 1)
const [p, q] = await Promise.all([serve(traps, { 'content-security-policy': "style-src 'nonce-a'" }), serve(second)])
const { r: f } = await run(p, `${q}/login`)
if (process.env.DEBUG) console.log(JSON.stringify(f, null, 1))
assert.deepEqual(five(f[0]), { rayons: 'na', espacements: 'ok', profondeur: 'na', elevation: 'ok', couleurs: 'warn' })
assert.match(f[0].findings[3].msg, /^2 surfaces sur 2 /, 'filets ou bande pleine largeur pris pour des surfaces')
assert.match(f[0].findings[4].msg, /aucune couleur vive/, 'bandeau cookies ou canvas compté dans les couleurs')
assert.equal(f[1].kind, 'page de connexion')
assert.equal(levels(f[1]).couleurs, 'ok', 'couleur secondaire prise pour un accent')
assert.match(f[1].findings[1].msg, /1rem vaut 14px/)
const ign = await run(b, '--ignore', 'rayons,espacements,contraste,debordement,images')
assert.deepEqual([ign.code, ign.r[0].findings.length], [0, 6])

// thème sombre posé par une classe, page derrière une session, routes demandées, deux largeurs, signes français
const klass = page('html{color-scheme:light dark}body{background:#fff;color:#111;min-height:900px}.c{background:#f2f2f2;width:300px;height:200px}.dark body{background:#111;color:#eee}.dark .c{background:#222}.dark .low{color:#2c2c2c}', '<div class="c">xx</div><p class="low">Lisible en clair, pas en sombre</p>')
const fr = page('body{background:#fff;color:#111;font:16px/1.5 sans-serif}.fix{width:800px;height:20px;background:#eee}.over{position:relative;height:200px}.over img{position:absolute;inset:0;width:100%;height:100%}.over b{position:relative;color:#fff}', `<p>Bonjour ! L'heure : 12:30, voir https://exemple.ch</p><div class="fix"></div><div class="over"><img alt="" src="${svg}"><b>Titre blanc sur image</b></div><a href="/autre">autre</a>`).replace('<html>', '<html lang="fr">').replace('<head>', '<head><meta name="viewport" content="width=device-width, initial-scale=1">')
const guarded = (html) => new Promise((ok) => { const s = http.createServer((q, r) => { const inside = /s=1/.test(q.headers.cookie || ''); r.writeHead(inside ? 200 : 401, { 'content-type': 'text/html' }); r.end(inside ? html : 'non') }).listen(0, () => ok(`http://localhost:${s.address().port}`)) })
const [k, w, s] = await Promise.all([serve(klass), serve(fr), guarded(good)])
const { r: c } = await run(k)
assert.match(msg(c[0], 'elevation'), /classe dark/, 'thème sombre par classe non lu')
assert.match(msg(c[0], 'contraste'), /p\.low .* en sombre/, 'contraste non mesuré en sombre')
const { r: v } = await run(w, '--width', '1440,390', '--routes', '/demandee', '--pages', '1')
assert.deepEqual(v[0].read.map((u) => new URL(u).pathname), ['/', '/demandee'], 'route demandée non lue')
assert.match(msg(v[0], 'debordement'), /à 390 px : \d+ px de trop.*div\.fix/)
assert.doesNotMatch(msg(v[0], 'debordement'), /à 1440 px/)
assert.match(msg(v[0], 'typo'), /1 espaces ordinaires|espaces ordinaires/)
assert.doesNotMatch(msg(v[0], 'typo'), /12:30|exemple\.ch|apostrophes droites, .*https/)
assert.equal(levels(v[0]).contraste, 'ok', 'texte posé sur une image compté comme un écart')
assert.match(msg(v[0], 'contraste'), /sur image ou dégradé/)
// une app qui défile dans son <main> : le document ne déborde jamais, la boîte si
const shell = page('html,body{height:100%;overflow:hidden}body{background:#fff;color:#111;display:flex}nav{width:200px;flex:none}main{flex:1;min-width:0;overflow:auto}.tall{height:2000px}.plate{width:calc(100% + 15px);height:40px;background:#eee}.table{overflow-x:auto}.table div{width:3000px;height:20px}', '<nav>menu</nav><main><div class="plate"></div><div class="table"><div>large, dans sa boîte</div></div><div class="tall">x</div></main>')
const [sh] = await Promise.all([serve(shell)])
const { r: inner } = await run(sh, '--pages', '1')
assert.match(msg(inner[0], 'debordement'), /15 px de trop dans main.*div\.plate \(\+15 px\)/, 'débordement de la boîte qui défile non vu')
assert.doesNotMatch(msg(inner[0], 'debordement'), /div\.table/, 'tableau dans sa propre boîte défilante compté comme un débordement')
// un 100vw ignore la barre de défilement : invisible sans elle, 15 px de trop avec
const full = await serve(page('body{background:#fff;color:#111;min-height:3000px}.full{width:100vw;height:10px;background:#eee}', '<div class="full"></div>'))
assert.equal(levels((await run(full, '--pages', '1')).r[0]).debordement, 'ok')
assert.match(msg((await run(full, '--pages', '1', '--barres')).r[0], 'debordement'), /\d+ px de trop.*div\.full/, '--barres ne montre pas le 100vw qui dépasse')
const { r: phone } = await run(k, '--width', '390')
assert.match(msg(phone[0], 'debordement'), /pas de balise <meta name="viewport"/)
const { r: closed } = await run(s)
assert.equal(closed[0].kind, 'protégé')
const { r: open } = await run(s, '--cookie', 's=1')
assert.equal(open[0].kind, 'site', 'cookie de session non posé')
// états : une carte opaque à cheval sur une image devient translucide au survol (CSS imbriqué, comme Tailwind 4) ;
// un bouton transparent au repos qui se teinte au survol n'est pas un écart
const hover = page('html{color-scheme:dark}body{background:#101010;color:#eee;min-height:900px}.scene{height:300px;background:linear-gradient(90deg,#036,#c60)}.card{background:#1c1c1c;width:300px;height:200px;margin-top:-80px}.card{&:has(a:hover){background-color:rgb(40 40 40 / 0.4)}}.ghost{background:transparent;color:#eee;border:0}.ghost:hover{background-color:rgb(255 255 255 / 0.1)}.solid{background:#eee;color:#111;border:0}.solid:hover{background-color:#ccc}', '<div class="scene"></div><div class="card"><a href="#">Carte posée sur la scène</a></div><button class="ghost">Fantôme</button><button class="solid">Plein</button>')
const { r: e } = await run(await serve(hover))
assert.equal(levels(e[0]).etats, 'error', 'carte translucide au survol non relevée')
assert.match(msg(e[0], 'etats'), /div\.card .* 40 % d'opacité au survol, sur (une image|deux fonds)/)
assert.doesNotMatch(msg(e[0], 'etats'), /ghost|solid/)
assert.equal(levels(r[0]).etats, 'ok')
console.log('ok')
process.exit(0)
