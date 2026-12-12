# BriefReady

> Turn raw, vague client requests into quote-verified project briefs, deliverables checklists, and prioritized client questions without presenting assumptions as facts.

**Live App:** <https://briefready-ruby.vercel.app> · **Live API:** <https://briefready-api-kcqr.onrender.com/health>

[![CI](https://github.com/Suyash728/briefready/actions/workflows/ci.yml/badge.svg)](https://github.com/Suyash728/briefready/actions/workflows/ci.yml)

```mermaid
flowchart LR
  UI[Next.js 16 UI] -->|REST + SSE| API[FastAPI]
  API --> G[LangGraph 5-Node Pipeline]
  G --> D[Deterministic Smell & Quote Verifier]
  G --> R{llm.py router}
  R -->|Tier 1| Groq[Groq openai/gpt-oss-120b]
  R -->|Tier 2 on 429/timeout| Gem[Gemini Flash-Lite]
  R -->|Tier 3 offline / PRIVACY_MODE| V[vLLM local GPU]
```

## Quickstart
```bash
cp .env.example .env              # fill GROQ_API_KEY and GEMINI_API_KEY
cd backend && uv sync && cd ..
cd frontend && npm ci && cd ..
bash scripts/dev.sh               # API :8787, UI :3000
bash scripts/smoke_demo.sh
bash scripts/ci-local.sh          # the same checks CI runs
```

## Env vars
`GROQ_API_KEY`, `GEMINI_API_KEY`, `GROQ_MODEL`, `GEMINI_MODEL`, `GEMINI_PREMIUM_MODEL`, `VLLM_BASE_URL`, `VLLM_MODEL`, `PRIVACY_MODE`, `CORS_ORIGINS`, `LLM_MOCK` (tests/CI), `LLM_CACHE_TTL`, `RATE_LIMIT`, `MAX_INPUT_CHARS`, `NEXT_PUBLIC_API_URL`

## Rubric alignment
Mapped to [docs/traceability.md](docs/traceability.md):

| Criterion | Requirement IDs | Where to see it |
|---|---|---|
| Problem fit & zero-hallucination brief scoping | R1, R2, R3 | Split-pane intake + Confirmed/Unclear/Missing Audit tab (`HighlightPane` + `verifier.py`) |
| Vague-term detection & gap surfacing | R4, R5 | ISO 29148 Smells + Readiness Score + Confirmed-only `BriefEditor` (`To be confirmed` defaults) |
| Client-ready clarification workflow | R6 | Blocker-ranked `QuestionsPanel` + 1-click Copy Brief / Checklist / Questions |
| Resilience, security & accessibility | R7 | 3-tier `llm.py` fallback, XML injection delimiters, live `TracePanel`, WCAG 2.2 AA |

## Quality evidence
Every figure below is reproduced by `bash scripts/ci-local.sh` unless marked otherwise.

| Check | Tool | Status |
|---|---|---|
| CI (agent guards, lint, types, tests, audits, e2e, secrets) | [`.github/workflows/ci.yml`](.github/workflows/ci.yml) | passing |
| Backend tests + coverage (gate: `COV_MIN`=75%) | pytest + pytest-cov | `51 passed`, **92.91% line coverage** |
| Frontend unit tests | vitest + Testing Library | `5 files`, `10 passed` |
| Demo path + accessibility | Playwright + `@axe-core/playwright` | `1 passed`, 0 serious/critical WCAG 2.2 AA violations |
| Static security | ruff, bandit (medium+), eslint `jsx-a11y`, gitleaks | clean |
| Dependencies | pip-audit, `npm audit --audit-level=high` | `npm audit` clean; `pip-audit` flags upstream `orjson 3.13.0` (`PYSEC-2026-4403`..`4406`, no fix released yet) |
| Lighthouse (prod deploy `https://briefready-ruby.vercel.app/`) | `bash scripts/lighthouse.sh` | **Performance: 91 · Accessibility: 100 · Best Practices: 100** |

**Security measures:** security headers + CSP on UI and API, strict `CORS_ORIGINS` allowlist, per-IP rate limit (`30/minute`) on LLM routes, Pydantic v2 `extra="forbid"` validation with `20–15,000` char limits, `<client_request_data>` prompt-injection delimiters, pure React rendering (no `dangerouslySetInnerHTML`), standard `{success, data, error}` envelope, and server-side secrets only. Details: [SECURITY.md](SECURITY.md).

**Verification guardrails:** Every `confirmed` claim must match a verbatim or whitespace-normalized substring in the original client text and pass the invented-number guard; ungrounded claims get one repair pass before deterministic auto-demotion to `unclear`.

**Accessibility:** WCAG 2.2 AA verified via Playwright + `@axe-core/playwright` and Lighthouse (`100` Accessibility): labelled landmarks and controls, keyboard-focusable span buttons with non-color-only underlines, `>= 24x24px` interactive targets, and `aria-live="polite"` trace/copy announcements.

**Traceability:** Every requirement maps to a feature and test in [docs/traceability.md](docs/traceability.md).

## Offline / Local Fallback
Set `PRIVACY_MODE=1` on the backend to route all `llm.py` calls exclusively to the local vLLM endpoint (`http://localhost:8001/v1`).

## AI disclosure
Bootstrapped from the author's personal pre-event starter (CI, LLM routing, security middleware, test scaffolding). All product features were built during the event.
Tools, models and APIs used: [AI_DISCLOSURE.md](AI_DISCLOSURE.md).

## License
MIT, see [LICENSE](LICENSE).
