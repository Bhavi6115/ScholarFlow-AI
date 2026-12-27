
"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  Search,
} from "lucide-react";

import {
  asRecords,
  invalidateApiCache,
  formatDate,
  getPaperAuthors,
  getPaperTitle,
  getPaperUrl,
  getRunDetail,
  getRunHistory,
} from "@/lib/api";

type ReportRun = {
  id: number;
  topic: string;
  status: string;
  discovered_count: number;
  new_count: number;
  sources?: string[];
  started_at?: string;
  completed_at?: string | null;
};

type ReportPaper = Record<string, any>;

type ReportDetail = {
  run?: ReportRun;
  papers?: ReportPaper[];
  analyses?: Record<string, any>[];
  brief?: Record<string, any> | null;
};

function getStatus(status: string) {
  const labels: Record<string, string> = {
    completed: "Completed",
    partial: "Partially completed",
    running: "In progress",
    failed: "Failed",
    cancelled: "Cancelled",
  };

  return labels[status?.toLowerCase()] || status || "Unknown";
}

export default function SavedReports() {
  const [runs, setRuns] = useState<ReportRun[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [detail, setDetail] = useState<ReportDetail | null>(null);

  const [search, setSearch] = useState("");
  const [loadingList, setLoadingList] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;

    async function load(selectLatest = false, showSpinner = true) {
      if (showSpinner) setLoadingList(true);

      try {
        const response = await getRunHistory(100);

        if (!alive) return;

        const items = asRecords(response, [
          "runs",
          "items",
          "results",
          "data",
        ]) as ReportRun[];

        setRuns(items);

        setSelectedId((current) => {
          if (!selectLatest && current && items.some((item) => Number(item.id) === current)) {
            return current;
          }

          return items.length > 0 ? Number(items[0].id) : null;
        });

        setError("");
      } catch (err) {
        if (alive) {
          setError(
            err instanceof Error
              ? err.message
              : "Could not load saved research reports."
          );
        }
      } finally {
        if (alive) setLoadingList(false);
      }
    }

    const handleResearchUpdated = () => {
      invalidateApiCache("/api/v1/runs");
      void load(true, false);
    };

    window.addEventListener("scholarflow:research-updated", handleResearchUpdated);
    void load();

    return () => {
      alive = false;
      window.removeEventListener("scholarflow:research-updated", handleResearchUpdated);
    };
  }, []);

  useEffect(() => {
    if (selectedId === null) {
      setDetail(null);
      return;
    }

    let alive = true;

    async function loadDetail() {
      setLoadingDetail(true);
      setDetail(null);
      setError("");

      try {
        const response = await getRunDetail(selectedId!);

        if (alive) {
          setDetail(response as ReportDetail);
        }
      } catch (err) {
        if (alive) {
          setError(
            err instanceof Error
              ? err.message
              : "Could not open this research report."
          );
        }
      } finally {
        if (alive) setLoadingDetail(false);
      }
    }

    void loadDetail();

    return () => {
      alive = false;
    };
  }, [selectedId]);

  const filteredRuns = useMemo(() => {
    const query = search.trim().toLowerCase();

    if (!query) return runs;

    return runs.filter((run) =>
      String(run.topic || "").toLowerCase().includes(query)
    );
  }, [runs, search]);

  const selectedRun =
    detail?.run ??
    runs.find((run) => Number(run.id) === selectedId) ??
    null;

  const papers = detail?.papers || [];
  const analyses = detail?.analyses || [];
  const brief = detail?.brief || null;

  const analysisByPaper = useMemo(() => {
    return new Map(
      analyses.map((item) => [
        Number(item.paper_id),
        item,
      ])
    );
  }, [analyses]);

  function exportPDF() {
    if (!selectedRun || !detail) return;

    setExporting(true);

    // The browser print dialog allows the user to save this report as PDF.
    window.setTimeout(() => {
      window.print();

      window.setTimeout(() => {
        setExporting(false);
      }, 700);
    }, 150);
  }

  return (
    <div className="saved-reports-page">
      <section className="saved-reports-hero">
        <div>
          <div className="desk-kicker">
            <span className="desk-kicker-line" />
            YOUR RESEARCH ARCHIVE
          </div>

          <h1>Research, carefully recorded.</h1>

          <p>
            Return to your investigations, review their findings
            and keep a shareable record of the literature you explored.
          </p>
        </div>

        <div className="saved-reports-hero-mark">
          <FileText size={32} strokeWidth={1.4} />
        </div>
      </section>

      {error && (
        <div className="desk-error" role="alert">
          {error}
        </div>
      )}

      <div className="saved-reports-layout">
        <aside className="saved-reports-list panel">
          <div className="saved-reports-list-heading">
            <div>
              <span className="desk-kicker">YOUR RECORDS</span>
              <h2>All investigations</h2>
            </div>

            <span className="saved-report-count">{runs.length}</span>
          </div>

          <label className="saved-report-search">
            <Search size={16} />

            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search research topics..."
              aria-label="Search saved reports"
            />
          </label>

          {loadingList ? (
            <div className="desk-empty">
              <Loader2 size={23} className="spin" />
              Loading reports…
            </div>
          ) : filteredRuns.length === 0 ? (
            <div className="desk-empty">
              <FileText size={25} />
              <strong>No matching investigations</strong>
              <span>Try another search term.</span>
            </div>
          ) : (
            <div className="saved-report-list-items">
              {filteredRuns.map((run) => {
                const id = Number(run.id);
                const selected = id === selectedId;

                return (
                  <button
                    type="button"
                    key={id}
                    className={`saved-report-list-item ${
                      selected ? "selected" : ""
                    }`}
                    onClick={() => setSelectedId(id)}
                  >
                    <div className="saved-report-list-item-top">
                      <span>INVESTIGATION #{id}</span>
                      <ArrowRight size={15} />
                    </div>

                    <strong>{run.topic}</strong>

                    <div className="saved-report-list-item-bottom">
                      <span>
                        {Number(run.discovered_count || 0)} papers
                      </span>

                      <span
                        className={`saved-report-status ${String(
                          run.status || ""
                        ).toLowerCase()}`}
                      >
                        {getStatus(run.status)}
                      </span>
                    </div>

                    <time>{formatDate(run.started_at)}</time>
                  </button>
                );
              })}
            </div>
          )}
        </aside>

        <section className="saved-report-preview">
          {!selectedId ? (
            <div className="panel desk-empty saved-report-empty">
              <FileText size={32} />
              <strong>No saved investigations yet</strong>
              <span>Begin an inquiry to create your first report.</span>
            </div>
          ) : loadingDetail ? (
            <div className="panel desk-empty saved-report-empty">
              <Loader2 size={25} className="spin" />
              Loading your research report…
            </div>
          ) : !selectedRun || !detail ? (
            <div className="panel desk-empty saved-report-empty">
              <FileText size={30} />
              <strong>This report could not be opened</strong>
              <span>Choose another saved investigation.</span>
            </div>
          ) : (
            <>
              <section className="panel saved-report-main">
                <div className="saved-report-main-top">
                  <div>
                    <span className="desk-kicker">
                      RESEARCH REPORT · #{selectedRun.id}
                    </span>

                    <h2>{selectedRun.topic}</h2>

                    <div className="saved-report-meta">
                      <span>
                        <CalendarDays size={14} />
                        {formatDate(
                          selectedRun.completed_at ||
                          selectedRun.started_at
                        )}
                      </span>

                      <span>
                        <BookOpen size={14} />
                        {papers.length} papers
                      </span>

                      <span
                        className={`saved-report-status ${String(
                          selectedRun.status || ""
                        ).toLowerCase()}`}
                      >
                        {getStatus(selectedRun.status)}
                      </span>
                    </div>
                  </div>

                  <button
                    className="saved-report-export-button"
                    onClick={exportPDF}
                    disabled={exporting || loadingDetail}
                  >
                    <Download size={17} />
                    {exporting ? "Preparing…" : "Export PDF"}
                  </button>
                </div>

                <div className="saved-report-rule" />

                <div className="saved-report-section">
                  <span className="desk-kicker">OVERVIEW</span>

                  <h3>Research summary</h3>

                  <p className="saved-report-overview">
                    {brief?.overview ||
                      "No research summary was saved for this investigation."}
                  </p>
                </div>

                {Array.isArray(brief?.key_findings) &&
                  brief.key_findings.length > 0 && (
                    <div className="saved-report-section">
                      <span className="desk-kicker">KEY FINDINGS</span>
                      <h3>What the literature suggests</h3>

                      <ul className="saved-report-findings">
                        {brief.key_findings.map(
                          (finding: string, index: number) => (
                            <li key={index}>{finding}</li>
                          )
                        )}
                      </ul>
                    </div>
                  )}

                {Array.isArray(brief?.disagreements) &&
                  brief.disagreements.length > 0 && (
                    <div className="saved-report-section">
                      <span className="desk-kicker">AREAS OF DISAGREEMENT</span>
                      <h3>Contrasting observations</h3>

                      <ul className="saved-report-findings">
                        {brief.disagreements.map(
                          (item: string, index: number) => (
                            <li key={index}>{item}</li>
                          )
                        )}
                      </ul>
                    </div>
                  )}

                {Array.isArray(brief?.research_gaps) &&
                  brief.research_gaps.length > 0 && (
                    <div className="saved-report-section">
                      <span className="desk-kicker">RESEARCH GAPS</span>
                      <h3>Questions still worth exploring</h3>

                      <ul className="saved-report-findings">
                        {brief.research_gaps.map(
                          (item: string, index: number) => (
                            <li key={index}>{item}</li>
                          )
                        )}
                      </ul>
                    </div>
                  )}

                {Array.isArray(brief?.recommended_next_steps) &&
                  brief.recommended_next_steps.length > 0 && (
                    <div className="saved-report-section">
                      <span className="desk-kicker">NEXT STEPS</span>
                      <h3>Possible directions</h3>

                      <ul className="saved-report-findings">
                        {brief.recommended_next_steps.map(
                          (item: string, index: number) => (
                            <li key={index}>{item}</li>
                          )
                        )}
                      </ul>
                    </div>
                  )}

                <div className="saved-report-section">
                  <div className="saved-report-papers-heading">
                    <div>
                      <span className="desk-kicker">SOURCE COLLECTION</span>
                      <h3>Literature reviewed</h3>
                    </div>

                    <span className="saved-report-count">
                      {papers.length}
                    </span>
                  </div>

                  {papers.length === 0 ? (
                    <p className="saved-report-empty-text">
                      No paper records are attached to this investigation.
                    </p>
                  ) : (
                    <div className="saved-report-paper-list">
                      {papers.map((paper, index) => {
                        const paperId = Number(paper.id ?? paper.paper_id);
                        const analysis = analysisByPaper.get(paperId);
                        const url =
                          getPaperUrl(paper) ||
                          (typeof paper.doi === "string" &&
                          paper.doi.startsWith("http")
                            ? paper.doi
                            : null);

                        return (
                          <article
                            className="saved-report-paper"
                            key={paperId || index}
                          >
                            <div className="saved-report-paper-number">
                              {String(index + 1).padStart(2, "0")}
                            </div>

                            <div className="saved-report-paper-content">
                              <h4>{getPaperTitle(paper)}</h4>

                              <p className="saved-report-paper-authors">
                                {getPaperAuthors(paper)}
                              </p>

                              <div className="saved-report-paper-meta">
                                <span>
                                  {paper.venue || "Publication details unavailable"}
                                </span>

                                <span>
                                  {paper.published_date || "Date unavailable"}
                                </span>
                              </div>

                              {analysis?.summary && (
                                <p className="saved-report-paper-summary">
                                  {analysis.summary}
                                </p>
                              )}

                              {Array.isArray(analysis?.findings) &&
                                analysis.findings.length > 0 && (
                                  <ul className="saved-report-paper-findings">
                                    {analysis.findings.map(
                                      (finding: string, itemIndex: number) => (
                                        <li key={itemIndex}>{finding}</li>
                                      )
                                    )}
                                  </ul>
                                )}

                              {url ? (
                                <a
                                  className="saved-report-source-link"
                                  href={url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                >
                                  Open original paper
                                  <ExternalLink size={13} />
                                </a>
                              ) : (
                                <span className="saved-report-no-link">
                                  Source link unavailable
                                </span>
                              )}
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  )}
                </div>

                {brief?.evidence_caveat && (
                  <div className="saved-report-caveat">
                    <CheckCircle2 size={17} />
                    <p>{brief.evidence_caveat}</p>
                  </div>
                )}
              </section>
            </>
          )}
        </section>
      </div>

      {selectedRun && detail && (
        <div
          id="scholarflow-report-print"
          className="report-print-root"
        >
          <header className="print-report-header">
            <div className="print-report-brand">
              <BookOpen size={23} />
              <span>ScholarFlow</span>
            </div>

            <p className="print-report-kicker">
              ACADEMIC RESEARCH REPORT
            </p>

            <h1>{selectedRun.topic}</h1>

            <div className="print-report-meta">
              <span>Investigation #{selectedRun.id}</span>
              <span>{getStatus(selectedRun.status)}</span>
              <span>
                {formatDate(
                  selectedRun.completed_at ||
                  selectedRun.started_at
                )}
              </span>
              <span>{papers.length} papers collected</span>
            </div>
          </header>

          <section className="print-report-section">
            <h2>Research overview</h2>
            <p>
              {brief?.overview ||
                "No research summary was saved for this investigation."}
            </p>
          </section>

          {[
            ["Key findings", brief?.key_findings],
            ["Contrasting observations", brief?.disagreements],
            ["Research gaps", brief?.research_gaps],
            ["Recommended next steps", brief?.recommended_next_steps],
          ].map(([heading, entries]) => {
            const values = Array.isArray(entries) ? entries : [];

            if (values.length === 0) return null;

            return (
              <section className="print-report-section" key={String(heading)}>
                <h2>{String(heading)}</h2>

                <ul>
                  {values.map((item: string, index: number) => (
                    <li key={index}>{item}</li>
                  ))}
                </ul>
              </section>
            );
          })}

          <section className="print-report-section">
            <h2>Literature and source links</h2>

            {papers.map((paper, index) => {
              const paperId = Number(paper.id ?? paper.paper_id);
              const analysis = analysisByPaper.get(paperId);

              const url =
                getPaperUrl(paper) ||
                (typeof paper.doi === "string" &&
                paper.doi.startsWith("http")
                  ? paper.doi
                  : null);

              return (
                <article className="print-report-paper" key={paperId || index}>
                  <h3>
                    {index + 1}. {getPaperTitle(paper)}
                  </h3>

                  <p>
                    {getPaperAuthors(paper)}
                    {paper.venue ? ` · ${paper.venue}` : ""}
                    {paper.published_date
                      ? ` · ${paper.published_date}`
                      : ""}
                  </p>

                  {analysis?.summary && (
                    <p>{analysis.summary}</p>
                  )}

                  {url ? (
                    <p>
                      Source:{" "}
                      <a href={url}>{url}</a>
                    </p>
                  ) : (
                    <p>Source link unavailable.</p>
                  )}
                </article>
              );
            })}
          </section>

          {brief?.evidence_caveat && (
            <section className="print-report-section">
              <h2>Evidence limitations</h2>
              <p>{brief.evidence_caveat}</p>
            </section>
          )}

          <footer className="print-report-footer">
            ScholarFlow · Research record · Investigation #{selectedRun.id}
          </footer>
        </div>
      )}
    </div>
  );
}
