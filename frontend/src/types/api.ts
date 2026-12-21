
export type SourceName = "openalex" | "arxiv";

export type RunStatus =
  | "running"
  | "completed"
  | "partial"
  | "failed"
  | "cancelled";

export type SectionKey =
  | "dashboard"
  | "research"
  | "library"
  | "security"
  | "monitor"
  | "reports"
  | "evidence";

export interface ResearchRun {
  id: number;
  topic: string;
  status: RunStatus;
  sources: SourceName[];
  discovered_count: number;
  new_count: number;
  errors: string[];
  started_at: string;
  completed_at: string | null;
}

export interface Paper {
  id: number;
  doi: string | null;
  arxiv_id: string | null;
  openalex_id: string | null;
  title: string;
  abstract: string;
  published_date: string | null;
  authors: string[];
  venue: string | null;
  url: string | null;
  sources: string[];
  cited_by_count: number | null;
  discovered_at: string;
  updated_at: string;
}

export interface PaperListResponse {
  total: number;
  items: Paper[];
}

export interface PaperAnalysis {
  paper_id: number;
  relevance_score: number;
  summary: string;
  methods: string;
  findings: string[];
  limitations: string[];
  evidence_strength: "low" | "moderate" | "high" | "unclear";
  confidence_note: string;
  safety_warning: string | null;
  analysis_model: string;
  analyzed_at: string;
}

export interface ResearchBrief {
  run_id: number;
  overview: string;
  key_findings: string[];
  disagreements: string[];
  research_gaps: string[];
  recommended_next_steps: string[];
  evidence_caveat: string;
  created_at: string;
}

export interface AgentEvent {
  id: number;
  run_id: number;
  node: string;
  event_type: string;
  message: string;
  created_at: string;
}

export interface AgentRunDetail {
  run: ResearchRun;
  papers: Paper[];
  analyses: PaperAnalysis[];
  brief: ResearchBrief | null;
  events: AgentEvent[];
}

export interface AgentResearchRequest {
  topic: string;
  max_results_per_source: number;
  max_papers_to_analyze: number;
  sources: SourceName[];
}

/* Evidence Drift Tracker */

export type DriftType =
  | "strengthened"
  | "weakened"
  | "conflicted"
  | "new_evidence"
  | "unchanged"
  | "insufficient_evidence";

export type ClaimSupportStatus =
  | "supported"
  | "challenged"
  | "mixed"
  | "unclear";

export interface DriftReportSummary {
  id: number;
  topic_key: string;
  previous_run_id: number;
  current_run_id: number;
  summary: string;
  created_at: string;
}

export interface DriftReportItem {
  id: number;
  report_id: number;
  previous_claim_snapshot_id: number | null;
  current_claim_snapshot_id: number | null;
  previous_claim_text: string;
  current_claim_text: string;
  previous_support_status: string | null;
  current_support_status: string | null;
  drift_type: DriftType;
  explanation: string;
  created_at: string;
}

export interface DriftReportDetail extends DriftReportSummary {
  items: DriftReportItem[];
}

export interface DriftReportsListResponse {
  total: number;
  items: DriftReportSummary[];
}

export interface DriftClaimEvidence {
  id: number;
  claim_snapshot_id: number;
  paper_id: number | null;
  paper_title: string;
  paper_url: string | null;
  paper_doi: string | null;
  abstract_snapshot: string;
  evidence_quote: string;
  stance: "supports" | "contradicts" | "contextual" | "unclear";
  verified: number | boolean;
  created_at: string;
}

export interface DriftClaimSnapshot {
  id: number;
  run_id: number;
  topic_key: string;
  claim_text: string;
  claim_key: string;
  support_status: ClaimSupportStatus;
  confidence: number | null;
  source_scope: string;
  created_at: string;
}

export interface DriftClaimDetail extends DriftClaimSnapshot {
  evidence: DriftClaimEvidence[];
}

export interface DriftClaimsListResponse {
  total: number;
  limit: number;
  offset: number;
  items: DriftClaimSnapshot[];
}
