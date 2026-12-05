# Changelog

## Unreleased

- Improve report navigation, keyboard focus, mobile controls, and print behavior while retaining the tool-specific visual system.

All notable changes to this project are documented here. The format is based on
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.1.0] - 2026-12-05

### Added

- Scanner for JavaScript, TypeScript (JSX/TSX, Vue and Svelte script) and Python with small
  tokenizers: Segment, RudderStack, PostHog, Amplitude, Mixpanel, Heap, gtag, generic `track()` /
  `capture()`, server-side object and keyword forms, string constants, enums and class constants,
  and automatic detection of tracking wrappers (including properties they inject).
- Tracking plans in YAML (safe subset parser, no dependencies), JSON (including Segment Protocols
  exports and JSON-schema properties) and CSV.
- 13 deterministic rules: missing, unplanned, renamed (typo, case style, word order), dynamic and
  deprecated events; missing required properties, unplanned properties, wrong types and enum values;
  event and property naming conventions, past-tense actions, duplicate plan entries.
- Tracking health score (coverage, conformance, properties, naming) and letter grade.
- Outputs: terminal, JSON, Markdown, self-contained HTML report (light and dark), 1200x630 SVG share
  card, shields.io badge, SARIF 2.1.0 and GitHub annotations.
- `track-audit init` writes a starter tracking plan from the code.
- Composite GitHub Action with SARIF upload, job summary and grade gate.
- Agent Skill (`skill/track-audit/SKILL.md`).
- Optional reviewer notes from Anthropic, OpenAI-compatible or Ollama models (`--llm`, off by default).

[Unreleased]: https://github.com/yashkkapilesh/track-audit/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/yashkkapilesh/track-audit/releases/tag/v0.1.0
