# BriefReady LangGraph Verification Pipeline

## State (`ReviewState`)
- `run_id: str`
- `raw_text: str`
- `smells: list[SmellSpan]`
- `claims: list[ExtractedClaim]`
- `violations: list[str]`
- `retry_count: int` (max 1)
- `verification_summary: VerificationSummary`
- `brief: DraftBrief`
- `checklist: list[ChecklistItem]`
- `questions: list[ClientQuestion]`
- `readiness: ReadinessScore`

## Nodes & Edges
1. `smell_scan` (deterministic Python): runs `services/smells.py` to find vague adjectives, unquantified timelines, open lists, passive ownership with exact `[start, end]` offsets. Emits trace event.
2. `extract_claims` (Tier 1 Groq via `llm.py`): wraps `raw_text` in `<client_request_data>` XML delimiters; extracts `deliverable | feature | constraint | date | responsibility` items labeled `confirmed | unclear | missing` with exact `quotes: list[str]`. Emits trace event.
3. `verify_grounding` (deterministic Python): calls `services/verifier.py` to match every quote to exact normalized substrings in `raw_text` and verify zero invented numerals/dates/currencies in `confirmed` claims. Emits trace event.
4. Conditional edge from `verify_grounding`:
   - If `violations` non-empty and `retry_count == 0` -> `repair_claims` (passes violation list to LLM once, increments `retry_count`) -> back to `verify_grounding`.
   - Otherwise -> `verifier.demote_unverified()` auto-demotes any remaining unverified `confirmed` claims to `unclear` with an audit note -> `synthesize_brief`.
5. `synthesize_brief` (deterministic Confirmed-only brief builder + LLM question prioritizer + `services/readiness.py`): builds `DraftBrief` (strictly `"To be confirmed"` for unresolved fields), `checklist`, `readiness`, and 3–7 blocker-ranked `questions`. Emits trace event and final `complete` SSE payload.
