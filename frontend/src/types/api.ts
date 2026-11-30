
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
  | "reports";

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

export interface AgentCancelResponse {
  run_id: number;
  cancel_requested: boolean;
  message: string;
}
