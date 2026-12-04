// The helpdesk (Request Tracker) site on docs/test-pages/dalm-test-rt-update.html:
//   textarea — the page opened as a file with the plain message box (RT's
//              rich text off), messages in the page (site picked by `detect`)
//   frame    — the same, with RT's default CKEditor iframe (its body, with
//              RT's placeholder text in it, is the field)
//   remote   — the iframe page on the helpdesk host without its History box,
//              so the messages come from /Helpers/TicketHistory (what RT's
//              ticket page loads its history from), fetched after the click
// Backend stubbed; checks what /list receives and what is written in the box.
const fs = require('fs')
const path = require('path')
const repo = path.join(__dirname, '../..')
const mode = process.argv[2] || 'textarea'
const { JSDOM } = require(path.join(repo, 'node_modules/jsdom'))
const src = fs.readFileSync(path.join(repo, 'public/content.js'), 'utf8')
const page = fs.readFileSync(path.join(repo, 'docs/test-pages/dalm-test-rt-update.html'), 'utf8')
  .replace(/<script>[\s\S]*?<\/script>/, '') // the page's own script is replayed below

// The History box, cut out of the test page: on the real site it comes from
// /Helpers/TicketHistory, an HTML fragment.
const historyStart = page.indexOf('<!-- Not on the real reply page')
const historyEnd = page.indexOf('<div id="footer">')
const history = page.slice(historyStart, historyEnd).replace(/<\/div>\s*$/, '')
// Like the real Display page: an empty text part before the HTML part.
const displayPage = history.replace('<div class="messagebody">', '<div class="messagebody"></div><div class="messagebody">')
const html = mode === 'remote' ? page.slice(0, historyStart) + page.slice(historyEnd) : page
const url = mode === 'remote'
  ? 'https://helpdesk.fct.unl.pt/Ticket/Update.html?id=4821&Action=Respond'
  : 'file:///C:/x/docs/test-pages/dalm-test-rt-update.html'

const dom = new JSDOM(html, { runScripts: 'outside-only', url, pretendToBeVisual: true })
const w = dom.window
const calls = []
const fetches = []
w.fetch = async (u, opts) => {
  fetches.push({ u, opts })
  return { ok: true, status: 200, text: async () => displayPage }
}
const list = {
  request_summary: 'pergunta sobre o estatuto.',
  points: [
    { id: 'c1', title: 'Prazo', desc: 'dizer o prazo.', needs: [], owner: 'ai', source_ids: [] },
    { id: 'c2', title: 'Recurso', desc: 'explicar a época de recurso.', needs: [], owner: 'user', source_ids: [] }
  ],
  outside: [], steps: [], sources: [], source_details: []
}
w.chrome = {
  runtime: {
    id: 'x', getURL: (p) => p,
    sendMessage: async (m) => {
      calls.push(m)
      if (m.type === 'dalm:list') return { ok: true, data: list }
      if (m.type === 'dalm:generate') return { ok: true, data: { paragraphs: m.payload.points.map((p) => ({ point: p.id, segments: [{ text: 'A declaração pode ser entregue até ao fim do mês.' }] })) } }
      return { ok: true, data: { phase: 2, generate_enabled: true, text_logging_consent: false } }
    }
  },
  storage: { sync: { get: async () => ({ guideSeen: true, prepareAlways: false }), set: async () => {} } }
}
w.ResizeObserver = class { observe() {} disconnect() {} }
// jsdom has no layout or isContentEditable; stub them in a window (the page's
// and the editor iframe's each have their own prototypes).
const stubLayout = (win) => {
  win.HTMLElement.prototype.getBoundingClientRect = function () { return { top: 0, left: 0, right: 600, bottom: 300, width: 600, height: 300 } }
  Object.defineProperty(win.HTMLElement.prototype, 'isContentEditable', { configurable: true, get() { for (let n = this; n && n.getAttribute; n = n.parentElement) { const v = n.getAttribute('contenteditable'); if (v === '' || v === 'true') return true; if (v === 'false') return false } return false } })
}
stubLayout(w)
Object.defineProperty(w, 'crypto', { value: require('crypto').webcrypto }); w.TextEncoder = TextEncoder

// What the page's script does: plain box with #textarea, else the editor iframe
// with RT's placeholder in its body.
let body = null
if (mode === 'textarea') w.document.body.classList.add('plain-box')
else {
  const iframe = w.document.querySelector('.cke_wysiwyg_frame')
  stubLayout(iframe.contentWindow)
  body = iframe.contentDocument.body
  body.setAttribute('contenteditable', 'true')
  body.className = 'cke_editable cke_editable_themed cke_contents_ltr placeholder'
  // CKEditor may wrap RT's placeholder in a paragraph (after a focus and blur).
  if (mode === 'frame') body.innerHTML = '<p>Type your message here</p>'
  else body.textContent = 'Type your message here'
}

w.eval(src + '\n;window.__siteName = SITE.name')

let fails = 0
const eq = (a, b, msg) => { if (a !== b) { fails++; console.log('FAIL', msg, '\n  got:', JSON.stringify(a), '\n  want:', JSON.stringify(b)) } else console.log('ok  ', msg) }
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const sha = async (s) => Buffer.from(await require('crypto').webcrypto.subtle.digest('SHA-256', new TextEncoder().encode(s))).toString('hex')
const hosts = () => [...w.document.querySelectorAll('[data-dalm-host]')].filter((h) => h.shadowRoot)
const shadow = () => hosts()[0].shadowRoot
const click = (sel) => { const el = shadow().querySelector(sel); if (!el) throw new Error('missing ' + sel); el.click() }
const focus = (el) => { el.focus(); el.dispatchEvent(new w.FocusEvent('focusin', { bubbles: true })) }

;(async () => {
  eq(w.__siteName, 'rt', 'RT site picked')
  // Other fields on the page (Cc, Subject) don't get the assistant.
  focus(w.document.querySelector('input[name="UpdateSubject"]'))
  await wait(30)
  if (mode === 'textarea') {
    eq(!!w.document.querySelector('[data-dalm-host]'), false, 'no assistant on the subject field')
    focus(w.document.getElementById('UpdateContent'))
    await wait(50)
    eq(!!w.document.querySelector('[data-dalm-host]'), true, 'assistant attached to the message box')
  } else {
    await wait(50)
    eq(hosts().length, 1, 'assistant attached to the editor iframe without a click')
    // The hidden textarea is not a second field.
    focus(w.document.getElementById('UpdateContent'))
    await wait(1100) // one scan of the frames
    eq(hosts().length, 1, 'one assistant only (not the hidden textarea)')
  }
  eq(fetches.length, 0, 'nothing fetched before the click')

  click('[data-a="askList"]')
  await wait(2600)
  const sent = calls.find((c) => c.type === 'dalm:list')
  eq(!!sent, true, '/list called')
  const thread = sent ? sent.payload.thread : ''
  if (mode === 'remote') {
    eq(fetches.length, 1, 'history fetched once')
    eq(fetches[0] && fetches[0].u, 'https://helpdesk.fct.unl.pt/Helpers/TicketHistory?id=4821', 'fetched the ticket history')
    eq(fetches[0] && fetches[0].opts.credentials, 'same-origin', 'with the session cookie')
  } else {
    eq(fetches.length, 0, 'local page: messages read from the page')
  }
  eq((thread.match(/^---$/gm) || []).length, 2, 'three messages, separated')
  eq(thread.includes('trabalhador-estudante para o ano letivo 2026/27'), true, 'first message body')
  eq(thread.includes('exames de recurso de janeiro'), true, 'last message body')
  eq(/Exmos\. Senhores,\n\nChamo-me/.test(thread), true, 'paragraphs kept as line breaks')
  eq(thread.includes('Data: 2026-11-24 09:12:40'), true, 'date read')
  eq(thread.includes('Rita Exemplo'), false, 'requester name redacted')
  eq(thread.includes('rita.exemplo@example.com'), false, 'email redacted')
  eq(/Queue|Update Type|Worked|Status changed|Type your message/.test(thread), false, 'no form labels, status changes or placeholder')
  eq(sent && sent.payload.ticket, await sha('4821'), 'ticket = hash of the RT ticket id')

  // Write the reply.
  click('[data-a="generate"]')
  await wait(150)
  const text = mode === 'textarea'
    ? w.document.getElementById('UpdateContent').value
    : [...body.children].map((c) => c.textContent).join('\n')
  console.log('--- reply ---\n' + text + '\n-------------')
  eq(text.startsWith('Caro(a) Rita Exemplo,'), true, 'greeting with the requester\'s name')
  eq(text.includes('A declaração pode ser entregue até ao fim do mês.'), true, 'assistant paragraph written')
  eq(text.includes('[Escreva aqui: explicar a época de recurso]'), true, 'slot written')
  if (body) {
    eq(body.textContent.includes('Type your message here'), false, 'placeholder text cleared')
    eq(body.classList.contains('placeholder'), false, 'placeholder class removed')
    eq([...body.children].every((c) => c.tagName === 'P'), true, 'lines are <p> like CKEditor\'s')
    eq([...body.children].some((c) => !c.textContent.trim()), false, 'no blank paragraphs (CKEditor spaces <p> itself)')
    eq(body.ownerDocument !== w.document, true, 'written inside the iframe')
  }

  console.log(fails ? `${fails} failed` : 'all passed')
  process.exit(fails ? 1 : 0)
})().catch((e) => { console.log('Error', e); process.exit(1) })
