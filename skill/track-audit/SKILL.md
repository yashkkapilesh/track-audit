---
name: track-audit
description: Audit product analytics instrumentation against a tracking plan with track-audit. Use when the user asks whether their tracking matches the plan, wants to find events that never fire or fire under the wrong name, check event properties, review an analytics PR, clean up event naming, or create a tracking plan from existing code. Triggers include "audit our tracking", "tracking plan drift", "are these events implemented", "check analytics calls", "Segment / PostHog / Amplitude / Mixpanel events", "event taxonomy", "naming convention for events", "generate a tracking plan".
---

# track-audit: tracking plan vs code

track-audit is deterministic: the same plan and code always give the same findings and the
same grade. Run it first, then add judgement on top. Never invent findings the tool did not
report, and label your own observations separately.

## 1. Run the audit (deterministic)

With Node.js 20+:

```bash
npx track-audit <src-dir> --plan <tracking-plan.yaml> --format json > /tmp/track-audit.json   # machine-readable
npx track-audit <src-dir> --plan <tracking-plan.yaml>                                          # human-readable
npx track-audit <src-dir> --plan <tracking-plan.yaml> --out-dir track-audit-report             # HTML report + share card
```

- No plan yet? Start one from the code: `npx track-audit init <src-dir> > tracking-plan.yaml`, then help the
  user fill in descriptions and required properties.
- Plans can be YAML, JSON (including Segment Protocols exports) or CSV (event, property, type, required).
- If the team wraps their SDK in a helper with an unusual name, pass it: `--calls trackEvent,tracker.send`.
  Wrappers that forward their own parameter as the event name are learned automatically.
- Exit code 1 means the gate failed (errors found). That is expected, not a tool failure.
- Do not pass `--llm` unless the user explicitly asks; it sends finding messages to a third-party API.

## 2. Report

1. **Headline**: "Tracking health <grade> (<score>/100): <headline.title>" from the JSON.
2. **Broken traces first**: planned events that never fire (TA001), near-miss names (TA003, give the exact
   rename), unplanned events (TA002). Each with `file:line`.
3. **Property faults**: missing required properties, wrong types, values outside the enum (TA006 to TA008).
4. **Naming**: convention and tense problems (TA004, TA005, TA009), with the suggested name.
5. **Reviewer notes** (clearly labelled "not from track-audit"): which dashboards or funnels are likely
   affected, whether an unplanned event should be added to the plan or removed, and a suggested owner.

## 3. Fallback when the CLI is not available

Search the code for `track(`, `capture(`, `analytics.track`, `posthog.capture`, `amplitude.track`,
`mixpanel.track`, `gtag('event'` and the team's wrapper functions; list every event name with its file and
line; compare with the plan by exact name, then by spelling (case style, word order, one or two typos).
Say clearly that the result is approximate and was not produced by the tool.

Rules: https://github.com/yashkkapilesh/track-audit/blob/main/docs/rules.md
