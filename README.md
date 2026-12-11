# Dynamic P&ID — static demo

A single synthetic P&ID (PDF) converted offline by a closed engine; this folder is only the static page that replays the
conversion and lets you explore the reviewed graph. No upload, no server, no external requests (it loads only its own files), no storage.

- `index.html` — the demo. `como-se-hizo.html` — method, real counts and limits (Spanish).
- `assets/drawing.svg` — SVG rendering of the PDF. `data/sample.js` — synthetic graph and recorded steps.
- Safety: navigation aid on an example drawing only; always verify against the as-built; never for isolations or lock-outs.

The engine, the sheet generator and the review tools are not part of this folder. See `NOTICE`.
