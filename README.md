# track-audit

**Check your tracking plan against your code, for PMs and analytics engineers who are tired of dashboards built on events that never fire.**

[![CI](https://github.com/yashkkapilesh/track-audit/actions/workflows/ci.yml/badge.svg)](https://github.com/yashkkapilesh/track-audit/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-0B6E4F.svg)](LICENSE)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-D4A017.svg)](CONTRIBUTING.md)

![track-audit share card: tracking health C, 3 planned events never fire, 4 fire off the plan](examples/output/card.svg)

track-audit runs a continuity test between the plan and the code. Planned events sit on the left and call sites on the right. A trace that reaches a call site is continuous. A trace that ends at nothing is open: the event is in the plan but never fires. A near-miss name such as `checkout_startd` shows as a short. Every result is graded, and you can export it as an HTML report, a share card, a badge, SARIF or GitHub annotations.

![HTML report for the bundled example app](docs/report.png)

<!-- Demo GIF: record docs/demo.gif with `vhs docs/demo.tape` (see CONTRIBUTING.md) -->

## What's New

**v0.1.0** (first release)

- Scans JS, TS, JSX and TSX, plus Python. It finds Segment, RudderStack, PostHog, Amplitude, Mixpanel, Heap and gtag calls, and it also learns your own `track()` wrappers.
- Reads tracking plans in YAML, JSON (including Segment Protocols style) and CSV.
- Ships 13 rules covering missing, unplanned and renamed events, property faults and naming.
- Gives a tracking health grade from A+ to F.
- Writes an HTML report, an SVG card, Markdown, JSON, SARIF and a shields.io badge.
- Includes a GitHub Action and an Agent Skill.

## Quickstart

```bash
# No install, no keys: audit the bundled example app
npx track-audit --demo

# Your repo: it auto-discovers tracking-plan.yaml / .json / .csv
npx track-audit src --plan analytics/tracking-plan.yaml --out-dir track-audit-report

# No plan yet? Draft one from the code
npx track-audit init src > tracking-plan.yaml
```

From source (Node 20 or later, zero runtime dependencies):

```bash
git clone https://github.com/yashkkapilesh/track-audit && cd track-audit
npm test
node bin/track-audit.js --demo
```

## Sample output

This is real output from `node bin/track-audit.js --demo`, trimmed:

```text
track-audit  tracking-plan.yaml vs acme-shop (12 files, 16 call sites)

Tracking health C  73/100
3 planned events never fire, 4 fire off the plan
9 of 14 planned events fire, 2 calls use a near-miss name, 5 property faults at
call sites and 1 name built at runtime.

  Coverage      64%   9 of 14 planned events fire
  Conformance   63%   10 of 16 call sites use a planned name
  Properties    89%   42 of 47 property checks pass
  Naming        90%   18 of 20 event names follow the convention

Continuity
                      plan              code
            signup_started ──────────── signup_started
          signup_completed ──────────── signup_completed
    onboarding_step_viewed ──────────── onboarding_step_viewed
          team_invite_sent ─────■────── team_invite_sent       1 property fault
          search_performed ──────────── search_performed
          checkout_started ┄┄┄┄~~~~┄┄┄┄ checkout_startd        typo
           order_completed ┄┄┄┄~~~~┄┄┄┄ Order Completed        case style
             plan_upgraded ─────■────── plan_upgraded          1 property fault
      subscription_renewed ──────────── subscription_renewed
            payment_failed ─────■────── payment_failed         1 property fault
               trial_ended ─────×                              never fires
           account_deleted ──────────── account_deleted
           report_exported ─────×                              never fires
          dashboard_viewed ─────×                              never fires
    feature_flag_evaluated                                     planned
          legacy_page_view ─ ─ ─ ─ ─ ─  legacy_page_view       deprecated
                                 ×───── trial_expired          not in plan
                                 ×───── ShareLinkCopied        not in plan
```

The demo app in [`examples/acme-shop`](examples/acme-shop) has drift added on purpose: a typo, a case-style mismatch, a forgotten event, a deprecated event that still fires, and server events that nobody added to the plan. You can see all of the generated files in [`examples/output`](examples/output).

## Why not Avo, Segment Protocols or Amplitude Data?

Those tools are good. They validate events **at runtime or through generated SDKs**, after the data has already shipped, and they work best when every call goes through their codegen. track-audit reads the code you already have. It catches a planned event that never fires before you merge, which a runtime validator cannot do because it never sees the event. It needs no account and nothing leaves your machine, and it works with whichever SDK or wrapper you use. You can use it next to those tools: point it at a Protocols-style JSON plan.

## How scoring works

The score is a weighted average of four components. A component with nothing to measure is left out and the remaining weights are rescaled.

| Component | Weight | Measures |
|---|---|---|
| Coverage | 40 | planned, non-deprecated events that fire at least once |
| Conformance | 25 | call sites that use an exact planned name |
| Properties | 20 | property checks that pass (required, unplanned, type, enum) |
| Naming | 15 | event names that follow the plan convention |

Grades: A+ 97 and up, A 93, A- 90, B+ 87, B 83, B- 80, C+ 77, C 73, C- 70, D 60, F below 60. The HTML report shows the arithmetic.

| Rule | Name | Default |
|---|---|---|
| TA001 | missing-event | error |
| TA002 | unplanned-event | error |
| TA003 | renamed-event (typo, reorder, case style) | error |
| TA004 | event-naming | warning |
| TA005 | event-tense | warning |
| TA006 | missing-required-property | error |
| TA007 | unplanned-property | warning |
| TA008 | property-type | error |
| TA009 | property-naming | warning |
| TA010 | dynamic-event-name | warning |
| TA011 | deprecated-event | warning |
| TA012 | duplicate-plan-event | error |
| TA013 | undocumented-event | off |

[docs/rules.md](docs/rules.md) has full details and examples for every rule.

## The tracking plan

```yaml
convention: object_action        # or snake_case, "Object Action", camelCase, ...
property_convention: snake_case
global_properties: [app_version] # sent by middleware, counted as present everywhere
events:
  - name: signup_completed
    description: An account was created.
    properties:
      method: { type: string, required: true, enum: [email, google, github] }
      referrer: string
  - name: legacy_page_view
    status: deprecated            # or planned (not built yet, not counted as missing)
calls: [trackEvent]               # extra wrapper functions
ignore: ["**/storybook/**"]
rules: { TA007: off, TA004: error }
```

The plan can also be JSON with the same keys, a Segment Protocols-style JSON schema, or a CSV with `event,property,type,required` columns.

## Configuration

```bash
track-audit [src...] [--plan FILE] [--convention NAME] [--calls a,b] [--ignore GLOB]
            [--include-tests] [--rule TA007=off] [--format text|json|md|html|svg|sarif|badge|github]
            [--out-dir DIR] [--max-errors N] [--max-warnings N] [--fail-under B-]
```

By default the build fails on any error (`--max-errors 0`). Run `track-audit --help` for every option.

## GitHub Action

```yaml
- uses: yashkkapilesh/track-audit@v0.1.0
  with:
    src: src
    plan: analytics/tracking-plan.yaml
    fail-under: B-
```

The action annotates the pull request, uploads SARIF to code scanning and writes a job summary. A full workflow is in [examples/github-workflow.yml](examples/github-workflow.yml).

## Install for your agent

- **Claude Code:** `cp -r skill/track-audit ~/.claude/skills/`
- **Codex, Cursor, Gemini CLI:** point the agent at `skill/track-audit/SKILL.md`.

## Privacy

track-audit runs locally and makes no network calls by default. With `--llm` it sends **only the grade, the score and the finding messages** (event names and rule text) to the provider you configured through `ANTHROPIC_API_KEY`, `OPENAI_API_KEY` or `OLLAMA_HOST`. It never sends source code, file paths or property values. Keys are read only from the environment. The reports have no external resources: fonts are embedded, and the HTML sets a strict Content Security Policy and escapes all text.

## Roadmap

- Kotlin, Swift and Dart scanners
- Import plans directly from Avo, Amplitude Data and Mixpanel Lexicon exports
- A baseline file, so only new drift fails the build
- Property checks through variables and spreads across files

## Contributing

Rules live in `src/rules/` (one file each) and SDK patterns live in `src/scan/sdks.js`. [CONTRIBUTING.md](CONTRIBUTING.md) shows how to add one, run the tests and re-record the demo with `vhs docs/demo.tape`.

## Part of the PM tools family

- [momtest-lint](https://github.com/yashkkapilesh/momtest-lint)
- [contradiction-miner](https://github.com/yashkkapilesh/contradiction-miner)
- [pulse](https://github.com/yashkkapilesh/pulse)
- [churn-autopsy](https://github.com/yashkkapilesh/churn-autopsy)
- [interview-copilot](https://github.com/yashkkapilesh/interview-copilot)
- [prdroast](https://github.com/yashkkapilesh/prdroast)
- [reqlint](https://github.com/yashkkapilesh/reqlint)
- [spec-bridge](https://github.com/yashkkapilesh/spec-bridge)
- [receipts](https://github.com/yashkkapilesh/receipts)
- [edge-oracle](https://github.com/yashkkapilesh/edge-oracle)
- [spec-drift](https://github.com/yashkkapilesh/spec-drift)
- [trace-graph](https://github.com/yashkkapilesh/trace-graph)
- [rice-calibrate](https://github.com/yashkkapilesh/rice-calibrate)
- [hippo-detector](https://github.com/yashkkapilesh/hippo-detector)
- [premortem](https://github.com/yashkkapilesh/premortem)
- [roadmap-timemachine](https://github.com/yashkkapilesh/roadmap-timemachine)
- [statusd](https://github.com/yashkkapilesh/statusd)
- [decision-ledger](https://github.com/yashkkapilesh/decision-ledger)
- [meeting-receipt](https://github.com/yashkkapilesh/meeting-receipt)
- [alignment-radar](https://github.com/yashkkapilesh/alignment-radar)
- [exec-lens](https://github.com/yashkkapilesh/exec-lens)
- [ab-sanity](https://github.com/yashkkapilesh/ab-sanity)
- [track-audit](https://github.com/yashkkapilesh/track-audit) (**this repo**)
- [metric-tree](https://github.com/yashkkapilesh/metric-tree)
- [launch-gate](https://github.com/yashkkapilesh/launch-gate)
- [post-launch-review](https://github.com/yashkkapilesh/post-launch-review)
- [screen2process](https://github.com/yashkkapilesh/screen2process)
- [uat-runner](https://github.com/yashkkapilesh/uat-runner)
- [rules-archaeologist](https://github.com/yashkkapilesh/rules-archaeologist)
- [change-impact](https://github.com/yashkkapilesh/change-impact)
- [pm-wrapped](https://github.com/yashkkapilesh/pm-wrapped)
- [pm-bench](https://github.com/yashkkapilesh/pm-bench)
- [product-sense-daily](https://github.com/yashkkapilesh/product-sense-daily)
- [pm-interview-gym](https://github.com/yashkkapilesh/pm-interview-gym)
- [product-md](https://github.com/yashkkapilesh/product-md)

If track-audit saved you from a broken dashboard, a star helps other people find it.

## License

[MIT](LICENSE). The embedded Schibsted Grotesk and JetBrains Mono fonts are under the SIL Open Font License; see `src/assets/fonts/`.
