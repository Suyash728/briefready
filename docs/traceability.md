# Requirements Traceability

| ID | Requirement | Feature | Tests | Status |
|---|---|---|---|---|
| R1 | Paste raw project request (20–15,000 chars) + side-by-side original wording | Split-pane intake, 3 sample requests, preserved original pane | `backend/tests/test_review_api.py`, `frontend/e2e/demo.spec.ts` | [x] |
| R2 | Extract deliverables, features, constraints, dates, responsibilities labeled Confirmed / Unclear / Missing | LangGraph `extract_claims` node + strict Pydantic taxonomy | `backend/tests/test_graph.py` | [x] |
| R3 | Verbatim quote citation for every Confirmed & Unclear item; zero fabricated assumptions | Python `verify_grounding` span matcher, invented-number guard, 1-retry `repair_claims` + auto-demote | `backend/tests/test_verifier.py`, `backend/tests/test_adversarial.py` | [x] |
| R4 | Flag vague terms ("modern", "simple", "quickly", "ASAP") & name unsettled decisions | ISO 29148 `smells.py` + bidirectional `HighlightPane` | `backend/tests/test_smells.py`, `frontend/src/components/__tests__/spans.test.ts` | [ ] |
| R5 | Editable brief & deliverables checklist using Confirmed details only; unresolved marked `To be confirmed` | Confirmed-only synthesizer, `BriefEditor`, Readiness Score | `backend/tests/test_readiness.py`, `frontend/src/components/__tests__/BriefEditor.test.tsx` | [ ] |
| R6 | Short, prioritized client questions user can edit & copy | Blocker-ranked `QuestionsPanel` + 1-click Copy (Brief / Checklist / Questions) | `frontend/e2e/demo.spec.ts` | [ ] |
| R7 | Resilient LLM fallback, prompt-injection defense, WCAG accessibility | 3-tier `llm.py`, XML delimiters, CSP/rate limit, `aria-live` TracePanel, axe-core | `backend/tests/test_review_api.py`, `frontend/e2e/demo.spec.ts` | [ ] |
