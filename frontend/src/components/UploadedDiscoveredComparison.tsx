"use client";

import { cachedGet, invalidateApiCache } from "@/lib/api";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowLeftRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  FileSearch,
  Loader2,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import "./UploadedDiscoveredComparison.css";

type AnyRecord = Record<string, any>;

type PaperOption = {
  paper_id: number;
  title: string;
  authors?: string[] | string;
  published_date?: string | null;
  url?: string | null;
  sources?: string[];
  original_filename?: string | null;
  analyzed_at?: string | null;
};

type MixedComparison = {
  id: number;
  title: string;
  uploaded_paper_id: number;
  discovered_paper_id: number;
  uploaded_paper: PaperOption;
  discovered_paper: PaperOption;
  comparison: AnyRecord;
  created_at: string;
};

const API_BASE = (
  process.env.NEXT_PUBLIC_API_URL ||
  process.env.NEXT_PUBLIC_API_BASE_URL ||
  "http://127.0.0.1:8000"
).replace(/\/$/, "");

async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      Accept: "application/json",
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(options.headers || {}),
    },
    cache: "no-store",
  });

  const text = await response.text();
  let body: any = null;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
  }

  if (!response.ok) {
    const message =
      typeof body === "object" && body
        ? body.detail || body.message || `Request failed (${response.status}).`
        : body || `Request failed (${response.status}).`;
    throw new Error(String(message));
  }
  if (options.method && options.method.toUpperCase() !== "GET") {
    invalidateApiCache();
  }

  return body as T;
}

function authorsLabel(authors: unknown): string {
  if (Array.isArray(authors)) {
    return authors
      .map((author) => typeof author === "string" ? author : author?.name || author?.display_name || "")
      .filter(Boolean)
      .join(", ");
  }
  return typeof authors === "string" ? authors : "Authors unavailable";
}

function dateLabel(value?: string | null): string {
  if (!value) return "Date unavailable";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString();
}

function EvidenceList({ items }: { items: AnyRecord[] }) {
  if (!items?.length) {
    return <p className="mixed-evidence-empty">No exact supporting quotation was available in this saved analysis.</p>;
  }
  return (
    <div className="mixed-evidence-list">
      {items.map((item, index) => (
        <blockquote className="mixed-evidence-quote" key={`${item.section || "source"}-${index}`}>
          <span>{item.section || "Source analysis"}{item.location ? ` · ${item.location}` : ""}</span>
          <p>“{item.quote}”</p>
        </blockquote>
      ))}
    </div>
  );
}

function FindingCard({ item, index }: { item: AnyRecord; index: number }) {
  return (
    <article className="mixed-finding-card" key={`${item.area || "finding"}-${index}`}>
      <div className="mixed-finding-heading">
        <span className="mixed-finding-number">{String(index + 1).padStart(2, "0")}</span>
        <h4>{item.area || "Research dimension"}</h4>
      </div>
      <div className="mixed-finding-columns">
        <div>
          <span className="mixed-finding-label">Uploaded paper</span>
          <p>{item.uploaded_paper || "Not included in the saved investigation."}</p>
          <EvidenceList items={item.uploaded_evidence || []} />
        </div>
        <div>
          <span className="mixed-finding-label">OpenAlex / arXiv paper</span>
          <p>{item.discovered_paper || "Not included in the saved analysis."}</p>
          <EvidenceList items={item.discovered_evidence || []} />
        </div>
      </div>
      {item.interpretation && (
        <div className="mixed-finding-interpretation">
          <strong>What this comparison suggests</strong>
          <p>{item.interpretation}</p>
        </div>
      )}
    </article>
  );
}

function PaperHeading({ paper, label }: { paper: PaperOption; label: string }) {
  return (
    <div className="mixed-paper-heading">
      <span>{label}</span>
      <h3>{paper?.title || "Paper title unavailable"}</h3>
      <p>{authorsLabel(paper?.authors)}</p>
      <small>{[paper?.published_date, ...(paper?.sources || [])].filter(Boolean).join(" · ") || "Publication metadata unavailable"}</small>
      {paper?.url && (
        <a href={paper.url} target="_blank" rel="noreferrer">
          Open source paper <ExternalLink size={13} />
        </a>
      )}
    </div>
  );
}

export default function UploadedDiscoveredComparison() {
  const [uploadedPapers, setUploadedPapers] = useState<PaperOption[]>([]);
  const [discoveredPapers, setDiscoveredPapers] = useState<PaperOption[]>([]);
  const [savedComparisons, setSavedComparisons] = useState<MixedComparison[]>([]);
  const [uploadedId, setUploadedId] = useState("");
  const [discoveredId, setDiscoveredId] = useState("");
  const [activeComparison, setActiveComparison] = useState<MixedComparison | null>(null);
  const [loadingOptions, setLoadingOptions] = useState(true);
  const [comparing, setComparing] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadData = useCallback(async (showRefresh = false) => {
    if (showRefresh) {
      invalidateApiCache("/api/v1/mixed-comparisons");
      setRefreshing(true);
    }
    else setLoadingOptions(true);
    setError("");
    try {
      const [options, saved] = await Promise.all([
        cachedGet<{ uploaded_papers: PaperOption[]; discovered_papers: PaperOption[] }>(
          "/api/v1/mixed-comparisons/options"
        ),
        cachedGet<MixedComparison[]>("/api/v1/mixed-comparisons?limit=50"),
      ]);

      const uploaded = Array.isArray(options.uploaded_papers) ? options.uploaded_papers : [];
      const discovered = Array.isArray(options.discovered_papers) ? options.discovered_papers : [];
      setUploadedPapers(uploaded);
      setDiscoveredPapers(discovered);
      setSavedComparisons(Array.isArray(saved) ? saved : []);

      setUploadedId((current) => uploaded.some((paper) => String(paper.paper_id) === current)
        ? current
        : String(uploaded[0]?.paper_id || ""));
      setDiscoveredId((current) => discovered.some((paper) => String(paper.paper_id) === current)
        ? current
        : String(discovered[0]?.paper_id || ""));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load comparison options.");
    } finally {
      setLoadingOptions(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const handleResearchUpdated = () => {
      invalidateApiCache("/api/v1/mixed-comparisons");
      void loadData(true);
    };

    window.addEventListener("scholarflow:research-updated", handleResearchUpdated);
    void loadData();

    return () => {
      window.removeEventListener("scholarflow:research-updated", handleResearchUpdated);
    };
  }, [loadData]);

  const canCompare = useMemo(
    () => Boolean(uploadedId && discoveredId && uploadedId !== discoveredId),
    [uploadedId, discoveredId]
  );

  async function handleCompare() {
    if (!canCompare) return;
    setComparing(true);
    setError("");
    setNotice("");
    setActiveComparison(null);
    try {
      const result = await apiRequest<MixedComparison>("/api/v1/mixed-comparisons", {
        method: "POST",
        body: JSON.stringify({
          uploaded_paper_id: Number(uploadedId),
          discovered_paper_id: Number(discoveredId),
        }),
      });
      setActiveComparison(result);
      setSavedComparisons((current) => [result, ...current.filter((item) => item.id !== result.id)]);
      setNotice("Comparison generated and saved. You can reopen it after refreshing.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not compare the selected papers.");
    } finally {
      setComparing(false);
    }
  }

  async function handleOpenSaved(id: number) {
    setError("");
    setNotice("");
    try {
      const result = await apiRequest<MixedComparison>(`/api/v1/mixed-comparisons/${id}`);
      setActiveComparison(result);
      setNotice("Saved comparison opened.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open this comparison.");
    }
  }

  async function handleDeleteSaved(item: MixedComparison) {
    const confirmed = window.confirm(`Delete the saved comparison “${item.title}”? The two papers and their analyses will remain unchanged.`);
    if (!confirmed) return;
    setDeletingId(item.id);
    setError("");
    setNotice("");
    try {
      await apiRequest(`/api/v1/mixed-comparisons/${item.id}`, { method: "DELETE" });
      setSavedComparisons((current) => current.filter((entry) => entry.id !== item.id));
      setActiveComparison((current) => current?.id === item.id ? null : current);
      setNotice("Saved comparison deleted. Both papers and their analyses are still available.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete this saved comparison.");
    } finally {
      setDeletingId(null);
    }
  }

  function renderFindingSection(title: string, intro: string, findings: AnyRecord[], emptyText: string) {
    return (
      <section className="mixed-results-section">
        <div className="mixed-results-section-heading">
          <div><h4>{title}</h4><p>{intro}</p></div>
          <span>{findings?.length || 0}</span>
        </div>
        {findings?.length ? findings.map((item, index) => <FindingCard item={item} index={index} key={`${title}-${index}`} />) : (
          <p className="mixed-no-findings">{emptyText}</p>
        )}
      </section>
    );
  }

  return (
    <section className="panel mixed-comparison-panel" id="uploaded-discovered-comparison">
      <div className="mixed-comparison-topline">
        <div>
          <span className="eyebrow">CROSS-SOURCE COMPARISON</span>
          <h2>Uploaded paper vs discovered paper</h2>
          <p className="panel-subtitle">Compare your full-text investigation with an analysed OpenAlex or arXiv paper.</p>
        </div>
        <button type="button" className="secondary-button" onClick={() => void loadData(true)} disabled={refreshing || loadingOptions}>
          {refreshing ? <Loader2 size={15} className="spin" /> : <RefreshCw size={15} />}
          Refresh papers
        </button>
      </div>

      {error && <div className="mixed-alert mixed-alert-error"><AlertCircle size={17} /><span>{error}</span></div>}
      {notice && <div className="mixed-alert mixed-alert-success"><CheckCircle2 size={17} /><span>{notice}</span></div>}

      {loadingOptions ? (
        <div className="mixed-loading"><Loader2 size={22} className="spin" /> Loading analysed papers…</div>
      ) : (
        <>
          <div className="mixed-selection-grid">
            <label className="mixed-select-card">
              <span className="mixed-select-label"><FileSearch size={15} /> Uploaded document</span>
              <select value={uploadedId} onChange={(event) => { setUploadedId(event.target.value); setActiveComparison(null); }} disabled={!uploadedPapers.length || comparing}>
                {!uploadedPapers.length && <option value="">No uploaded investigations available</option>}
                {uploadedPapers.map((paper) => (
                  <option value={String(paper.paper_id)} key={paper.paper_id}>{paper.title}</option>
                ))}
              </select>
              {uploadedPapers.length > 0 && <small>{uploadedPapers.length} uploaded paper(s) with saved investigations</small>}
            </label>

            <label className="mixed-select-card">
              <span className="mixed-select-label"><BookOpen size={15} /> Discovered literature</span>
              <select value={discoveredId} onChange={(event) => { setDiscoveredId(event.target.value); setActiveComparison(null); }} disabled={!discoveredPapers.length || comparing}>
                {!discoveredPapers.length && <option value="">No analysed discovered papers available</option>}
                {discoveredPapers.map((paper) => (
                  <option value={String(paper.paper_id)} key={paper.paper_id}>{paper.title}</option>
                ))}
              </select>
              {discoveredPapers.length > 0 && <small>{discoveredPapers.length} discovered paper(s) with saved analyses</small>}
            </label>
          </div>

          <div className="mixed-selection-footer">
            <p>Only papers with completed saved analyses are selectable. Run an investigation or paper analysis first when a paper is missing here.</p>
            <button type="button" className="primary-button" onClick={() => void handleCompare()} disabled={!canCompare || comparing}>
              {comparing ? <Loader2 size={17} className="spin" /> : <ArrowLeftRight size={17} />}
              {comparing ? "Comparing papers…" : "Compare and save"}
            </button>
          </div>
        </>
      )}

      {activeComparison && (
        <div className="mixed-comparison-output">
         <div className="mixed-output-heading">
  <div>
    <span className="eyebrow">SAVED COMPARISON</span>
    <h3>{activeComparison.title}</h3>
  </div>

  <div className="mixed-output-actions">
    <span className="mixed-saved-indicator">
      <CheckCircle2 size={15} /> Saved
    </span>

    <button
      type="button"
      className="icon-button"
      onClick={() => setActiveComparison(null)}
      aria-label="Close comparison"
      title="Close comparison"
    >
      <X size={18} />
    </button>
  </div>
</div>
          <div className="mixed-paper-headings">
            <PaperHeading paper={activeComparison.uploaded_paper} label="UPLOADED DOCUMENT" />
            <PaperHeading paper={activeComparison.discovered_paper} label="DISCOVERED LITERATURE" />
          </div>

          <section className="mixed-summary-block">
            <h4>Executive summary</h4>
            <p>{activeComparison.comparison?.executive_summary || "No summary was returned."}</p>
          </section>

          {renderFindingSection(
            "Similarities",
            "Areas where both saved analyses support a related observation.",
            activeComparison.comparison?.similarities || [],
            "No supported similarities were identified in the available analyses."
          )}
          {renderFindingSection(
            "Key differences",
            "Differences in scope, approach, data or reported findings.",
            activeComparison.comparison?.differences || [],
            "No specific differences could be established from the available analysis data."
          )}
          {renderFindingSection(
            "Complementary aspects",
            "Ways the studies may provide different, potentially complementary perspectives.",
            activeComparison.comparison?.complementary_aspects || [],
            "No complementary aspects were identified from the available information."
          )}

          {!!activeComparison.comparison?.evidence_gaps?.length && (
            <section className="mixed-results-section">
              <div className="mixed-results-section-heading"><div><h4>Evidence gaps</h4><p>Information missing or insufficient in the saved analyses.</p></div></div>
              <ul className="mixed-gap-list">{activeComparison.comparison.evidence_gaps.map((gap: string, index: number) => <li key={index}>{gap}</li>)}</ul>
            </section>
          )}

          <section className="mixed-summary-block mixed-conclusion-block">
            <h4>Conclusion</h4>
            <p>{activeComparison.comparison?.conclusion || "No conclusion was returned."}</p>
          </section>

          <div className="mixed-caveat">
            <strong>Evidence scope</strong>
            <p>{activeComparison.comparison?.evidence_caveat || "This comparison is limited to the saved analysis content available for both papers."}</p>
            <small>Evidence quotes are checked against the saved analysis text. They are not a replacement for checking the original publications.</small>
          </div>
        </div>
      )}

      <div className="mixed-saved-list-section">
        <div className="mixed-results-section-heading">
          <div><h4>Saved cross-source comparisons</h4><p>Reopen a comparison or delete its saved result without changing either paper.</p></div>
          <span>{savedComparisons.length}</span>
        </div>
        {savedComparisons.length === 0 ? (
          <p className="mixed-no-findings">Your saved uploaded-vs-discovered comparisons will appear here.</p>
        ) : (
          <div className="mixed-saved-list">
            {savedComparisons.map((item) => (
              <article className="mixed-saved-row" key={item.id}>
                <div className="mixed-saved-row-icon"><ArrowLeftRight size={17} /></div>
                <div className="mixed-saved-row-main">
                  <strong>{item.title}</strong>
                  <small>{dateLabel(item.created_at)} · Saved comparison #{item.id}</small>
                </div>
                <div className="mixed-saved-row-actions">
                  <button type="button" className="secondary-button" onClick={() => void handleOpenSaved(item.id)}>
                    <ChevronDown size={14} /> Open
                  </button>
                  <button type="button" className="icon-button" aria-label={`Delete ${item.title}`} title="Delete saved comparison" onClick={() => void handleDeleteSaved(item)} disabled={deletingId === item.id}>
                    {deletingId === item.id ? <Loader2 size={15} className="spin" /> : <Trash2 size={15} />}
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
