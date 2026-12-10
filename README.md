# BriefReady

> <one-line pitch>

[![CI](../../actions/workflows/ci.yml/badge.svg)](../../actions/workflows/ci.yml)

```mermaid
flowchart LR
  UI[Next.js 16 UI] -->|REST| API[FastAPI]
  API --> G[LangGraph agent]
  G --> R{llm.py router}
  R -->|1| Groq[Groq gpt-oss-120b]
  R -->|2 on 429/timeout| Gem[Gemini Flash-Lite]
  R -->|3 offline / Privacy Mode| V[vLLM local GPU]
```

## Quickstart
```bash
cp .env.example .env              # fill keys
cd backend && uv sync && cd ..
cd frontend && npm ci && cd ..
bash scripts/dev.sh               # API :8787, UI :3000
bash scripts/smoke_demo.sh
bash scripts/ci-local.sh          # the same checks CI runs
```

## Env vars
`GROQ_API_KEY`, `GEMINI_API_KEY`, `GEMINI_PREMIUM_MODEL`, `VLLM_BASE_URL`, `VLLM_MODEL`, `PRIVACY_MODE`,
`CORS_ORIGINS`, `LLM_MOCK` (tests/CI), `LLM_CACHE_TTL`, `RATE_LIMIT`
`MAX_INPUT_CHARS`
`NEXT_PUBLIC_API_URL`

## Rubric alignment
Fill from [docs/traceability.md](docs/traceability.md): one row per judging criterion.

| Criterion | Requirement IDs | Where to see it |
|---|---|---|
| <criterion 1, e.g. Problem alignment> | R1, R2 | <screen / demo mm:ss> |
| <criterion 2, e.g. Technical execution> | R3, NF4 | <screen / demo mm:ss> |
| <criterion 3, e.g. Accessibility> | NF2 | <screen / demo mm:ss> |

## Quality evidence
Every figure below is reproduced by `bash scripts/ci-local.sh` unless marked otherwise.

| Check | Tool | Status |
|---|---|---|
| CI (agent guards, lint, types, tests, audits, e2e, secrets) | [`.github/workflows/ci.yml`](.github/workflows/ci.yml) | see badge |
| Backend tests + coverage (gate: `COV_MIN`=60%) | pytest + pytest-cov | not measured yet |
| Frontend unit tests | vitest + Testing Library | not measured yet |
| Demo path + accessibility | Playwright + axe (WCAG 2.2 AA tags, no serious/critical) | not measured yet |
| Static security | bandit (medium+), eslint `jsx-a11y/strict`, gitleaks (CI) | not measured yet |
| Dependencies | pip-audit, `npm audit --audit-level=high` | not measured yet |
| Lighthouse (prod build) | `bash scripts/lighthouse.sh <url>` | not measured yet |

**Security measures:** security headers + CSP on UI and API, CORS allow-list from `CORS_ORIGINS`, per-IP rate
limit on LLM routes, Pydantic validation with size limits, every error in the `{success, data, error}` envelope,
secrets server-side only. Details: [SECURITY.md](SECURITY.md).

**Human approval:** the agent pauses for approval before any irreversible action.

**Accessibility:** target WCAG 2.2 AA: labelled landmarks and controls, keyboard path, visible focus,
`aria-live` for streamed output and status changes; axe runs on every CI build.

**Traceability:** every requirement maps to a feature, test and demo moment in [docs/traceability.md](docs/traceability.md).

## Works offline
Toggle **Privacy Mode**: every model call goes to a local vLLM server on the presenter's GPU.

## AI disclosure
Bootstrapped from the author's personal pre-event starter (CI, LLM routing, security middleware, test scaffolding). All product features were built during the event.
Tools, models and APIs used: [AI_DISCLOSURE.md](AI_DISCLOSURE.md).

## License
MIT, see [LICENSE](LICENSE).
