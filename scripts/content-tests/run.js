// Runs content.js in jsdom: the textarea editor, the generic site, and the
// whole flow (attach, list, write, slot, send, remove) on a textarea, a
// contenteditable and a Gmail-shaped page, and the helpdesk (RT) reply page. `npm run test:content`.
// jsdom lacks innerText, crypto.subtle and layout, so the tests stub them;
// positions and marks still need a check in Chrome.
const { execFileSync } = require('child_process')
const path = require('path')
const runs = [['test-editor.js'], ['test-e2e.js', 'textarea'], ['test-e2e.js', 'rich'], ['test-gmail.js', 'rich'], ['test-rt.js', 'textarea'], ['test-rt.js', 'frame'], ['test-rt.js', 'remote']]
let failed = 0
for (const [file, arg] of runs) {
  const args = [path.join(__dirname, file), ...(arg ? [arg] : [])]
  try {
    const out = execFileSync(process.execPath, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
    console.log(`${file} ${arg || ''}: ${out.trim().split('\n').pop()}`)
  } catch (e) {
    failed++
    console.log(`${file} ${arg || ''}: FAILED\n${(e.stdout || '').split('\n').filter((l) => l.startsWith('FAIL') || l.includes('Error')).join('\n')}`)
  }
}
process.exit(failed ? 1 : 0)
