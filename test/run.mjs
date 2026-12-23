import http from 'node:http'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert'

const page = (css, body) => `<!doctype html><html><head><title>t</title><style>*{margin:0;padding:0;box-sizing:border-box}${css}</style></head><body>${body}</body></html>`
const good = page(`
  body{background:#0f1115;color:#eee;min-height:900px}
  header{background:#1b1f27;height:280px;padding:16px}
  .card{background:#262b35;border-radius:24px;padding:8px;width:400px;margin:24px auto;border:0;
    box-shadow:0 12px 32px rgba(0,0,0,.3),0 1px 3px rgba(0,0,0,.4),inset 0 1px 0 rgba(255,255,255,.08)}
  .in{background:#323846;border-radius:16px;padding:clamp(13px,1.37vw,40px);height:120px}
  .clip{overflow:hidden;border-radius:20px;width:300px;background:#262b35}.clip div{background:#323846;height:60px}
  .far{background:#262b35;border-radius:12px;padding:32px;width:300px}.far i{display:block;background:#323846;height:40px;border-radius:4px}
  .cta{background:#4f7cff;height:90px;width:700px}`,
  '<header>x</header><div class="card"><div class="in">a</div></div><div class="clip"><div>b</div></div><div class="far"><i></i></div><div class="cta"></div><a href="/b">b</a>')
const bad = page(`
  body{background:#222630;color:#eee;min-height:900px}
  .card{background:#0c0e12;border-radius:24px;padding:7px;width:400px;margin:13px;box-shadow:0 4px 20px rgba(0,0,0,.5)}
  .in{background:#07080a;border-radius:24px;padding:11px;height:100px}
  .r{background:#e11;height:200px}.g{background:#1b2;height:200px}.b{background:#22e;height:200px}.y{background:#ec1;height:200px}`,
  '<div class="card"><div class="in">a</div></div><div class="r"></div><div class="g"></div><div class="b"></div><div class="y"></div>')
const themed = page(`body{background:#fff}.c{background:#f2f2f2;width:300px;height:200px}@media(prefers-color-scheme:dark){body{background:#111}.c{background:#222}}`, '<div class="c">x</div>')
// ce qui ressemble à un écart sans en être un
const traps = page(`body{background:#101318;color:#eee;min-height:900px}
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
assert.deepEqual(levels(r[0]), { rayons: 'ok', espacements: 'ok', profondeur: 'ok', elevation: 'ok', couleurs: 'ok' })
assert.equal(r[0].pages, 2)
assert.deepEqual(levels(r[1]), { rayons: 'error', espacements: 'error', profondeur: 'warn', elevation: 'warn', couleurs: 'warn' })
assert.match(r[1].findings[0].examples[0], /24px, attendu 17px/)
assert.equal(levels(r[2]).elevation, 'ok', 'thème sombre non lu')
assert.equal(levels(r[2]).rayons, 'na')
assert.equal(r[3].kind, 'injoignable')
assert.equal(code, 1)
const [p, q] = await Promise.all([serve(traps, { 'content-security-policy': "style-src 'nonce-a'" }), serve(second)])
const { r: f } = await run(p, `${q}/login`)
if (process.env.DEBUG) console.log(JSON.stringify(f, null, 1))
assert.deepEqual(levels(f[0]), { rayons: 'na', espacements: 'ok', profondeur: 'na', elevation: 'ok', couleurs: 'warn' })
assert.match(f[0].findings[3].msg, /^2 surfaces sur 2 /, 'filets ou bande pleine largeur pris pour des surfaces')
assert.match(f[0].findings[4].msg, /aucune couleur vive/, 'bandeau cookies ou canvas compté dans les couleurs')
assert.equal(f[1].kind, 'page de connexion')
assert.equal(levels(f[1]).couleurs, 'ok', 'couleur secondaire prise pour un accent')
assert.match(f[1].findings[1].msg, /1rem vaut 14px/)
const ign = await run(b, '--ignore', 'rayons,espacements')
assert.deepEqual([ign.code, ign.r[0].findings.length], [0, 3])
console.log('ok')
process.exit(0)
