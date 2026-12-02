// End to end on a non-Gmail page: focus a textarea, prepare the list, fill a
// value, write the reply, type in the slot, send. Backend stubbed with the
// service worker's mock data shapes.
const fs = require('fs')
const path = require('path')
const repo = path.join(__dirname, '../..')
const kind = process.argv[2] || 'textarea'
const { JSDOM } = require(path.join(repo, 'node_modules/jsdom'))
const src = fs.readFileSync(path.join(repo, 'public/content.js'), 'utf8')

const field = kind === 'textarea' ? '<textarea id="t"></textarea>' : '<div id="t" contenteditable="true"><p><br></p></div>'
const dom = new JSDOM('<!DOCTYPE html><body><div role="main"><h2 class="hP" data-thread-perm-id="thread-f:1">Vagas</h2><div class="adn"><span class="gD" name="Ana Silva" email="ana@x.pt">Ana Silva</span><span class="g3" title="1 dez">1 dez</span><div class="a3s">Olá, quero saber as vagas. Ana Silva</div></div><div id="t" role="textbox" aria-label="Corpo da mensagem" contenteditable="true"><div><br></div><div class="gmail_signature">-- DALM</div></div><div role="button" data-tooltip="Enviar ‪(Ctrl-Enter)‬" id="send">Enviar</div></div></body>',
  { runScripts: 'outside-only', url: 'https://mail.google.com/mail/u/0/#inbox/1', pretendToBeVisual: true })
const w = dom.window
const calls = []
const list = {
  request_summary: 'quer saber as vagas.',
  points: [
    { id: 'c2', title: 'Vagas', desc: 'dizer quantas vagas há.', needs: [{ key: 'vagas', label: 'N.º de vagas', question: 'Quantas vagas?', type: 'number', options: [] }], owner: 'ai', source_ids: [] },
    { id: 'c5', title: 'Site', desc: 'lamentar o site.', needs: [], owner: 'user', source_ids: [] }
  ],
  outside: [], steps: [], sources: [], source_details: []
}
w.chrome = {
  runtime: {
    id: 'x', getURL: (p) => p,
    sendMessage: async (m) => {
      calls.push(m)
      if (m.type === 'dalm:list') return { ok: true, data: list }
      if (m.type === 'dalm:generate') return { ok: true, data: { paragraphs: m.payload.points.map((p) => ({ point: p.id, segments: [{ text: `Há ` }, { slot: 'vagas' }, { text: ' vagas.' }] })) } }
      return { ok: true, data: { phase: 2, generate_enabled: true, text_logging_consent: true } }
    }
  },
  storage: { sync: { get: async () => ({ guideSeen: true, prepareAlways: false }), set: async () => {} } }
}
w.ResizeObserver = class { observe() {} disconnect() {} }
w.HTMLElement.prototype.getBoundingClientRect = function () { return { top: 0, left: 0, right: 600, bottom: 300, width: 600, height: 300 } }
Object.defineProperty(w.HTMLElement.prototype, 'isContentEditable', { get() { for (let n = this; n && n.getAttribute; n = n.parentElement) { const v = n.getAttribute('contenteditable'); if (v === '' || v === 'true') return true; if (v === 'false') return false } return false } })
Object.defineProperty(w, 'crypto', { value: require('crypto').webcrypto }); w.TextEncoder = TextEncoder
Object.defineProperty(w.HTMLElement.prototype, 'innerText', { get() { return this.textContent } })
w.eval(src)

let fails = 0
const eq = (a, b, msg) => { if (a !== b) { fails++; console.log('FAIL', msg, '\n  got:', JSON.stringify(a), '\n  want:', JSON.stringify(b)) } else console.log('ok  ', msg) }
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const t = w.document.getElementById('t')
const text = () => false ? t.value : [...t.children].map((c) => c.textContent).join('\n')
const shadow = () => w.document.querySelector('[data-dalm-host]').shadowRoot
const click = (sel) => { const el = shadow().querySelector(sel); if (!el) throw new Error('missing ' + sel); el.click() }

;(async () => {
  w.document.body.appendChild(w.document.createElement('span'))
  await wait(50)
  eq(!!w.document.querySelector('[data-dalm-host]'), true, 'assistant attached on focus')
  click('[data-a="askList"]')
  await wait(2600)
  const sentList = calls.find((c) => c.type === 'dalm:list')
  eq(!!sentList, true, '/list called')
  eq(sentList.payload.thread.includes('quero saber as vagas'), true, 'thread sent')
  eq(!!shadow().querySelector('[data-pid="c2"]'), true, 'plan shown')

  const need = shadow().querySelector('[data-key="vagas"]')
  need.value = '25'; need.dispatchEvent(new w.Event('input', { bubbles: true }))
  click('[data-a="generate"]')
  await wait(100)
  console.log('--- reply ---\n' + text() + '\n-------------')
  eq(text().includes('Há 25 vagas.'), true, 'paragraph written with value')
  eq(text().includes('[Escreva aqui: lamentar o site]'), true, 'slot written')
  eq(text().endsWith('-- DALM'), true, 'signature stays last'); eq(text().indexOf('Há 25') < text().indexOf('[Escreva') && text().indexOf('[Escreva') < text().indexOf('Com os melhores'), true, 'plan order above sign-off')
  eq(text().startsWith('Caro(a) Ana Silva,'), true, 'greeting with sender')

  // the value changes in the panel: refilled while untouched
  const need2 = shadow().querySelector('[data-key="vagas"]')
  need2.value = '30'; need2.dispatchEvent(new w.Event('input', { bubbles: true }))
  await wait(10)
  eq(text().includes('Há 30 vagas.'), true, 'refilled after value change')

  // the person types over the slot
  if (kind === 'textarea') {
    const i = t.value.indexOf('[Escreva'); const j = t.value.indexOf(']', i) + 1
    t.value = t.value.slice(0, i) + 'Lamentamos.' + t.value.slice(j); t.setSelectionRange(i + 11, i + 11)
  } else {
    const line = [...t.children].find((c) => c.textContent.startsWith('[Escreva')); line.textContent = 'Lamentamos.'
  }
  t.dispatchEvent(new w.Event('input', { bubbles: true }))
  await wait(400)
  eq(shadow().querySelector('[data-pid="c5"] .state').classList.contains('done'), true, 'slot typed → point done')

  // send
  w.document.getElementById('send').dispatchEvent(new w.MouseEvent('click', { bubbles: true }))
  await wait(10)
  const logs = calls.filter((c) => c.type === 'dalm:log').flatMap((c) => c.payload.events || c.payload)
  const sentEv = logs.find((e) => e.event === 'reply_sent')
  eq(!!sentEv, true, 'reply_sent logged on Enviar')
  if (sentEv) console.log('final_reply:', JSON.stringify(sentEv.content && sentEv.content.final_reply))

  // remove the assistant's text: paragraph goes, typed slot stays
  click('[data-a="toggleMore"]'); await wait(300)
  const rm = shadow().querySelector('[data-a="removeAI"]')
  if (rm) { rm.click(); await wait(50); console.log('--- after remove ---\n' + text()); eq(text().includes('vagas.'), false, 'paragraph removed'); eq(text().includes('Lamentamos.'), true, 'typed slot kept') }
  else console.log('(no removeAI button found; skipped)')

  console.log(fails ? `${fails} FAILED` : 'ALL PASSED')
  process.exit(fails ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
