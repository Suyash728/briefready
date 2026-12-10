# Security

## Reporting
Found a vulnerability? Please open a private security advisory on GitHub (Security → Advisories → Report a vulnerability)
instead of a public issue.

## Measures in place
| Area | Measure | Where |
|---|---|---|
| Secrets | Keys live only in `.env` / `.env.local` (git-ignored) and the host's secret store; `.env.example` lists names only | `.gitignore`, `.env.example`, the host's env settings (never committed) |
| Secrets in git | gitleaks scan on every push/PR | `.github/workflows/ci.yml` |
| Client exposure | Only `NEXT_PUBLIC_*` values reach the browser; no keys are `NEXT_PUBLIC_*` | `frontend/` |
| Input validation | Pydantic models with length limits; invalid bodies return 422 in the envelope | `backend/app/routes/runs.py`, `backend/app/main.py` |
| CORS | Allowed origins from `CORS_ORIGINS`; localhost default, never `*` | `backend/app/main.py` |
| Rate limiting | Per-IP limits on LLM routes (429 in the envelope) | `backend/app/limits.py`, `backend/app/routes/runs.py` |
| Security headers | nosniff, Referrer-Policy, frame-ancestors/X-Frame-Options, Permissions-Policy (API + UI); CSP on UI | `backend/app/main.py`, `frontend/next.config.mjs` |
| LLM safety | All calls via one router; system/user separation; tool allowlist | `backend/app/services/llm.py` |
| Human approval | The agent pauses for approval before any irreversible action | `backend/app/agents/graph.py` |
| Privacy | Privacy Mode routes every model call to a local model; no PII in logs | `backend/app/services/llm.py` |
| Dependencies | `pip-audit` and `npm audit --audit-level=high` on every CI run (no automated version-bump PRs) | CI |
| Static analysis | bandit (medium+), ruff, eslint (incl. jsx-a11y) | CI |
| Agent guardrails | Coding agents may not read `.env*`, push to main, or change the API contract (file edits and shell writes: sed/perl -i, tee, redirects, cp/mv/rm, git apply/am/patch, git checkout/restore) | `.claude/hooks/guard.sh`, `.agents/hooks/guard.sh`, `opencode.json`, `AGENTS.md` |

## Threat model (fill per project)
| Threat | Mitigation | Where |
|---|---|---|
| Prompt injection via user input or retrieved content | System/user separation, tool allowlist, schema-validated output | `llm.py` |
| API key leakage | Server-side only, git-ignored env files, gitleaks in CI | CI, `.gitignore` |
| Abuse / cost blow-up on LLM routes | Rate limit + TTL cache + input size limits | `main.py`, `llm.py` |
| XSS | React escaping, no `dangerouslySetInnerHTML`, CSP | `frontend/` |
| <threat> | <mitigation> | <where> |
