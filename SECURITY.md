# Security Policy

## Supported versions

| Version | Supported |
| ------- | --------- |
| 0.1.x   | Yes       |
| < 0.1   | No        |

## Reporting a vulnerability

Please report vulnerabilities privately through GitHub: open the repository's
**Security** tab and choose **Report a vulnerability** (private vulnerability reporting).
Do not open a public issue for security problems.

We aim to acknowledge reports within **3 business days** and to ship a fix or mitigation for
confirmed high-severity issues within **30 days**. We credit reporters unless you ask us not to.

## Scope

In scope: the CLI and library (`bin/`, `src/`), the GitHub Action (`action.yml`), and generated
reports (HTML, SVG, SARIF, Markdown, JSON, annotations). Out of scope: third-party LLM providers,
GitHub itself, and the analytics SDKs track-audit reads.

## Threat model (local-first)

track-audit reads source code and tracking plans, and treats both as **untrusted**:

- Source files are tokenized, never executed. No `eval`, `new Function`, child processes or shell
  commands (enforced by `npm run lint`). No dynamic `import()` of user files.
- The YAML parser is a small safe subset: anchors, aliases, tags and `__proto__` keys are rejected.
- Input is capped: 2 MB per source file, 20,000 files, 5 MB per plan. Binary files are skipped.
- All user-derived text in HTML and SVG output is escaped. HTML reports carry a strict
  Content-Security-Policy (`default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:`)
  and contain no scripts. Fonts are embedded as data URIs; nothing loads from the network.
- Markdown output escapes HTML and table syntax; GitHub annotations escape workflow-command characters.
- The Action passes inputs through environment variables, never by interpolating them into scripts,
  and needs only `contents: read` plus `security-events: write` for SARIF upload.

**Network:** none, unless you pass `--llm`. Then the grade, the counts and the finding messages (event
and property names) are sent to the provider you configured. No source code and no file paths are
sent. HTTPS is required for remote providers (plain HTTP only for localhost), requests time out after
30 seconds, and API keys are read from the environment and never logged or written to disk.
