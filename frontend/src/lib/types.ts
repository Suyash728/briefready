export type SmellCategory =
  "vague_adjective" | "unquantified_timeline" | "open_ended_list" | "passive_ownership";

export interface SmellSpan {
  id: string;
  term: string;
  category: SmellCategory;
  start: number;
  end: number;
  decision_needed: string;
}

export interface QuoteSpan {
  quote: string;
  start: number;
  end: number;
  verified: boolean;
}

export type ClaimCategory = "deliverable" | "feature" | "constraint" | "date" | "responsibility";

export type ClaimStatus = "confirmed" | "unclear" | "missing";

export interface ExtractedClaim {
  id: string;
  category: ClaimCategory;
  summary: string;
  status: ClaimStatus;
  quotes: QuoteSpan[];
  audit_note?: string | null;
}

export interface VerificationSummary {
  total_claims: number;
  verified_quotes: number;
  demoted_count: number;
  retries_used: number;
}

export interface DraftBrief {
  project_summary: string;
  deliverables: string[];
  features: string[];
  constraints: string[];
  timeline: string;
  responsibilities: string;
  definition_of_done: string;
}

export interface ChecklistItem {
  id: string;
  label: string;
  status: "confirmed" | "to_be_confirmed";
  source_claim_id?: string | null;
}

export type QuestionPriority = "critical" | "high" | "medium";

export interface ClientQuestion {
  id: string;
  priority: QuestionPriority;
  question: string;
  reason: string;
  linked_claim_ids: string[];
}

export type ReadinessVerdict = "do_not_quote" | "clarify_first" | "ready_to_scope";

export interface ReadinessScore {
  score: number;
  verdict: ReadinessVerdict;
  confirmed_count: number;
  unclear_count: number;
  missing_count: number;
  blocker_count: number;
}

export interface SampleRequest {
  id: string;
  title: string;
  channel: "whatsapp" | "email" | "chat";
  raw_text: string;
}

export interface ReviewResult {
  run_id: string;
  raw_text: string;
  smells: SmellSpan[];
  claims: ExtractedClaim[];
  verification: VerificationSummary;
  brief: DraftBrief;
  checklist: ChecklistItem[];
  questions: ClientQuestion[];
  readiness: ReadinessScore;
}

export interface TraceEvent {
  node: string;
  status: string;
  tier_used: string | null;
  ms: number;
  summary?: string;
  tool?: string;
  error?: string;
}
