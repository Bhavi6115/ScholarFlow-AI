"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import {
  Activity,
  ArrowLeftRight,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  ExternalLink,
  FileSearch,
  FileText,
  Eye,
  Loader2,
  Pause,
  Search,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";

import type { Section } from "./Sidebar";
import "./ResearchDeletion.css";
import "./ResearchWorkspace.css";
import UploadPaper from "./PdfUpload";
import UploadedDiscoveredComparison from "./UploadedDiscoveredComparison";
import {
  asRecords,
  invalidateApiCache,
  cancelAgentRun,
  formatDate,
  getPaperAbstract,
  getPaperAuthors,
  getPaperSource,
  getPaperTitle,
  getPaperUrl,
  getRunDetail,
  getRunEvents,
  getRunEventHistory,
  getRunHistory,
  getRunId,
  getRunPapers,
  getRunStatus,
  getPaperLibrary,
  isTerminalStatus,
  startAgentRun,
} from "@/lib/api";

export type ResearchTab = "workspace" | "library" | "reports";

type Props = {
  initialTab: ResearchTab;
  onNavigate: (section: Section) => void;
};

type AnyRecord = Record<string, any>;

const WORKSPACE_HIDDEN_PAPERS_KEY = "scholarflow_workspace_hidden_uploaded_papers_v1";

function readHiddenWorkspacePaperIds(): Set<string> {
  if (typeof window === "undefined") return new Set<string>();
  try {
    const value = JSON.parse(window.localStorage.getItem(WORKSPACE_HIDDEN_PAPERS_KEY) || "[]");
    return new Set<string>(Array.isArray(value) ? value.map((id) => String(id)) : []);
  } catch {
    return new Set<string>();
  }
}

const API_BASE = (
  process.env.NEXT_PUBLIC_API_URL ||
  process.env.NEXT_PUBLIC_API_BASE_URL ||
  "http://127.0.0.1:8000"
).replace(/\/$/, "");

const stages = [
  { id: "orchestrator", label: "Starting your inquiry", description: "Preparing your research session" },
  { id: "plan", label: "Research planning", description: "Organising the research question" },
  { id: "discover", label: "Finding literature", description: "Collecting relevant academic papers" },
  { id: "analyze", label: "Reviewing abstracts", description: "Examining available research evidence" },
  { id: "synthesize", label: "Preparing research summary", description: "Organising findings and research gaps" },
  { id: "snapshot_evidence", label: "Checking source evidence", description: "Verifying quotations and tracking claims" },
  { id: "persist", label: "Saving your report", description: "Adding the investigation to your archive" },
];

function normaliseNode(value: unknown): string {
  const node = String(value || "").toLowerCase();
  if (node.includes("orches")) return "orchestrator";
  if (node.includes("plan")) return "plan";
  if (node.includes("discover") || node.includes("retriev")) return "discover";
  if (node.includes("analys") || node.includes("analyz")) return "analyze";
  if (node.includes("synth")) return "synthesize";
  if (node.includes("snapshot") || node.includes("evidence")) return "snapshot_evidence";
  if (node.includes("persist") || node.includes("save")) return "persist";
  return node;
}

function eventStatus(event: AnyRecord): string {
  return String(event.event_type || event.status || "pending").toLowerCase();
}

function eventMessage(event: AnyRecord): string {
  return String(event.message || event.description || event.detail || event.event || event.status || "Execution update");
}

function eventStage(event: AnyRecord): string {
  return normaliseNode(event.node || event.stage || event.agent || event.step || event.name);
}

function statusClass(status: string): string {
  const value = status.toLowerCase();
  if (["completed", "complete", "success", "succeeded"].includes(value)) return "completed";
  if (["failed", "error"].includes(value)) return "failed";
  if (["cancelled", "canceled"].includes(value)) return "cancelled";
  if (["warning", "partial"].includes(value)) return "warning";
  if (["started", "running", "requested", "in_progress"].includes(value)) return "running";
  return "pending";
}

function paperDate(paper: AnyRecord): string {
  return String(paper.published_date || paper.publication_date || paper.publication_year || "Publication date unavailable");
}

function recordId(record: AnyRecord): string {
  const value = record.paper_id ?? record.id ?? record.external_id ?? record.doi ?? record.openalex_id ?? record.arxiv_id;
  return value == null ? "" : String(value);
}

async function requestDelete(path: string): Promise<void> {
  const response = await fetch(`${API_BASE}${path}`, {
    method: "DELETE",
    headers: { Accept: "application/json" },
  });

  if (!response.ok) {
    let message = `Request failed (${response.status}).`;
    try {
      const body = await response.json();
      message = body.detail || body.message || message;
    } catch {
      // Keep the readable HTTP error when the server returns no JSON body.
    }
    throw new Error(message);
  }
}

function isUploadedPaper(paper: AnyRecord): boolean {
  const values = [
    paper.source,
    paper.source_name,
    paper.provider,
    paper.identity_key,
    paper.document_type,
    paper.file_type,
    ...(Array.isArray(paper.sources) ? paper.sources : []),
    ...(Array.isArray(paper.source_names) ? paper.source_names : []),
    paper.source_names_json,
  ];
  return Boolean(
    paper.is_uploaded ||
    paper.uploaded_document_id ||
    values.some((value) => String(value || "").toLowerCase().includes("upload"))
  );
}

async function requestJson<T = AnyRecord>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      Accept: "application/json",
      ...(init?.headers || {}),
    },
  });

  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = body?.detail || body?.message || `Request failed (${response.status}).`;
    throw new Error(String(message));
  }
  return body as T;
}

function unwrapInvestigation(value: AnyRecord): AnyRecord {
  const candidates = [value?.investigation, value?.analysis, value?.result, value?.data];
  const nested = candidates.find((item) => item && typeof item === "object" && !Array.isArray(item));
  return (nested as AnyRecord | undefined) || value || {};
}

function humanizeKey(value: string): string {
  return value
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\w/, (letter) => letter.toUpperCase());
}

type StructuredResearchValueProps = { value: unknown };

function EvidenceCard({ item, index }: { item: AnyRecord; index: number }) {
  const location = item.location || item.page || item.section || item.source_location;
  const quote = item.quote || item.excerpt || item.text || item.evidence;
  const source = item.source || item.title || item.name;
  const url = typeof item.url === "string" && item.url.startsWith("http") ? item.url : null;

  return (
    <article className="workspace-evidence-card" key={`${String(location || source || "evidence")}-${index}`}>
      <div className="workspace-evidence-card-top">
        <span className="workspace-evidence-index">Evidence {index + 1}</span>
        {location && <span className="workspace-evidence-location">{String(location)}</span>}
      </div>
      {source && <strong className="workspace-evidence-source">{String(source)}</strong>}
      {quote && <blockquote>{String(quote)}</blockquote>}
      {url && <a href={url} target="_blank" rel="noreferrer" className="workspace-evidence-link">Open source <ExternalLink size={13} /></a>}
      {!quote && !source && !location && <StructuredResearchRecord item={item} />}
    </article>
  );
}

function StructuredResearchRecord({ item }: { item: AnyRecord }) {
  const statement = item.statement || item.claim || item.finding || item.title || item.question || item.text;
  const evidence = item.evidence || item.evidence_refs || item.references || item.citations || item.sources;
  const excluded = new Set(["statement", "claim", "finding", "title", "question", "text", "evidence", "evidence_refs", "references", "citations", "sources"]);
  const details = Object.entries(item).filter(([key, value]) => !excluded.has(key) && value !== undefined && value !== null && value !== "");
  const evidenceItems = Array.isArray(evidence) ? evidence : evidence ? [evidence] : [];

  return (
    <article className="workspace-value-record">
      {statement && <p className="workspace-value-statement">{String(statement)}</p>}
      {details.length > 0 && (
        <div className="workspace-value-details">
          {details.map(([key, value]) => (
            <div className="workspace-value-detail" key={key}>
              <strong>{humanizeKey(key)}</strong>
              <StructuredResearchValue value={value} />
            </div>
          ))}
        </div>
      )}
      {evidenceItems.length > 0 && (
        <div className="workspace-evidence-group">
          <span className="workspace-evidence-heading">Supporting evidence</span>
          <div className="workspace-evidence-list">
            {evidenceItems.map((entry, index) => (
              entry && typeof entry === "object" && !Array.isArray(entry)
                ? <EvidenceCard item={entry as AnyRecord} index={index} key={index} />
                : <div className="workspace-evidence-card" key={index}><span className="workspace-evidence-index">Evidence {index + 1}</span><p>{String(entry)}</p></div>
            ))}
          </div>
        </div>
      )}
      {!statement && details.length === 0 && evidenceItems.length === 0 && <StructuredResearchValue value={Object.values(item)} />}
    </article>
  );
}

function StructuredResearchValue({ value }: StructuredResearchValueProps) {
  if (value === null || value === undefined || value === "") {
    return <p className="workspace-value-empty">Not included in this investigation.</p>;
  }
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return <p className="workspace-value-text">{String(value)}</p>;
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return <p className="workspace-value-empty">No items were returned.</p>;
    return (
      <div className="workspace-value-list">
        {value.map((entry, index) => (
          entry && typeof entry === "object" && !Array.isArray(entry)
            ? <StructuredResearchRecord item={entry as AnyRecord} key={index} />
            : <div className="workspace-value-bullet" key={index}><span>•</span><p>{String(entry)}</p></div>
        ))}
      </div>
    );
  }
  if (typeof value === "object") {
    return <StructuredResearchRecord item={value as AnyRecord} />;
  }
  return <p className="workspace-value-text">{String(value)}</p>;
}

function normaliseFieldKey(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function findInvestigationField(data: AnyRecord, aliases: string[]): unknown {
  const sources = [
    data,
    data?.sections,
    data?.findings,
    data?.research,
    data?.results,
  ].filter((value) => value && typeof value === "object" && !Array.isArray(value)) as AnyRecord[];
  const wanted = new Set(aliases.map(normaliseFieldKey));

  for (const source of sources) {
    const matchedKey = Object.keys(source).find((key) => wanted.has(normaliseFieldKey(key)));
    if (matchedKey && source[matchedKey] !== undefined && source[matchedKey] !== null && source[matchedKey] !== "") {
      return source[matchedKey];
    }
  }
  return undefined;
}

const investigationSections = [
  { key: "objective", label: "Research objective", aliases: ["research_objective", "objective", "aim", "purpose"] },
  { key: "questions", label: "Research questions", aliases: ["research_questions", "questions", "research_question"] },
  { key: "methodology", label: "Methodology", aliases: ["methodology", "methods", "approach", "research_method"] },
  { key: "dataset", label: "Dataset and materials", aliases: ["dataset", "datasets", "data", "materials", "dataset_and_materials"] },
  { key: "findings", label: "Key findings and results", aliases: ["key_findings", "findings", "results", "main_results", "key_findings_and_results"] },
  { key: "contribution", label: "Research contribution", aliases: ["contribution", "novelty", "originality", "contributions", "research_contribution"] },
  { key: "limitations", label: "Limitations", aliases: ["limitations", "weaknesses", "constraints", "threats_to_validity"] },
  { key: "evidence", label: "Evidence and references", aliases: ["evidence", "evidence_references", "references", "citations", "supporting_evidence"] },
];

function removeSavedComparisonsForPaper(paperId: string) {
  if (typeof window === "undefined") return;
  const key = "scholarflow_saved_paper_comparisons_v1";
  try {
    const parsed = JSON.parse(window.localStorage.getItem(key) || "[]");
    if (!Array.isArray(parsed)) return;
    const remaining = parsed.filter((comparison) =>
      comparison?.left?.paperId !== paperId && comparison?.right?.paperId !== paperId
    );
    window.localStorage.setItem(key, JSON.stringify(remaining));
  } catch (error) {
    console.error("Could not clean saved comparisons for the removed paper:", error);
  }
}

export default function Research({ initialTab, onNavigate }: Props) {
  const [tab, setTab] = useState<ResearchTab>(initialTab);
  const [topic, setTopic] = useState("");
  const [sources, setSources] = useState<string[]>(["openalex", "arxiv"]);
  const [resultsPerSource, setResultsPerSource] = useState(5);
  const [papersToAnalyse, setPapersToAnalyse] = useState(8);

  const [runId, setRunId] = useState<string | null>(null);
  const [runDetail, setRunDetail] = useState<AnyRecord>({});
  const [events, setEvents] = useState<AnyRecord[]>([]);
  const [retrievedPapers, setRetrievedPapers] = useState<AnyRecord[]>([]);

  const [submitting, setSubmitting] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [loadingLibrary, setLoadingLibrary] = useState(false);
  const [hasLoadedLibrary, setHasLoadedLibrary] = useState(false);
  const libraryLoadInFlight = useRef(false);
  const [deletingPaperId, setDeletingPaperId] = useState<string | null>(null);
  const [library, setLibrary] = useState<AnyRecord[]>([]);
  const [reports, setReports] = useState<AnyRecord[]>([]);
  const [selectedPaper, setSelectedPaper] = useState<AnyRecord | null>(null);
  const [investigatingPaperId, setInvestigatingPaperId] = useState<string | null>(null);
  const [activeInvestigation, setActiveInvestigation] = useState<{ paperId: string; title: string; data: AnyRecord } | null>(null);
  const [investigationLoadingId, setInvestigationLoadingId] = useState<string | null>(null);
  const [deletingInvestigationId, setDeletingInvestigationId] = useState<string | null>(null);
  const [investigatedPaperIds, setInvestigatedPaperIds] = useState<Set<string>>(new Set());
  const [hiddenWorkspacePaperIds, setHiddenWorkspacePaperIds] = useState<Set<string>>(new Set());
  const [compareFirstId, setCompareFirstId] = useState("");
  const [compareSecondId, setCompareSecondId] = useState("");
  const [comparingUploadedPapers, setComparingUploadedPapers] = useState(false);
  const [uploadedComparison, setUploadedComparison] = useState<{
    first: { paper: AnyRecord; data: AnyRecord };
    second: { paper: AnyRecord; data: AnyRecord };
  } | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const runStatus = getRunStatus(runDetail);
  const activeRun = Boolean(runId && !isTerminalStatus(runStatus));
  const discoveredCount = Number(runDetail.discovered_count ?? runDetail.run?.discovered_count ?? runDetail.paper_count ?? retrievedPapers.length);
  const newCount = Number(runDetail.new_count ?? runDetail.run?.new_count ?? retrievedPapers.filter((paper) => paper.is_new).length);
  const analysedCount = Number(runDetail.analysed_count ?? runDetail.analyzed_count ?? runDetail.analysis_count ?? runDetail.analyses?.length ?? 0);

  const progress = useMemo(() => {
    const completed = stages.filter((stage) =>
      events.some((event) => eventStage(event) === stage.id && statusClass(eventStatus(event)) === "completed")
    ).length;
    const hasRunning = events.some((event) => statusClass(eventStatus(event)) === "running");
    if (isTerminalStatus(runStatus)) return runStatus === "completed" ? 100 : Math.round((completed / stages.length) * 100);
    return Math.min(94, Math.round(((completed + (hasRunning ? 0.5 : 0)) / stages.length) * 100));
  }, [events, runStatus]);

  function changeTab(next: ResearchTab) {
    setTab(next);
    setError("");
    setNotice("");
    if (next === "workspace") onNavigate("research");
    if (next === "library") onNavigate("library");
    if (next === "reports") onNavigate("reports");
  }

  function toggleSource(source: string) {
    setSources((current) => current.includes(source) ? current.filter((item) => item !== source) : [...current, source]);
  }

  async function loadLibrary() {
    if (libraryLoadInFlight.current) return;

    libraryLoadInFlight.current = true;
    setLoadingLibrary(true);
    setError("");

    try {
      const response = await getPaperLibrary(100, 0);
      const nextLibrary = asRecords(response, ["papers", "items", "results", "data"]);

      setLibrary(nextLibrary);

      // Cache the successful paper-list response immediately.
      // Status checks should not cause the entire library to reload.
      setHasLoadedLibrary(true);
      setLoadingLibrary(false);

      const uploaded = nextLibrary.filter(isUploadedPaper);

      const investigationStatuses = await Promise.all(
        uploaded.map(async (paper) => {
          const id = recordId(paper);
          if (!id) return null;

          try {
            const status = await requestJson<{ has_investigation: boolean }>(
              `/api/v1/papers/${encodeURIComponent(id)}/investigation/status`
            );
            return status.has_investigation ? id : null;
          } catch (statusError) {
            console.warn(
              `Could not load investigation status for paper ${id}:`,
              statusError
            );
            return null;
          }
        })
      );

      setInvestigatedPaperIds(
        new Set(investigationStatuses.filter((id): id is string => Boolean(id)))
      );

      setCompareFirstId((current) =>
        uploaded.some((paper) => recordId(paper) === current)
          ? current
          : recordId(uploaded[0] || {})
      );

      setCompareSecondId((current) =>
        uploaded.some((paper) => recordId(paper) === current) &&
        current !== recordId(uploaded[0] || {})
          ? current
          : recordId(
              uploaded.find(
                (paper) => recordId(paper) !== recordId(uploaded[0] || {})
              ) || {}
            )
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load papers.");
    } finally {
      libraryLoadInFlight.current = false;
      setLoadingLibrary(false);
    }
  }

  async function loadReports() {
    setError("");
    try {
      const response = await getRunHistory(50);
      setReports(asRecords(response, ["runs", "items", "results", "data"]));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load research reports.");
    }
  }

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    setHiddenWorkspacePaperIds(readHiddenWorkspacePaperIds());
  }, []);

  useEffect(() => {
    if (
      (tab === "workspace" || tab === "library") &&
      !hasLoadedLibrary &&
      !libraryLoadInFlight.current
    ) {
      void loadLibrary();
    }

    if (tab === "reports") void loadReports();

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, hasLoadedLibrary]);

  async function handleRemoveFromLibrary(paper: AnyRecord) {
    const id = recordId(paper);
    if (!id) {
      setError("This paper does not have an identifier, so it cannot be removed safely.");
      return;
    }

    const title = getPaperTitle(paper) || "this paper";
    const confirmed = window.confirm(`Remove "${title}" from your research library? Its saved analysis and comparisons will also be removed. Research run history will remain.`);
    if (!confirmed) return;

    setDeletingPaperId(id);
    setError("");
    setNotice("");
    try {
      // The backend removes the paper, its analysis, and dependent comparisons.
      // The original research-run records remain available in Reports.
      await requestDelete(`/api/v1/papers/${encodeURIComponent(id)}`);
      removeSavedComparisonsForPaper(id);
      setLibrary((current) => current.filter((item) => recordId(item) !== id));
      setRetrievedPapers((current) => current.filter((item) => recordId(item) !== id));
      setSelectedPaper((current) => current && recordId(current) === id ? null : current);
      setNotice("Paper removed from your library. Its analysis and related comparisons were removed; research run history was kept.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove this paper from the library.");
    } finally {
      setDeletingPaperId(null);
    }
  }

  function handleRemoveFromWorkspace(paper: AnyRecord) {
    const id = recordId(paper);
    if (!id) {
      setError("This uploaded document does not have an identifier, so it cannot be hidden from Workspace safely.");
      return;
    }

    const title = getPaperTitle(paper) || "this document";
    const confirmed = window.confirm(
      `Remove "${title}" from Workspace only? The document, saved investigation, and Library record will remain available in Library.`
    );
    if (!confirmed) return;

    setHiddenWorkspacePaperIds((current) => {
      const next = new Set(current);
      next.add(id);
      window.localStorage.setItem(WORKSPACE_HIDDEN_PAPERS_KEY, JSON.stringify([...next]));
      return next;
    });
    setActiveInvestigation((current) => current?.paperId === id ? null : current);
    setNotice(`“${title}” was removed from Workspace. Its Library record and saved investigation were kept.`);
    setError("");
  }

  function handleRestoreToWorkspace(paper: AnyRecord) {
    const id = recordId(paper);
    if (!id) return;

    setHiddenWorkspacePaperIds((current) => {
      const next = new Set(current);
      next.delete(id);
      window.localStorage.setItem(WORKSPACE_HIDDEN_PAPERS_KEY, JSON.stringify([...next]));
      return next;
    });
    setNotice(`“${getPaperTitle(paper)}” is visible in Workspace again.`);
    setError("");
  }

  async function handleUploadCompleted(document?: AnyRecord) {
    invalidateApiCache("/api/v1/papers");
    invalidateApiCache("/api/v1/mixed-comparisons");
    await loadLibrary();
    setError("");
    setNotice(`${document?.title || document?.filename || "Your paper"} has been uploaded and added to your research workspace.`);
  }

  async function handleInvestigatePaper(paper: AnyRecord) {
    const id = recordId(paper);
    if (!id) {
      setError("This uploaded paper does not have a valid paper ID.");
      return;
    }
    if (!isUploadedPaper(paper)) {
      setError("Full-text investigation is available for papers uploaded to this workspace. Upload the document first.");
      return;
    }

    setInvestigatingPaperId(id);
    setError("");
    setNotice("");
    setUploadedComparison(null);
    try {
      await requestJson<AnyRecord>(`/api/v1/papers/${encodeURIComponent(id)}/investigate`, {
        method: "POST",
      });

      // A completed POST is not treated as saved until the persisted GET works.
      const savedResponse = await requestJson<AnyRecord>(
        `/api/v1/papers/${encodeURIComponent(id)}/investigation`
      );
      setInvestigatedPaperIds((current) => new Set(current).add(id));
      invalidateApiCache();
      window.dispatchEvent(new Event("scholarflow:research-updated"));
      setActiveInvestigation({
        paperId: id,
        title: getPaperTitle(paper),
        data: unwrapInvestigation(savedResponse),
      });
      setNotice(`Investigation completed for “${getPaperTitle(paper)}”.`);
      window.setTimeout(() => document.getElementById("workspace-investigation-result")?.scrollIntoView({ behavior: "smooth", block: "start" }), 120);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not investigate this paper.");
    } finally {
      setInvestigatingPaperId(null);
    }
  }

  async function handleOpenSavedInvestigation(paper: AnyRecord) {
    const id = recordId(paper);
    if (!id) return;
    setInvestigationLoadingId(id);
    setError("");
    setUploadedComparison(null);
    try {
      const response = await requestJson<AnyRecord>(`/api/v1/papers/${encodeURIComponent(id)}/investigation`);
      setInvestigatedPaperIds((current) => new Set(current).add(id));
      setActiveInvestigation({ paperId: id, title: getPaperTitle(paper), data: unwrapInvestigation(response) });
      window.setTimeout(() => document.getElementById("workspace-investigation-result")?.scrollIntoView({ behavior: "smooth", block: "start" }), 120);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No saved investigation was found for this paper.");
    } finally {
      setInvestigationLoadingId(null);
    }
  }

  async function handleDeletePaperInvestigation(paper: AnyRecord) {
    const id = recordId(paper);
    if (!id) return;
    const title = getPaperTitle(paper) || "this paper";
    const confirmed = window.confirm(
      `Delete the saved investigation for "${title}"? The uploaded PDF/DOCX and its Library record will remain available. You can investigate it again later.`
    );
    if (!confirmed) return;

    setDeletingInvestigationId(id);
    setError("");
    setNotice("");
    try {
      const deletion = await requestJson<{ deleted: boolean; already_absent?: boolean }>(
        `/api/v1/papers/${encodeURIComponent(id)}/investigation`,
        { method: "DELETE" }
      );

      // Verify the backend no longer has a saved investigation for this paper.
      const status = await requestJson<{ has_investigation: boolean }>(
        `/api/v1/papers/${encodeURIComponent(id)}/investigation/status`
      );
      if (status.has_investigation) {
        throw new Error("The backend still reports a saved investigation. Please restart the backend and try again.");
      }

      setInvestigatedPaperIds((current) => {
        const next = new Set(current);
        next.delete(id);
        return next;
      });
      setActiveInvestigation((current) => current?.paperId === id ? null : current);
      setUploadedComparison((current) => {
        if (!current) return null;
        return recordId(current.first.paper) === id || recordId(current.second.paper) === id ? null : current;
      });
      setNotice(
        deletion.deleted
          ? `Saved investigation deleted for “${title}”. The uploaded document and Library record are still available.`
          : `There was no saved investigation for “${title}”. The uploaded document and Library record are still available.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete the saved investigation.");
    } finally {
      setDeletingInvestigationId(null);
    }
  }

  async function handleCompareUploadedPapers() {
    const uploaded = library.filter(isUploadedPaper);
    const firstPaper = uploaded.find((paper) => recordId(paper) === compareFirstId);
    const secondPaper = uploaded.find((paper) => recordId(paper) === compareSecondId);
    if (!firstPaper || !secondPaper) {
      setError("Choose two uploaded papers to compare.");
      return;
    }
    if (compareFirstId === compareSecondId) {
      setError("Choose two different papers for comparison.");
      return;
    }

    setComparingUploadedPapers(true);
    setError("");
    setNotice("");
    try {
      const [firstResponse, secondResponse] = await Promise.all([
        requestJson<AnyRecord>(`/api/v1/papers/${encodeURIComponent(compareFirstId)}/investigation`),
        requestJson<AnyRecord>(`/api/v1/papers/${encodeURIComponent(compareSecondId)}/investigation`),
      ]);
      setUploadedComparison({
        first: { paper: firstPaper, data: unwrapInvestigation(firstResponse) },
        second: { paper: secondPaper, data: unwrapInvestigation(secondResponse) },
      });
      setActiveInvestigation(null);
      setNotice("Both saved investigations are ready for side-by-side comparison.");
      window.setTimeout(() => document.getElementById("workspace-comparison-result")?.scrollIntoView({ behavior: "smooth", block: "start" }), 120);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load both investigations. Investigate both papers before comparing.");
    } finally {
      setComparingUploadedPapers(false);
    }
  }

  function renderWorkspacePaperHub() {
    const allUploaded = library.filter(isUploadedPaper);
    const uploaded = allUploaded.filter((paper) => !hiddenWorkspacePaperIds.has(recordId(paper)));
    return (
      <section className="panel workspace-paper-hub">
        <div className="panel-heading workspace-section-heading">
          <div>
            <span className="eyebrow">YOUR DOCUMENTS</span>
            <h2>Investigate and compare papers</h2>
            <p className="panel-subtitle">Upload a paper, run its full-text investigation, then compare two saved investigations side by side.</p>
          </div>
          <span className="count-chip">{uploaded.length} visible · {allUploaded.length} in Library</span>
        </div>

        {loadingLibrary ? (
          <div className="empty-state"><Loader2 size={22} className="spin" /> Loading uploaded papers…</div>
        ) : uploaded.length === 0 ? (
          <div className="workspace-empty-uploaded">
            <div className="workspace-empty-icon"><FileSearch size={23} /></div>
            <div>
              <strong>{allUploaded.length > 0 ? "No uploaded papers are currently shown in Workspace" : "Your uploaded papers will appear here"}</strong>
              <p>{allUploaded.length > 0 ? "Your documents are still safe in Library. Use Restore to Workspace on a document card to show it here again." : "Upload a PDF or DOCX above. You can investigate it and compare it with another uploaded paper from this workspace."}</p>
            </div>
          </div>
        ) : (
          <div className="workspace-paper-grid">
            {uploaded.map((paper, index) => {
              const id = recordId(paper);
              const isInvestigating = investigatingPaperId === id;
              const isOpening = investigationLoadingId === id;
              const hasInvestigation = investigatedPaperIds.has(id);
              return (
                <article className="workspace-paper-card" key={id || index}>
                  <div className="workspace-paper-card-top">
                    <span className="workspace-file-mark"><FileText size={18} /></span>
                    <span className="source-chip">UPLOADED DOCUMENT</span>
                  </div>
                  <h3>{getPaperTitle(paper)}</h3>
                  <p>{getPaperAbstract(paper)}</p>
                  <div className="workspace-paper-meta"><span>{paperDate(paper)}</span><span>Paper ID: {id || "Unavailable"}</span></div>
                  <div className="workspace-paper-actions">
                    <button type="button" className="primary-button" onClick={() => void handleInvestigatePaper(paper)} disabled={!id || Boolean(investigatingPaperId)}>
                      {isInvestigating ? <Loader2 size={16} className="spin" /> : <FileSearch size={16} />}
                      {isInvestigating ? "Investigating…" : "Investigate paper"}
                    </button>
                    <button
                      type="button"
                      className="text-button workspace-remove-from-workspace"
                      onClick={() => handleRemoveFromWorkspace(paper)}
                      disabled={!id}
                    >
                      Remove from Workspace
                    </button>
                    {hasInvestigation && (
                      <>
                        <button type="button" className="secondary-button" onClick={() => void handleOpenSavedInvestigation(paper)} disabled={!id || Boolean(investigationLoadingId)}>
                          {isOpening ? <Loader2 size={16} className="spin" /> : <Eye size={16} />}
                          {isOpening ? "Opening…" : "View analysis"}
                        </button>
                        <button type="button" className="danger-button workspace-delete-investigation" onClick={() => void handleDeletePaperInvestigation(paper)} disabled={!id || Boolean(deletingInvestigationId)}>
                          {deletingInvestigationId === id ? <Loader2 size={15} className="spin" /> : <Trash2 size={15} />}
                          {deletingInvestigationId === id ? "Deleting analysis…" : "Delete investigation"}
                        </button>
                        <button type="button" className="text-button workspace-select-compare" onClick={() => {
                          setCompareFirstId(id);
                          setUploadedComparison(null);
                          document.getElementById("workspace-compare-controls")?.scrollIntoView({ behavior: "smooth", block: "center" });
                        }}>
                          <ArrowLeftRight size={15} /> Select to compare
                        </button>
                      </>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    );
  }

  function renderInvestigationResult() {
    if (!activeInvestigation) return null;
    const data = activeInvestigation.data || {};
    const summary = findInvestigationField(data, ["summary", "overview", "executive_summary", "abstract_summary", "paper_summary"]);
    return (
      <section className="panel workspace-investigation-result" id="workspace-investigation-result">
        <div className="panel-heading workspace-section-heading">
          <div><span className="eyebrow">SAVED PAPER INVESTIGATION</span><h2>{activeInvestigation.title}</h2><p className="panel-subtitle">Review the structured findings extracted from the uploaded paper.</p></div>
          <button type="button" className="icon-button" onClick={() => setActiveInvestigation(null)} aria-label="Close investigation"><X size={18} /></button>
        </div>
        {summary !== undefined && <div className="workspace-investigation-summary"><span>Research summary</span><StructuredResearchValue value={summary} /></div>}
        <div className="workspace-investigation-grid">
          {investigationSections.map((section) => {
            const value = findInvestigationField(data, section.aliases);
            return (
              <article className="workspace-investigation-section" key={section.key}>
                <h3>{section.label}</h3>
                <StructuredResearchValue value={value} />
              </article>
            );
          })}
        </div>
        <p className="workspace-investigation-note">AI-generated research support should be checked against the original paper before being cited or relied on.</p>
      </section>
    );
  }

  function renderUploadedComparison() {
    if (!uploadedComparison) return null;
    return (
      <section className="panel workspace-comparison-result" id="workspace-comparison-result">
        <div className="panel-heading workspace-section-heading">
          <div><span className="eyebrow">SIDE-BY-SIDE REVIEW</span><h2>Paper comparison</h2><p className="panel-subtitle">Compare the saved investigations. Missing sections are shown as not included rather than guessed.</p></div>
          <button type="button" className="icon-button" onClick={() => setUploadedComparison(null)} aria-label="Close comparison"><X size={18} /></button>
        </div>
        <div className="workspace-comparison-paper-headings">
          <div><span>Paper 1</span><h3>{getPaperTitle(uploadedComparison.first.paper)}</h3></div>
          <div><span>Paper 2</span><h3>{getPaperTitle(uploadedComparison.second.paper)}</h3></div>
        </div>
        <div className="workspace-comparison-sections">
          {investigationSections.map((section) => (
            <div className="workspace-comparison-row" key={section.key}>
              <h3>{section.label}</h3>
              <div className="workspace-comparison-columns">
                <div className="workspace-comparison-cell">
                  <span className="workspace-comparison-cell-label">Paper 1</span>
                  <StructuredResearchValue value={findInvestigationField(uploadedComparison.first.data, section.aliases)} />
                </div>
                <div className="workspace-comparison-cell">
                  <span className="workspace-comparison-cell-label">Paper 2</span>
                  <StructuredResearchValue value={findInvestigationField(uploadedComparison.second.data, section.aliases)} />
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>
    );
  }

  function renderUploadedCompareControls() {
    const uploaded = library.filter(isUploadedPaper);
    return (
      <section className="panel workspace-compare-controls" id="workspace-compare-controls">
        <div className="panel-heading workspace-section-heading">
          <div><span className="eyebrow">COMPARE EVIDENCE</span><h2>Compare two uploaded papers</h2><p className="panel-subtitle">Both papers must have a saved investigation before they can be compared.</p></div>
          <ArrowLeftRight size={21} />
        </div>
        <div className="workspace-compare-fields">
          <label><span>First paper</span><select value={compareFirstId} onChange={(event) => { setCompareFirstId(event.target.value); setUploadedComparison(null); }} disabled={uploaded.length < 1}>
            {uploaded.length === 0 ? <option value="">No uploaded papers</option> : uploaded.map((paper) => <option key={recordId(paper)} value={recordId(paper)}>{getPaperTitle(paper)}</option>)}
          </select></label>
          <label><span>Second paper</span><select value={compareSecondId} onChange={(event) => { setCompareSecondId(event.target.value); setUploadedComparison(null); }} disabled={uploaded.length < 2}>
            {uploaded.length < 2 ? <option value="">Upload another paper</option> : uploaded.map((paper) => <option key={recordId(paper)} value={recordId(paper)}>{getPaperTitle(paper)}</option>)}
          </select></label>
          <button type="button" className="primary-button workspace-compare-button" onClick={() => void handleCompareUploadedPapers()} disabled={uploaded.length < 2 || !compareFirstId || !compareSecondId || compareFirstId === compareSecondId || comparingUploadedPapers}>
            {comparingUploadedPapers ? <Loader2 size={17} className="spin" /> : <ArrowLeftRight size={17} />}
            {comparingUploadedPapers ? "Loading investigations…" : "Compare papers"}
          </button>
        </div>
        {uploaded.length < 2 && <p className="workspace-compare-hint">Upload at least two papers to enable comparison.</p>}
      </section>
    );
  }

  async function handleStart(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanTopic = topic.trim();
    if (cleanTopic.length < 3) return setError("Research topic must contain at least 3 characters.");
    if (cleanTopic.length > 200) return setError("Research topic must not exceed 200 characters.");
    if (sources.length === 0) return setError("Select at least one research source.");
    if (resultsPerSource < 1 || resultsPerSource > 20) return setError("Results per source must be between 1 and 20.");
    if (papersToAnalyse < 1 || papersToAnalyse > 12) return setError("Papers to analyse must be between 1 and 12.");

    setSubmitting(true);
    setError("");
    setNotice("");
    setRunId(null);
    setRunDetail({});
    setEvents([]);
    setRetrievedPapers([]);
    setSelectedPaper(null);

    try {
      const response = await startAgentRun({
        topic: cleanTopic,
        sources,
        max_results_per_source: resultsPerSource,
        max_papers_to_analyze: papersToAnalyse,
      });
      const newRunId = getRunId(response);
      setRunDetail(response);
      if (!newRunId) {
        setError("The request was accepted, but the backend response did not contain a run ID. Check your saved research history.");
        return;
      }
      setRunId(newRunId);
      const initialPapers = getRunPapers(response);
      if (initialPapers.length > 0) setRetrievedPapers(initialPapers);
      const initialEvents = getRunEvents(response);
      if (initialEvents.length > 0) setEvents(initialEvents);
      setNotice("Your research investigation has been submitted.");
      window.setTimeout(() => document.getElementById("live-research")?.scrollIntoView({ behavior: "smooth", block: "start" }), 150);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start research.");
    } finally {
      setSubmitting(false);
    }
  }

  useEffect(() => {
    if (!runId) return;
    let alive = true;
    let busy = false;
    let completionNotified = false;
    const poll = async () => {
      if (!alive || busy) return;
      busy = true;
      try {
        const [detailResult, eventsResult] = await Promise.allSettled([getRunDetail(runId), getRunEventHistory(runId)]);
        if (!alive) return;
        const detailData: AnyRecord | null = detailResult.status === "fulfilled" ? detailResult.value : null;
        if (detailData) {
          setRunDetail(detailData);
          const papers = getRunPapers(detailData);
          if (papers.length > 0) setRetrievedPapers(papers);
          if (isTerminalStatus(getRunStatus(detailData)) && !completionNotified) {
            completionNotified = true;
            invalidateApiCache();
            window.dispatchEvent(new Event("scholarflow:research-updated"));
            void loadLibrary();
          }
        }
        if (eventsResult.status === "fulfilled") {
          const receivedEvents = getRunEvents(eventsResult.value);
          if (receivedEvents.length > 0) setEvents(receivedEvents);
          else if (detailData) setEvents(getRunEvents(detailData));
        } else if (detailData) setEvents(getRunEvents(detailData));
      } catch (err) {
        console.error("Research polling error:", err);
      } finally {
        busy = false;
      }
    };
    void poll();
    const interval = window.setInterval(() => void poll(), 2500);
    return () => {
      alive = false;
      window.clearInterval(interval);
    };
  }, [runId]);

  async function handleCancel() {
    if (!runId) return;
    setCancelling(true);
    setError("");
    try {
      await cancelAgentRun(runId);
      setNotice("Cancellation requested. The agent will stop at its next safe checkpoint.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not cancel research.");
    } finally {
      setCancelling(false);
    }
  }

  const latestEvents = [...events].reverse().slice(0, 12);
  function getStageInfo(stageId: string) {
    const related = events.filter((event) => eventStage(event) === stageId).slice(-1)[0];
    if (!related) return { status: "pending", message: "Waiting for this stage." };
    return { status: statusClass(eventStatus(related)), message: eventMessage(related) };
  }

  function renderWorkspace() {
    return (
      <>
        <div className="research-workspace-stack">
          <UploadPaper onUploaded={(document) => void handleUploadCompleted(document)} />
          {renderWorkspacePaperHub()}
          {renderInvestigationResult()}
          {renderUploadedCompareControls()}
          {renderUploadedComparison()}
          <UploadedDiscoveredComparison />
        </div>
        <section className="research-hero-card">
          <div className="eyebrow"><Sparkles size={14} /> AUTONOMOUS RESEARCH</div>
          <h2>What would you like to investigate?</h2>
          <p>Discover academic research, analyse available abstracts and prepare evidence-bounded research briefs with ScholarFlow AI.</p>

          <form className="research-form" onSubmit={handleStart}>
            <label htmlFor="research-topic">Research topic</label>
            <textarea id="research-topic" value={topic} onChange={(event) => setTopic(event.target.value.slice(0, 200))} placeholder="Example: Explainable AI for deepfake detection..." rows={4} maxLength={200} disabled={activeRun || submitting} />
            <div className="topic-character-row">
              <span>Use a focused academic research question.</span>
              <span className={topic.length >= 190 ? "character-counter near-limit" : "character-counter"}>{topic.length}/200</span>
            </div>

            <div className="research-controls-editorial">
              <div>
                <div className="research-control-heading">
                  <label>Choose literature sources</label>
                  <span>Select one or both sources to search for academic papers.</span>
                </div>
                <div className="research-source-grid">
                  <label className={`research-source-card ${sources.includes("openalex") ? "selected" : ""}`}>
                    <input type="checkbox" checked={sources.includes("openalex")} onChange={() => toggleSource("openalex")} disabled={activeRun || submitting} />
                    <span className="research-source-mark">OA</span>
                    <span className="research-source-copy"><strong>OpenAlex</strong><small>Search a broad collection of academic literature.</small></span>
                    <span className="research-source-check">{sources.includes("openalex") ? "✓" : ""}</span>
                  </label>
                  <label className={`research-source-card ${sources.includes("arxiv") ? "selected" : ""}`}>
                    <input type="checkbox" checked={sources.includes("arxiv")} onChange={() => toggleSource("arxiv")} disabled={activeRun || submitting} />
                    <span className="research-source-mark arxiv-mark">arXiv</span>
                    <span className="research-source-copy"><strong>arXiv</strong><small>Search research preprints in science and technology.</small></span>
                    <span className="research-source-check">{sources.includes("arxiv") ? "✓" : ""}</span>
                  </label>
                </div>
              </div>

              <div className="research-count-grid">
                <fieldset className="research-count-card" disabled={activeRun || submitting}>
                  <legend>Papers to find per source</legend>
                  <p>Choose how many results to retrieve from each source.</p>
                  <div className="research-count-options">
                    {[3, 5, 8, 10, 15, 20].map((number) => (
                      <label key={number} className={`research-count-option ${resultsPerSource === number ? "selected" : ""}`}>
                        <input type="radio" name="resultsPerSource" value={number} checked={resultsPerSource === number} onChange={() => setResultsPerSource(number)} />
                        <span>{number}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
                <fieldset className="research-count-card" disabled={activeRun || submitting}>
                  <legend>Papers to review</legend>
                  <p>Choose how many retrieved papers ScholarFlow should analyse.</p>
                  <div className="research-count-options">
                    {[1, 3, 5, 8, 10, 12].map((number) => (
                      <label key={number} className={`research-count-option ${papersToAnalyse === number ? "selected" : ""}`}>
                        <input type="radio" name="papersToAnalyse" value={number} checked={papersToAnalyse === number} onChange={() => setPapersToAnalyse(number)} />
                        <span>{number}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              </div>
            </div>

            <div className="research-submit-row">
              <button type="submit" className="primary-button research-start-button" disabled={submitting || activeRun}>
                {submitting ? <Loader2 size={18} className="spin" /> : <Sparkles size={18} />}
                {submitting ? "Submitting…" : "Start autonomous research"}
                <ArrowRight size={18} />
              </button>
              {activeRun && (
                <button type="button" className="danger-button" onClick={handleCancel} disabled={cancelling}>
                  {cancelling ? <Loader2 size={16} className="spin" /> : <Pause size={16} />}
                  Request cancellation
                </button>
              )}
            </div>
          </form>
        </section>

        {(error || notice) && <div className={error ? "inline-alert" : "inline-notice"}>{error || notice}</div>}

        {runId && (
          <section className="panel live-research-panel" id="live-research">
            <div className="panel-heading live-panel-heading">
              <div>
                <div className="eyebrow"><span className="status-pulse" /> RESEARCH IN PROGRESS</div>
                <h3>Research investigation</h3>
                <p className="panel-subtitle">{runDetail.topic || runDetail.run?.topic || topic}</p>
              </div>
              <span className={`status-badge ${statusClass(runStatus)}`}>{runStatus === "unknown" ? "Loading status" : runStatus}</span>
            </div>

            <div className="live-progress-section">
              <div className="progress-label-row"><span>Research workflow</span><strong>{progress}%</strong></div>
              <div className="progress-track"><div className="progress-fill" style={{ width: `${progress}%` }} /></div>
            </div>

            <div className="live-stats-grid">
              <div className="live-stat"><BookOpen size={19} /><strong>{discoveredCount}</strong><span>Discovered</span></div>
              <div className="live-stat"><Sparkles size={19} /><strong>{newCount}</strong><span>New records</span></div>
              <div className="live-stat"><CheckCircle2 size={19} /><strong>{analysedCount}</strong><span>Analysed</span></div>
              <div className="live-stat"><Activity size={19} /><strong>{events.length}</strong><span>Events</span></div>
            </div>

            <div className="live-content-grid">
              <section className="live-timeline-section">
                <div className="panel-heading compact-heading"><div><span className="eyebrow">RESEARCH JOURNEY</span><h3>Execution timeline</h3></div><span className="small-live-text">Auto-refresh · 2.5s</span></div>
                <div className="execution-timeline">
                  {stages.map((stage, index) => {
                    const info = getStageInfo(stage.id);
                    return (
                      <div className={`timeline-item ${info.status}`} key={stage.id}>
                        <div className="timeline-marker">
                          {info.status === "completed" ? <Check size={14} /> : info.status === "failed" ? <X size={14} /> : info.status === "running" ? <Loader2 size={14} className="spin" /> : <span>{index + 1}</span>}
                        </div>
                        <div className="timeline-content">
                          <div className="timeline-title-row"><strong>{stage.label}</strong><span className={`mini-status ${info.status}`}>{info.status}</span></div>
                          <p>{info.message || stage.description}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              <section className="live-events-section">
                <div className="panel-heading compact-heading"><div><span className="eyebrow">LATEST UPDATES</span><h3>Research updates</h3></div></div>
                {latestEvents.length === 0 ? (
                  <div className="empty-state compact-empty"><Loader2 size={23} className="spin" /><strong>Waiting for agent events</strong><span>Execution messages will appear here.</span></div>
                ) : (
                  <div className="event-list">
                    {latestEvents.map((event, index) => (
                      <div className="event-item" key={event.id ?? index}>
                        <span className={`event-dot ${statusClass(eventStatus(event))}`} />
                        <div><strong>{eventStage(event) || "Agent"} · {event.status || event.event_type || "update"}</strong><p>{eventMessage(event)}</p><time>{formatDate(event.created_at || event.timestamp || event.time)}</time></div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>

            <section className="retrieved-section">
              <div className="panel-heading compact-heading">
                <div><span className="eyebrow">LITERATURE DISCOVERY</span><h3>Retrieved academic papers</h3><p className="panel-subtitle">Actual academic records returned by the backend.</p></div>
                <span className="count-chip">{retrievedPapers.length} displayed</span>
              </div>
              {retrievedPapers.length === 0 ? (
                <div className="empty-state retrieved-empty">
                  {activeRun ? <><Loader2 size={25} className="spin" /><strong>Waiting for retrieved papers…</strong><span>ScholarFlow is checking the discovery results.</span></> : <><BookOpen size={25} /><strong>No paper records in this run response</strong><span>Open the library to view saved academic records.</span><button type="button" className="text-button" onClick={() => changeTab("library")}>Open library <ArrowRight size={15} /></button></>}
                </div>
              ) : (
                <div className="retrieved-paper-list">
                  {retrievedPapers.map((paper, index) => {
                    const url = getPaperUrl(paper);
                    return (
                      <article className="retrieved-paper-card" key={recordId(paper) || index}>
                        <div className="retrieved-paper-index">{String(index + 1).padStart(2, "0")}</div>
                        <div className="retrieved-paper-main">
                          <div className="paper-card-top"><span className="source-chip">{getPaperSource(paper)}</span>{paper.is_new && <span className="new-chip">NEW RECORD</span>}</div>
                          <h4>{getPaperTitle(paper)}</h4>
                          <p className="paper-authors">{getPaperAuthors(paper)}</p>
                          <p className="paper-abstract">{getPaperAbstract(paper)}</p>
                          <div className="paper-meta-row"><span>{paperDate(paper)}</span>{paper.doi && <span>DOI: {paper.doi}</span>}</div>
                        </div>
                        <div className="paper-card-actions">
                          <button type="button" className="icon-button" title="View abstract" onClick={() => setSelectedPaper(paper)}><FileText size={18} /></button>
                          {url && <a className="icon-button" href={url} target="_blank" rel="noreferrer" aria-label="Open source paper"><ExternalLink size={18} /></a>}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          </section>
        )}
      </>
    );
  }

  function renderLibrary() {
    return (
      <section className="panel library-page-panel">
        <div className="panel-heading">
          <div><span className="eyebrow">KNOWLEDGE COLLECTION</span><h2>Your research library</h2><p className="panel-subtitle">Academic records saved by your research runs.</p></div>
          <button type="button" className="secondary-button" onClick={() => { invalidateApiCache("/api/v1/papers"); void loadLibrary(); }} disabled={loadingLibrary}><Activity size={16} /> Refresh</button>
        </div>

        {(error || notice) && <div className={error ? "inline-alert" : "inline-notice"}>{error || notice}</div>}
        {loadingLibrary ? (
          <div className="empty-state"><Loader2 size={25} className="spin" /> Loading your library…</div>
        ) : library.length === 0 ? (
          <div className="empty-state"><BookOpen size={30} /><strong>No saved papers yet</strong><span>Start an investigation to build your research library.</span><button type="button" className="primary-button" onClick={() => changeTab("workspace")}>Start research <ArrowRight size={16} /></button></div>
        ) : (
          <div className="paper-library-grid">
            {library.map((paper, index) => {
              const url = getPaperUrl(paper);
              const id = recordId(paper);
              const isDeleting = deletingPaperId === id;
              return (
                <article className="library-paper-card" key={id || index}>
                  <div className="paper-card-top"><span className="source-chip">{getPaperSource(paper)}</span><BookOpen size={18} /></div>
                  <h3>{getPaperTitle(paper)}</h3>
                  <p>{getPaperAbstract(paper)}</p>
                  <div className="library-paper-footer"><span>{paperDate(paper)}</span>{url ? <a href={url} target="_blank" rel="noreferrer">Read source <ExternalLink size={13} /></a> : <button type="button" onClick={() => setSelectedPaper(paper)}>View details</button>}</div>
                  <div className="library-paper-management">
                    {isUploadedPaper(paper) && hiddenWorkspacePaperIds.has(id) && (
                      <button
                        type="button"
                        className="secondary-button"
                        onClick={() => handleRestoreToWorkspace(paper)}
                      >
                        Restore to Workspace
                      </button>
                    )}
                    <button
                      type="button"
                      className="secondary-button library-compare-button"
                      onClick={() => {
                        window.localStorage.setItem("scholarflow_pending_comparison_paper_id", id);
                        onNavigate("evidence");
                      }}
                      disabled={!id}
                    >
                      <Activity size={15} /> Compare
                    </button>
                    <button type="button" className="danger-button library-delete-button" onClick={() => void handleRemoveFromLibrary(paper)} disabled={!id || isDeleting}>
                      {isDeleting ? <Loader2 size={15} className="spin" /> : <Trash2 size={15} />}
                      {isDeleting ? "Removing…" : "Remove from library"}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    );
  }

  function renderReports() {
    return (
      <section className="panel reports-page-panel">
        <div className="panel-heading">
          <div><span className="eyebrow">RESEARCH ARCHIVE</span><h2>Research reports</h2><p className="panel-subtitle">Review your previous autonomous research executions.</p></div>
          <button type="button" className="secondary-button" onClick={() => void loadReports()}><Activity size={16} /> Refresh</button>
        </div>
        {error && <div className="inline-alert">{error}</div>}
        {reports.length === 0 ? (
          <div className="empty-state"><FileText size={30} /><strong>No reports found</strong><span>Research run records will appear here.</span></div>
        ) : (
          <div className="report-list">
            {reports.map((report, index) => (
              <article className="report-row" key={report.id ?? report.run_id ?? index}>
                <div className="report-icon"><FileText size={21} /></div>
                <div className="report-main"><strong>{report.topic || report.research_topic || "Research investigation"}</strong><span>{formatDate(report.created_at || report.started_at)}</span></div>
                <span className={`status-badge ${statusClass(String(report.status || ""))}`}>{report.status || "Unknown"}</span>
                <button type="button" className="icon-button" onClick={() => onNavigate("reports")} title="View research report details"><ArrowRight size={17} /></button>
              </article>
            ))}
          </div>
        )}
      </section>
    );
  }

  return (
    <div className="research-page">
      <div className="research-page-heading"><div><div className="eyebrow">LITERATURE DISCOVERY</div><h1>Explore literature</h1><p>Find academic papers, review abstracts and explore research from OpenAlex and arXiv.</p></div></div>
      <div className="research-tabs">
        <button type="button" className={tab === "workspace" ? "research-tab active" : "research-tab"} onClick={() => changeTab("workspace")}><Search size={17} /> Workspace</button>
        <button type="button" className={tab === "library" ? "research-tab active" : "research-tab"} onClick={() => changeTab("library")}><BookOpen size={17} /> Library</button>
        <button type="button" className={tab === "reports" ? "research-tab active" : "research-tab"} onClick={() => changeTab("reports")}><FileText size={17} /> Reports</button>
      </div>
      {tab === "workspace" && renderWorkspace()}
      {tab === "library" && renderLibrary()}
      {tab === "reports" && renderReports()}

      {selectedPaper && (
        <div className="modal-backdrop" onClick={() => setSelectedPaper(null)}>
          <div className="paper-modal" onClick={(event) => event.stopPropagation()}>
            <div className="panel-heading"><span className="source-chip">{getPaperSource(selectedPaper)}</span><button type="button" className="icon-button" onClick={() => setSelectedPaper(null)} aria-label="Close paper details"><X size={20} /></button></div>
            <h2>{getPaperTitle(selectedPaper)}</h2>
            <p className="paper-authors">{getPaperAuthors(selectedPaper)}</p>
            <div className="modal-abstract"><span className="eyebrow">AVAILABLE ABSTRACT</span><p>{getPaperAbstract(selectedPaper)}</p></div>
            <p className="paper-modal-date">{paperDate(selectedPaper)}</p>
            {getPaperUrl(selectedPaper) && <a className="primary-button" href={getPaperUrl(selectedPaper)!} target="_blank" rel="noreferrer">Open source <ExternalLink size={16} /></a>}
          </div>
        </div>
      )}
    </div>
  );
}
