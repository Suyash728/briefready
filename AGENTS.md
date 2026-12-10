# BriefReady — Engineering Guide

## Purpose
BriefReady turns a raw client project request (email or chat message) into an editable, quote-verified project brief, deliverables checklist, and prioritized client questions without presenting assumptions as facts.

### Must Deliver
- Split-pane UI displaying original pasted text alongside structured review (Confirmed / Unclear / Missing).
- Deterministic ISO 29148 vague-term smell scanner with exact character offsets.
- LangGraph verification pipeline: extract claims, programmatically verify verbatim quotes and block invented numerals/dates, run one repair retry or auto-demote ungrounded claims to Unclear.
- Editable draft brief and deliverables checklist populated strictly from verified Confirmed items (`To be confirmed` for unresolved fields).
- Prioritized, editable client questions with one-click copy (full brief, checklist, questions).
- Bidirectional highlight linking claims/smells to exact spans in the original text + Readiness Score.

### Out of Scope
- External SaaS integrations (Jira, Slack, WhatsApp API, Gmail OAuth).
- User authentication or persistent database storage.
- Automatic pricing, hour, or deadline estimation from vague inputs.

## Model Routing (`backend/app/services/llm.py` ONLY)
| Tier | Provider | Env Var | Default Model ID | Use |
|---|---|---|---|---|
| 1 | Groq | `GROQ_MODEL` | `openai/gpt-oss-120b` | Fast structured extraction & question ranking |
| 2 | Gemini | `GEMINI_MODEL` | `gemini-3.5-flash-lite` | Automatic timeout/429 fallback |
| 2b | Gemini Premium | `GEMINI_PREMIUM_MODEL` | `gemini-3.8-flash` | Complex repair pass only |
| 3 | Local vLLM | `VLLM_MODEL` | `nvidia/Qwen3-14B-NVFP4` | Local fallback (`:8001/v1`) |

Never call LLM SDKs outside `backend/app/services/llm.py`. Never hard-code model IDs in routes or agents.

## Architecture Map
- `backend/app/schemas/review.py` — Pydantic v2 schemas (`extra="forbid"`).
- `backend/app/services/smells.py` — Deterministic ISO 29148 vague-term scanner.
- `backend/app/services/verifier.py` — Exact/normalised substring quote matcher & invented-number guard.
- `backend/app/services/readiness.py` — Deterministic 0–100 Brief Readiness Score calculator.
- `backend/app/agents/graph.py` — LangGraph 5-node verification workflow + SSE trace emission.
- `backend/app/seed.py` — 3 realistic sample client requests.
- `frontend/src/lib/spans.ts` — Non-overlapping span merger for source text highlighting.
- `frontend/src/components/HighlightPane.tsx` — Interactive original-text viewer with bidirectional highlights.
- `frontend/src/components/BriefEditor.tsx` — Editable Confirmed-only brief & checklist (`To be confirmed` defaults).
- `frontend/src/components/QuestionsPanel.tsx` — Ranked, editable, copy-ready client questions.
- `frontend/src/components/TracePanel.tsx` — Live SSE agent audit trace (`aria-live="polite"`).

## Definition of Done
- Works end-to-end on seed data ("Load sample case").
- Unit tests (incl. >= 1 edge case) and Playwright/axe demo path pass; coverage >= `COV_MIN`.
- Lint, format, type-check clean; inputs validated; standard `{success, data, error}` envelope; no `dangerouslySetInnerHTML`.
- Requirement IDs ticked in `docs/traceability.md`; `.notes/STATUS.md` overwritten.
- Conventional Commit naming the user-visible feature and requirement IDs.

## Do-not-touch
- Never read `.env*` (only `.env.example`). Never push to `main`.
- Never edit `openapi.yaml` (frozen contract) or change model IDs without asking.
- Never disable tests, skip checks, or lower `COV_MIN`.

## Local Status Format (`.notes/STATUS.md`, overwrite <= 30 lines)
```text
# Status · BriefReady · <YYYY-MM-DD HH:MM IST> · <agent>
Now: <in progress>
Done: <feature> -> <evidence>
Next: <next feature>
Checks: ci-local <pass|fail, cov %> · e2e <pass|fail> · smoke <pass|fail> · deploy <url|none>
Decisions: <choice + why>
Blockers / risks: <...>
Known issues: <...>
```
