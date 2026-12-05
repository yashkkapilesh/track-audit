# Contributing to track-audit

Thanks for helping. track-audit is small on purpose: plain modern JavaScript (ESM, JSDoc types),
Node.js 20+, zero runtime dependencies, deterministic results.

## Development setup

```bash
git clone https://github.com/yashkkapilesh/track-audit && cd track-audit
npm test            # node --test, no install needed
npm run lint        # syntax check, banned APIs, rule docs complete
npm run demo        # keyless demo on examples/acme-shop
npm run examples    # regenerate examples/output after changing output
```

There is nothing to `npm install`. Tests never touch the network; the LLM tests use recorded
responses.

## Project layout

| Path | What lives there |
|---|---|
| `src/scan/tokenize.js` | JS/TS and Python tokenizers (strings, comments, templates, regexes) |
| `src/scan/extract.js` | call arguments, object keys, string constants, enclosing functions |
| `src/scan/sdks.js` | SDK call patterns |
| `src/scan/scan.js` | file walking, wrapper learning, event name resolution |
| `src/plan.js`, `src/yaml.js`, `src/csv.js` | tracking plan loading |
| `src/model.js` | exact matches, near-miss links, property checks |
| `src/rules/` | one file per rule |
| `src/score.js` | the grade |
| `src/render/` | terminal, HTML, SVG card (`board.js` draws the continuity board), Markdown, SARIF, badge, JSON |

## Add a rule

1. Create `src/rules/<name>.js` exporting `{ meta, check }`. `meta` needs `id` (next `TA0nn`), `name`,
   `severity` (`error`, `warning` or `off`), `category` (`continuity`, `properties`, `naming`, `plan`),
   `description` and `docs: { rationale, fix }`. `check({ model, settings, planFile, report })` reads the
   model and calls `report({ message, hint, event, file, line, col, where })`.
2. Register it in `src/rules/index.js`.
3. Add tests in `test/audit.test.js` with code that must and must not be flagged.
4. Run `npm run docs` to regenerate `docs/rules.md`, then `npm run lint && npm test`.

## Add an SDK call pattern

Append an entry to `SDKS` in `src/scan/sdks.js`: the method names, an optional receiver pattern
(`/mixpanel/i`), and the argument `form` if it is not the usual `(name, props)`. Add a case to
`test/scan.test.js`. Users can also add patterns without a release: `--calls tracker.send` or
`calls:` in the plan.

## Add a plan format

Convert it to the normalised shape in `src/plan.js` (`normalizePlan` takes a plain object) and add a
test in `test/plan.test.js`.

## Design

Every visual surface follows the PM tools family design system: Schibsted Grotesk and JetBrains Mono,
PCB green `#0B6E4F` field with gold `#D4A017` traces, the continuity board as the picture, sentence
case, no emoji. Check the HTML at 1280 and 400 px wide, light and dark, and the card at 1200x630 and
600 px wide before sending a visual change.

## Demo GIF

`docs/demo.tape` records the terminal demo with [vhs](https://github.com/charmbracelet/vhs):
`vhs docs/demo.tape`.

## Pull requests

Keep them focused, include tests, update `CHANGELOG.md` under "Unreleased". By contributing you agree
that your work is released under the MIT License and to follow the [Code of Conduct](CODE_OF_CONDUCT.md).
