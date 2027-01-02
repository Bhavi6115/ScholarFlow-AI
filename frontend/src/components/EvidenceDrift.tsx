"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowLeftRight,
  BookOpen,
  ChevronRight,
  Clock3,
  ExternalLink,
  Loader2,
  RefreshCw,
  Save,
  Trash2,
} from "lucide-react";
import "./EvidenceDrift.css";

import {
  asRecords,
  invalidateApiCache,
  formatDate,
  getPaperAbstract,
  getPaperAuthors,
  getPaperLibrary,
  getPaperSource,
  getPaperTitle,
  getPaperUrl,
  getRunDetail,
  getRunHistory,
  getRunId,
  getRunPapers,
  getSavedComparisons,
  savePaperComparison,
  deleteSavedComparison,
  deletePaperAnalysis,
} from "@/lib/api";

type AnyRecord = Record<string, any>;

type PaperAnalysis = {
  paperId: string;
  paper: AnyRecord;
  analysis: AnyRecord;
  runTopic: string;
  analyzedAt: string;
};

type FailedAnalysis = {
  paperId: string;
  title: string;
  status: string;
  message: string;
  updatedAt: string;
  timestamp: number;
};

type SavedComparison = {
  id: string;
  title: string;
  savedAt: string;
  left: PaperAnalysis;
  right: PaperAnalysis;
};

const PENDING_COMPARE_KEY = "scholarflow_pending_comparison_paper_id";
const PENDING_SAVED_COMPARISON_KEY = "scholarflow_pending_saved_comparison_id";

const comparisonSections = [
  { key: "summary", label: "Research summary", aliases: ["summary", "executive_summary", "overview", "abstract_summary", "paper_summary"] },
  { key: "key_findings", label: "Key findings", aliases: ["key_findings", "findings", "main_findings", "results", "contributions"] },
  { key: "methodology", label: "Methodology", aliases: ["methodology", "methods", "approach", "research_method"] },
  { key: "research_gaps", label: "Research gaps", aliases: ["research_gaps", "gaps", "identified_gaps", "future_work", "open_questions"] },
  { key: "limitations", label: "Limitations", aliases: ["limitations", "weaknesses", "constraints", "threats_to_validity"] },
  { key: "evidence", label: "Evidence and support", aliases: ["evidence", "supporting_evidence", "source_evidence", "citations", "evidence_summary"] },
];

function getPaperId(value: AnyRecord): string {
  const id = value.paper_id ?? value.paperId ?? value.id ?? value.external_id ?? value.doi ?? value.openalex_id ?? value.arxiv_id;
  return id == null ? "" : String(id);
}

function getAnalysisList(detail: AnyRecord): AnyRecord[] {
  const candidates = [
    detail?.analyses,
    detail?.run?.analyses,
    detail?.data?.analyses,
    detail?.result?.analyses,
  ];
  for (const candidate of candidates) {
    if (Array.isArray(candidate)) return candidate.filter((item) => item && typeof item === "object");
  }
  return [];
}

function analysisStatus(value: AnyRecord): string {
  const source = unwrapAnalysis(value);
  return String(
    value.status ?? value.analysis_status ?? value.state ?? value.result_status ?? source.status ?? "completed"
  ).toLowerCase().replace(/[\s-]+/g, "_");
}

function isFailedAnalysisStatus(status: string): boolean {
  return status.includes("fail") || status.includes("error") || status.includes("exception");
}

function analysisFailureMessage(value: AnyRecord): string {
  const source = unwrapAnalysis(value);
  const message =
    value.error_message ?? value.failure_reason ?? value.error ?? value.detail ??
    source.error_message ?? source.failure_reason ?? source.error ?? source.detail ??
    value.message ?? source.message;
  if (typeof message === "string" && message.trim()) return message.trim();
  if (message && typeof message === "object") return displayValue(message);
  return "This paper's analysis did not complete successfully.";
}

function timestampValue(value: AnyRecord): number {
  const raw = value.analyzed_at ?? value.analysis_date ?? value.created_at ?? value.updated_at ?? value.timestamp;
  const parsed = raw ? new Date(raw).getTime() : 0;
  return Number.isFinite(parsed) ? parsed : 0;
}

function unwrapAnalysis(analysis: AnyRecord): AnyRecord {
  const nested = analysis.analysis ?? analysis.result ?? analysis.output ?? analysis.content;
  return nested && typeof nested === "object" && !Array.isArray(nested) ? nested : analysis;
}

function displayValue(value: unknown): string {
  if (value == null || value === "") return "Not included in this analysis.";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) {
    return value.map((item) => {
      if (typeof item === "string" || typeof item === "number") return `• ${item}`;
      if (item && typeof item === "object") {
        const record = item as AnyRecord;
        return `• ${record.title || record.claim || record.text || record.description || JSON.stringify(record)}`;
      }
      return `• ${String(item)}`;
    }).join("\n");
  }
  return JSON.stringify(value, null, 2);
}

function findAnalysisField(analysis: AnyRecord, aliases: string[]): unknown {
  const source = unwrapAnalysis(analysis);
  for (const alias of aliases) {
    if (source[alias] !== undefined && source[alias] !== null && source[alias] !== "") return source[alias];
  }
  // Some analysis payloads wrap the useful fields under a `sections` object.
  if (source.sections && typeof source.sections === "object") {
    for (const alias of aliases) {
      if (source.sections[alias] !== undefined && source.sections[alias] !== null && source.sections[alias] !== "") return source.sections[alias];
    }
  }
  return undefined;
}


function paperLabel(item: PaperAnalysis): string {
  return getPaperTitle(item.paper) || "Untitled paper";
}

function compactPaper(item: PaperAnalysis): string {
  const source = getPaperSource(item.paper);
  const date = item.paper?.publication_year || item.paper?.published_date || item.paper?.publication_date;
  return [source, date].filter(Boolean).join(" · ");
}

export default function EvidenceDrift() {
  const [analysedPapers, setAnalysedPapers] = useState<PaperAnalysis[]>([]);
  const [failedAnalyses, setFailedAnalyses] = useState<FailedAnalysis[]>([]);
  const [leftId, setLeftId] = useState("");
  const [rightId, setRightId] = useState("");
  const [savedComparisons, setSavedComparisons] = useState<SavedComparison[]>([]);
  const [activeSavedId, setActiveSavedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [deletingAnalysisId, setDeletingAnalysisId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadAnalyses = useCallback(async (showSpinner = true) => {
    if (showSpinner) setLoading(true);
    setError("");
    try {
      const historyResponse = await getRunHistory(50);
      const runs = asRecords(historyResponse, ["runs", "items", "results", "data"]);
      const runIds = [
  ...new Set(
    runs
      .map((run) => getRunId(run))
      .filter((id): id is string => typeof id === "string" && id.length > 0)
  ),
].slice(0, 35);
      const details = await Promise.allSettled(runIds.map((id) => getRunDetail(id)));
      const libraryResponse = await getPaperLibrary(200, 0).catch(() => null);
      const libraryPapers = libraryResponse ? asRecords(libraryResponse, ["papers", "items", "results", "data"]) : [];
      const allEntries: PaperAnalysis[] = [];
      const failedEntries: FailedAnalysis[] = [];

      details.forEach((result, index) => {
        if (result.status !== "fulfilled") return;
        const detail = result.value as AnyRecord;
        const run = detail.run || runs.find((item) => getRunId(item) === runIds[index]) || {};
        const runPapers = getRunPapers(detail);
        const paperById = new Map<string, AnyRecord>();
        [...runPapers, ...libraryPapers].forEach((paper) => {
          const id = getPaperId(paper);
          if (id) paperById.set(id, paper);
        });

        getAnalysisList(detail).forEach((analysis) => {
          const paperId = getPaperId(analysis);
          if (!paperId) return;
          const paper = paperById.get(paperId);
          const status = analysisStatus(analysis);
          const updatedAt = String(analysis.analyzed_at || analysis.created_at || analysis.updated_at || "");

          if (isFailedAnalysisStatus(status)) {
            failedEntries.push({
              paperId,
              title: paper ? getPaperTitle(paper) : String(analysis.paper_title || analysis.title || "Untitled paper"),
              status,
              message: analysisFailureMessage(analysis),
              updatedAt,
              timestamp: timestampValue(analysis),
            });
            return;
          }

          // In-progress or queued analyses must not appear as ready-to-compare.
          if (["pending", "queued", "running", "processing", "in_progress", "started"].includes(status)) return;
          if (!paper) return;

          allEntries.push({
            paperId,
            paper,
            analysis,
            runTopic: String(run.topic || detail.topic || ""),
            analyzedAt: updatedAt,
          });
        });
      });

      // Keep the most recent analysis per paper. The backend stores one current
      // analysis per paper, but this also protects the UI from duplicate run joins.
      const latestByPaper = new Map<string, PaperAnalysis>();
      allEntries.forEach((entry) => {
        const current = latestByPaper.get(entry.paperId);
        if (!current || timestampValue(entry.analysis) >= timestampValue(current.analysis)) {
          latestByPaper.set(entry.paperId, entry);
        }
      });
      const sorted = [...latestByPaper.values()].sort((a, b) => timestampValue(b.analysis) - timestampValue(a.analysis));
      const latestFailures = new Map<string, FailedAnalysis>();
      failedEntries.forEach((entry) => {
        const current = latestFailures.get(entry.paperId);
        if (!current || entry.timestamp >= current.timestamp) latestFailures.set(entry.paperId, entry);
      });
      const readyById = new Map<string, number>(sorted.map((entry) => [entry.paperId, timestampValue(entry.analysis)] as const));
      const visibleFailures = [...latestFailures.values()]
        .filter((entry) => !readyById.has(entry.paperId) || entry.timestamp > (readyById.get(entry.paperId) || 0))
        .sort((a, b) => b.timestamp - a.timestamp);
      setAnalysedPapers(sorted);
      setFailedAnalyses(visibleFailures);

      // A Compare action from Research Library passes the selected paper here.
      const pendingPaperId = typeof window !== "undefined"
        ? window.localStorage.getItem(PENDING_COMPARE_KEY) || ""
        : "";
      const pendingExists = Boolean(pendingPaperId && sorted.some((item) => item.paperId === pendingPaperId));
      const firstId = pendingExists ? pendingPaperId : sorted[0]?.paperId || "";
      const secondId = sorted.find((item) => item.paperId !== firstId)?.paperId || "";
      setLeftId((current) => pendingExists ? firstId : (sorted.some((item) => item.paperId === current) ? current : firstId));
      setRightId((current) => sorted.some((item) => item.paperId === current) && current !== firstId ? current : secondId);
      if (pendingExists) setActiveSavedId(null);
      if (pendingExists && typeof window !== "undefined") window.localStorage.removeItem(PENDING_COMPARE_KEY);

      // Saved comparisons are loaded from the backend so they persist across devices/sessions.
      const savedResponse = await getSavedComparisons(50);
      const readyIds = new Set(sorted.map((item) => item.paperId));
      const mapped: SavedComparison[] = savedResponse
        .filter((item) => readyIds.has(String(item.first_paper_id)) && readyIds.has(String(item.second_paper_id)))
        .map((item) => ({
          id: String(item.id),
          title: item.title || "Saved paper comparison",
          savedAt: item.created_at,
          left: {
            paperId: String(item.first_paper_id),
            paper: item.first_paper || {},
            analysis: item.first_analysis || {},
            runTopic: "",
            analyzedAt: String(item.first_analysis?.analyzed_at || item.first_analysis?.created_at || ""),
          },
          right: {
            paperId: String(item.second_paper_id),
            paper: item.second_paper || {},
            analysis: item.second_analysis || {},
            runTopic: "",
            analyzedAt: String(item.second_analysis?.analyzed_at || item.second_analysis?.created_at || ""),
          },
        }));
      setSavedComparisons(mapped);

      // The dashboard Evidence Notebook can deep-link to a specific saved
      // comparison without exposing internal research-run identifiers.
      const pendingSavedId = typeof window !== "undefined"
        ? window.localStorage.getItem(PENDING_SAVED_COMPARISON_KEY) || ""
        : "";
      const pendingSaved = pendingSavedId
        ? mapped.find((item) => item.id === pendingSavedId)
        : undefined;
      if (pendingSaved) {
        setActiveSavedId(pendingSaved.id);
        setLeftId(pendingSaved.left.paperId);
        setRightId(pendingSaved.right.paperId);
      }
      if (pendingSavedId && typeof window !== "undefined") {
        window.localStorage.removeItem(PENDING_SAVED_COMPARISON_KEY);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load analysed papers.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const handleResearchUpdated = () => {
      invalidateApiCache();
      void loadAnalyses(false);
    };

    window.addEventListener("scholarflow:research-updated", handleResearchUpdated);
    void loadAnalyses();

    return () => {
      window.removeEventListener("scholarflow:research-updated", handleResearchUpdated);
    };
  }, [loadAnalyses]);

  const leftPaper = useMemo(() => analysedPapers.find((item) => item.paperId === leftId) || null, [analysedPapers, leftId]);
  const rightPaper = useMemo(() => analysedPapers.find((item) => item.paperId === rightId) || null, [analysedPapers, rightId]);
  const activeSaved = useMemo(() => savedComparisons.find((item) => item.id === activeSavedId) || null, [savedComparisons, activeSavedId]);

  const shownLeft = activeSaved ? activeSaved.left : leftPaper;
  const shownRight = activeSaved ? activeSaved.right : rightPaper;

  async function handleSaveComparison() {
    if (!leftPaper || !rightPaper || leftPaper.paperId === rightPaper.paperId) return;
    const firstId = Number(leftPaper.paperId);
    const secondId = Number(rightPaper.paperId);
    if (!Number.isInteger(firstId) || !Number.isInteger(secondId)) {
      setError("These paper records do not have valid library IDs, so the comparison cannot be saved.");
      return;
    }
    setError("");
    setNotice("");
    try {
      const saved = await savePaperComparison({
        first_paper_id: firstId,
        second_paper_id: secondId,
        title: `${paperLabel(leftPaper)} vs ${paperLabel(rightPaper)}`,
      });
      const comparison: SavedComparison = {
        id: String(saved.id),
        title: saved.title || `${paperLabel(leftPaper)} vs ${paperLabel(rightPaper)}`,
        savedAt: saved.created_at || new Date().toISOString(),
        left: { paperId: String(saved.first_paper_id), paper: saved.first_paper || leftPaper.paper, analysis: saved.first_analysis || leftPaper.analysis, runTopic: leftPaper.runTopic, analyzedAt: leftPaper.analyzedAt },
        right: { paperId: String(saved.second_paper_id), paper: saved.second_paper || rightPaper.paper, analysis: saved.second_analysis || rightPaper.analysis, runTopic: rightPaper.runTopic, analyzedAt: rightPaper.analyzedAt },
      };
      setSavedComparisons((current) => [comparison, ...current.filter((item) => item.id !== comparison.id)]);
      setActiveSavedId(comparison.id);
      setNotice("Comparison saved to your workspace. You can reopen it later.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save this comparison.");
    }
  }

  function handleOpenSaved(comparison: SavedComparison) {
    setActiveSavedId(comparison.id);
    setLeftId(comparison.left.paperId);
    setRightId(comparison.right.paperId);
    setNotice("Saved comparison opened.");
    setError("");
  }

  async function handleDeleteSaved(id: string) {
    setError("");
    try {
      await deleteSavedComparison(Number(id));
      setSavedComparisons((current) => current.filter((item) => item.id !== id));
      if (activeSavedId === id) setActiveSavedId(null);
      setNotice("Saved comparison deleted.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete this comparison.");
    }
  }

  async function handleDeleteFailedAnalysis(item: FailedAnalysis) {
    const confirmed = window.confirm(`Delete the failed analysis for "${item.title}"? The paper will stay in your Library.`);
    if (!confirmed) return;
    const paperId = Number(item.paperId);
    if (!Number.isInteger(paperId)) {
      setError("This analysis does not have a valid library ID, so it cannot be deleted safely.");
      return;
    }
    setDeletingAnalysisId(item.paperId);
    setError("");
    setNotice("");
    try {
      await deletePaperAnalysis(paperId);
      setFailedAnalyses((current) => current.filter((entry) => entry.paperId !== item.paperId));
      setSavedComparisons((current) => current.filter((comparison) =>
        comparison.left.paperId !== item.paperId && comparison.right.paperId !== item.paperId
      ));
      if (activeSaved && (activeSaved.left.paperId === item.paperId || activeSaved.right.paperId === item.paperId)) setActiveSavedId(null);
      setLeftId((current) => current === item.paperId ? "" : current);
      setRightId((current) => current === item.paperId ? "" : current);
      setNotice("Failed analysis deleted. The paper remains in your research library.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete this failed analysis.");
    } finally {
      setDeletingAnalysisId(null);
    }
  }

  function renderAnalysisSection(item: PaperAnalysis, section: typeof comparisonSections[number]) {
    const value = findAnalysisField(item.analysis, section.aliases);
    return <p className="evidence-comparison-value">{displayValue(value)}</p>;
  }

  return (
    <div className="evidence-page">
      <div className="research-page-heading">
        <div>
          <div className="eyebrow">PAPER EVIDENCE WORKSPACE</div>
          <h1>Compare research evidence</h1>
          <p>Compare two completed paper analyses. Research-run identifiers stay out of your comparison workspace.</p>
        </div>
        <button type="button" className="secondary-button" onClick={() => { setRefreshing(true); void loadAnalyses(false); }} disabled={refreshing || loading}>
          {refreshing ? <Loader2 size={16} className="spin" /> : <RefreshCw size={16} />} Refresh
        </button>
      </div>

      {(error || notice) && <div className={error ? "inline-alert" : "inline-notice"}>{error || notice}</div>}

      <section className="panel evidence-selection-panel">
        <div className="panel-heading">
          <div><span className="eyebrow">SELECT PAPERS</span><h2>Build a comparison</h2><p className="panel-subtitle">Only papers with a saved analysis appear here.</p></div>
          <span className="count-chip">{analysedPapers.length} analysed</span>
        </div>

        {loading ? (
          <div className="empty-state"><Loader2 size={25} className="spin" /><strong>Loading analysed papers…</strong><span>Collecting your saved research analyses.</span></div>
        ) : analysedPapers.length < 2 ? (
          <div className="empty-state"><BookOpen size={28} /><strong>At least two analysed papers are needed</strong><span>Run research and analyse another paper to create a side-by-side comparison.</span></div>
        ) : (
          <>
            <div className="evidence-paper-select-grid">
              <label className="evidence-select-card">
                <span className="eyebrow">PAPER 1</span>
                <select value={leftId} onChange={(event) => { setLeftId(event.target.value); setActiveSavedId(null); }}>
                  {analysedPapers.map((item) => <option key={item.paperId} value={item.paperId}>{paperLabel(item)}</option>)}
                </select>
                {leftPaper && <small>{compactPaper(leftPaper)}</small>}
              </label>
              <div className="evidence-versus"><ArrowLeftRight size={19} /><span>COMPARE</span></div>
              <label className="evidence-select-card">
                <span className="eyebrow">PAPER 2</span>
                <select value={rightId} onChange={(event) => { setRightId(event.target.value); setActiveSavedId(null); }}>
                  {analysedPapers.map((item) => <option key={item.paperId} value={item.paperId} disabled={item.paperId === leftId}>{paperLabel(item)}</option>)}
                </select>
                {rightPaper && <small>{compactPaper(rightPaper)}</small>}
              </label>
            </div>
            <div className="evidence-selection-actions">
              <button type="button" className="primary-button" onClick={handleSaveComparison} disabled={!leftPaper || !rightPaper || leftId === rightId}><Save size={16} /> Save comparison</button>
              {activeSavedId && <button type="button" className="text-button" onClick={() => setActiveSavedId(null)}>Return to current selection</button>}
            </div>
          </>
        )}
      </section>

      {failedAnalyses.length > 0 && (
        <section className="panel evidence-failed-panel">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">NEEDS ATTENTION</span>
              <h2>Analyses that did not complete</h2>
              <p className="panel-subtitle">Failed analyses are kept out of comparisons so incomplete results are not presented as findings.</p>
            </div>
            <span className="count-chip">{failedAnalyses.length} failed</span>
          </div>
          <div className="evidence-failed-list">
            {failedAnalyses.map((item) => (
              <article className="evidence-failed-item" key={item.paperId}>
                <div className="evidence-failed-mark"><AlertCircle size={17} /></div>
                <div className="evidence-failed-copy">
                  <strong>{item.title}</strong>
                  <span>{item.message}</span>
                  {item.updatedAt && <small>{formatDate(item.updatedAt)}</small>}
                </div>
                <span className="status-badge failed">Failed</span>
                <button type="button" className="danger-button evidence-delete-analysis-button" onClick={() => void handleDeleteFailedAnalysis(item)} disabled={deletingAnalysisId === item.paperId}>
                  {deletingAnalysisId === item.paperId ? <Loader2 size={15} className="spin" /> : <Trash2 size={15} />}
                  {deletingAnalysisId === item.paperId ? "Deleting…" : "Delete"}
                </button>
              </article>
            ))}
          </div>
          <p className="evidence-failed-note">To try again, start a fresh research investigation from Explore Literature. Automatic retry is not enabled in this workspace.</p>
        </section>
      )}

      {shownLeft && shownRight && (
        <section className="panel evidence-comparison-panel">
          <div className="panel-heading">
            <div><span className="eyebrow">SIDE-BY-SIDE REVIEW</span><h2>{activeSaved ? "Saved comparison" : "Paper comparison"}</h2><p className="panel-subtitle">Compare the content of the saved analyses. Missing sections are labelled rather than inferred.</p></div>
          </div>
          <div className="evidence-comparison-header">
            <div className="evidence-paper-heading"><span className="source-chip">{getPaperSource(shownLeft.paper)}</span><h3>{paperLabel(shownLeft)}</h3><p>{getPaperAuthors(shownLeft.paper)}</p>{getPaperUrl(shownLeft.paper) && <a href={getPaperUrl(shownLeft.paper)!} target="_blank" rel="noreferrer">Open paper <ExternalLink size={13} /></a>}</div>
            <div className="evidence-paper-heading"><span className="source-chip">{getPaperSource(shownRight.paper)}</span><h3>{paperLabel(shownRight)}</h3><p>{getPaperAuthors(shownRight.paper)}</p>{getPaperUrl(shownRight.paper) && <a href={getPaperUrl(shownRight.paper)!} target="_blank" rel="noreferrer">Open paper <ExternalLink size={13} /></a>}</div>
          </div>
          <div className="evidence-comparison-sections">
            {comparisonSections.map((section) => (
              <section className="evidence-comparison-row" key={section.key}>
                <div className="evidence-comparison-section-title">{section.label}</div>
                <div className="evidence-comparison-columns">
                  <div>{renderAnalysisSection(shownLeft, section)}</div>
                  <div>{renderAnalysisSection(shownRight, section)}</div>
                </div>
              </section>
            ))}
          </div>
          <div className="evidence-abstract-comparison">
            <div><strong>Paper 1 abstract</strong><p>{getPaperAbstract(shownLeft.paper) || "Abstract unavailable."}</p></div>
            <div><strong>Paper 2 abstract</strong><p>{getPaperAbstract(shownRight.paper) || "Abstract unavailable."}</p></div>
          </div>
        </section>
      )}

      <section className="panel saved-comparisons-panel">
        <div className="panel-heading"><div><span className="eyebrow">YOUR WORKSPACE</span><h2>Saved comparisons</h2><p className="panel-subtitle">Reopen a comparison you saved earlier or remove one you no longer need.</p></div><span className="count-chip">{savedComparisons.length} saved</span></div>
        {savedComparisons.length === 0 ? (
          <div className="empty-state"><Save size={25} /><strong>No saved comparisons yet</strong><span>Choose two analysed papers and select Save comparison.</span></div>
        ) : (
          <div className="saved-comparison-list">
            {savedComparisons.map((comparison) => (
              <article className={`saved-comparison-row ${activeSavedId === comparison.id ? "active" : ""}`} key={comparison.id}>
                <div className="saved-comparison-icon"><ArrowLeftRight size={18} /></div>
                <div className="saved-comparison-copy"><strong>{comparison.title || `${paperLabel(comparison.left)} vs ${paperLabel(comparison.right)}`}</strong><span><Clock3 size={12} /> Saved {formatDate(comparison.savedAt)}</span></div>
                <button type="button" className="secondary-button saved-open-button" onClick={() => handleOpenSaved(comparison)}><ChevronRight size={15} /> Open</button>
                <button type="button" className="icon-button" onClick={() => handleDeleteSaved(comparison.id)} title="Delete saved comparison" aria-label="Delete saved comparison"><Trash2 size={16} /></button>
              </article>
            ))}
          </div>
        )}
      </section>

    </div>
  );
}
