// Loads public/content.js into jsdom and drives the textarea editor.
const fs = require('fs')
const path = require('path')
const repo = path.join(__dirname, '../..')
const { JSDOM } = require(path.join(repo, 'node_modules/jsdom'))
const src = fs.readFileSync(path.join(repo, 'public/content.js'), 'utf8')

const dom = new JSDOM(`<!DOCTYPE html><body><main><h1>Pedido 123</h1><div class="msg">Olá, gostaria de saber o prazo de inscrição. Ana Silva, 912345678</div>
  <nav>Menu Tickets</nav><form><textarea id="t"></textarea><button type="submit">Enviar resposta</button><button type="button">Cancelar</button></form></main></body>`,
  { runScripts: 'outside-only', url: 'https://tickets.example.pt/ticket?id=42' })
const w = dom.window
w.chrome = { runtime: { id: 'x', sendMessage: async () => ({ ok: true, data: {} }), getURL: (p) => p }, storage: { sync: { get: async (d) => d, set: async () => {} } } }
w.ResizeObserver = class { observe() {} disconnect() {} }
w.requestAnimationFrame = (f) => setTimeout(f, 0)
w.eval(src + ';window.__t = { SITE, readThread, plainEditor }')

let fails = 0
const eq = (a, b, msg) => { if (a !== b) { fails++; console.log('FAIL', msg, '\n  got:', JSON.stringify(a), '\n  want:', JSON.stringify(b)) } else console.log('ok  ', msg) }

const ta = w.document.getElementById('t')
const ed = w.__t.plainEditor(ta)
// Like the person typing: set the value, put the caret, fire input.
const type = (value, caret) => { ta.value = value; ta.setSelectionRange(caret, caret); ta.dispatchEvent(new w.Event('input', { bubbles: true })) }

// addFrame on an empty reply
const frame = ed.prepend(['Caro(a) Ana,', '', 'Obrigado pelo seu contacto.', ''])
const sign = ed.line('Com os melhores cumprimentos,', null)
const org = ed.line('Divisão Académica', null)
eq(ta.value, 'Caro(a) Ana,\n\nObrigado pelo seu contacto.\n\nCom os melhores cumprimentos,\nDivisão Académica', 'frame')
// insertBlock x2 before the sign-off
const p1 = ed.line('O prazo é [data].', sign); const g1 = ed.line('', sign)
const s2 = ed.line('[Escreva aqui: documentos]', sign); const g2 = ed.line('', sign)
eq(ta.value, 'Caro(a) Ana,\n\nObrigado pelo seu contacto.\n\nO prazo é [data].\n\n[Escreva aqui: documentos]\n\nCom os melhores cumprimentos,\nDivisão Académica', 'paragraph and slot in order')
eq(p1.textContent, 'O prazo é [data].', 'p1 text')
eq(s2.textContent, '[Escreva aqui: documentos]', 's2 text')
eq(g1.textContent + g2.textContent, '', 'gaps empty')
eq(sign.textContent, 'Com os melhores cumprimentos,', 'sign-off tracked')

// refill a value while untouched
p1.textContent = 'O prazo é 30 de junho.'
eq(p1.textContent, 'O prazo é 30 de junho.', 'refill untouched paragraph')
eq(s2.textContent, '[Escreva aqui: documentos]', 'slot unchanged after refill')

// the person selects the slot text and types over it
const v = ta.value; const i = v.indexOf('[Escreva')
type(v.slice(0, i) + 'T' + v.slice(i + s2.textContent.length), i + 1)
eq(s2.textContent, 'T', 'slot retyped stays alive')
type(ta.value.slice(0, i + 1) + 'raga o CC.' + ta.value.slice(i + 1), i + 11)
eq(s2.textContent, 'Traga o CC.', 'typing at end of slot extends it')
eq(s2.isConnected, true, 'slot connected')

// the person edits the paragraph: adds a word inside
const j = ta.value.indexOf('30 de')
type(ta.value.slice(0, j) + 'dia ' + ta.value.slice(j), j + 4)
eq(p1.textContent, 'O prazo é dia 30 de junho.', 'edit inside paragraph')
// typing "a" after an "a" (repeated text, caret decides)
const k = ta.value.indexOf('Traga') + 4 // after "Trag"
type(ta.value.slice(0, k) + 'a' + ta.value.slice(k), k + 1)
eq(s2.textContent, 'Tragaa o CC.', 'repeated char insert inside slot')

// placeholder fill in an edited paragraph
const p3 = ed.line('Contacte [email] até [data].', sign); ed.line('', sign)
eq(ed.fillMark(p3, '[email]', 'da@uni.pt'), true, 'fillMark found')
eq(p3.textContent, 'Contacte da@uni.pt até [data].', 'fillMark text')

// the person deletes the whole paragraph line (select line + newline, delete)
const a = ta.value.indexOf('O prazo'); const b = a + p1.textContent.length + 1
type(ta.value.slice(0, a) + ta.value.slice(b), a)
eq(p1.isConnected, false, 'deleted paragraph disconnects')
eq(s2.textContent, 'Tragaa o CC.', 'slot survives deletion above')
eq(sign.textContent, 'Com os melhores cumprimentos,', 'sign-off survives')

// removeLine (removeAssistantText / removePoint)
p3.remove()
eq(ta.value.includes('Contacte'), false, 'removeLine removes text')
eq(org.textContent, 'Divisão Académica', 'last line still tracked')

// typing at the very top (Enter at start) pushes the greeting down
type('\n' + ta.value, 1)
eq(frame[0].textContent, 'Caro(a) Ana,', 'greeting shifted by new line above')

// a change made by the page without an input event is caught by sync
ta.value = 'X' + ta.value
eq(frame[0].textContent, 'Caro(a) Ana,', 'sync without input event')

// Ctrl+A, delete
type('', 0)
eq(s2.isConnected || sign.isConnected || frame[0].isConnected, false, 'clearing the field disconnects all')

// --- site adapter on a page without Gmail ---
const SITE = w.__t.SITE
eq(SITE.name, 'generic', 'generic site picked')
const ctx = SITE.context(ta)
eq(!!ctx, true, 'context found')
;(async () => {
const thread = await w.__t.readThread(ta)
console.log('thread text:', JSON.stringify(thread.text))
eq(thread.text.includes('prazo de inscrição'), true, 'thread text read')
eq(thread.text.includes('Menu Tickets') || thread.text.includes('Enviar'), false, 'nav and buttons skipped')
const [send, cancel] = w.document.querySelectorAll('button')
eq(SITE.sendButton(send, ta, ctx), send, 'send button found')
eq(SITE.sendButton(cancel, ta, ctx), null, 'cancel is not send')
console.log(fails ? `${fails} FAILED` : 'ALL PASSED')
process.exit(fails ? 1 : 0)
})()
