# Build instructions (for add-on review)

This archive is the full source of the extension. The add-on is the `build/`
folder produced by the steps below.

## What is generated and what is not

- `public/` is copied **unchanged** into `build/`. This includes the parts that
  run on web pages and in the background: `content.js`, `ServiceWorker.js`,
  `manifest.json`, fonts and icons. They are hand-written, not transpiled or
  minified.
- `src/` is the toolbar popup (React). Create React App (webpack) compiles it
  into `build/static/js/` and `build/static/css/`, and writes `build/index.html`
  and `build/asset-manifest.json`.
- `build/config.js` is written by `scripts/write-config.js` (run automatically
  after the build) from `config.local.json`. That file holds the backend
  address, the access key for that one computer and a study participant ID.
  It is secret, so it is **not** included here (`config.example.json` shows its
  format). Without it, the build keeps `public/config.js` (a local backend, no
  key). `config.js` is the only file of the submitted add-on that this
  archive cannot reproduce exactly.

## Requirements

- Operating system: Windows 10/11, macOS or Linux (built on Windows 11).
- Node.js 22 (built with v22.15.0) and npm 10 (built with 10.9.2). Install
  from https://nodejs.org/ (npm comes with Node.js).
- Internet access for `npm ci`.

## Steps

```bash
npm ci            # install the exact dependency versions from package-lock.json
npm run build     # compiles src/ and copies public/ into build/, then writes build/config.js
```

The result is in `build/`. The submitted add-on is that folder zipped, without
the `*.map` source-map files.

Optional: copy `config.example.json` to `config.local.json` and fill it in
before `npm run build` to produce the same `config.js` layout as the submitted
add-on (with a different key).
