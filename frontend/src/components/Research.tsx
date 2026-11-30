
"use client";

import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";

import {
  Activity,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  ExternalLink,
  FileText,
  Loader2,
  Pause,
  Search,
  Sparkles,
  X,
} from "lucide-react";

import type { Section } from "./Sidebar";

import {
  asRecords,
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

const stages = [
  {
    id: "orchestrator",
    label: "Orchestrator",
    description: "Accepting research request",
  },
  {
    id: "plan",
    label: "Planning",
    description: "Preparing research strategy",
  },
  {
    id: "discover",
    label: "Discovery",
    description: "Retrieving academic papers",
  },
  {
    id: "analyze",
    label: "Analysis",
    description: "Analysing available abstracts",
  },
  {
    id: "synthesize",
    label: "Synthesis",
    description: "Preparing research brief",
  },
  {
    id: "persist",
    label: "Persistence",
    description: "Saving research results",
  },
];

function normaliseNode(value: unknown): string {
  const node = String(value || "").toLowerCase();

  if (node.includes("orches")) return "orchestrator";
  if (node.includes("plan")) return "plan";
  if (node.includes("discover") || node.includes("retriev")) return "discover";
  if (node.includes("analys") || node.includes("analyz")) return "analyze";
  if (node.includes("synth")) return "synthesize";
  if (node.includes("persist") || node.includes("save")) return "persist";

  return node;
}

function eventMessage(event: Record<string, any>): string {
  return String(
    event.message ||
      event.description ||
      event.detail ||
      event.event ||
      event.status ||
      "Execution update"
  );
}

function eventStage(event: Record<string, any>): string {
  return normaliseNode(
    event.node ||
      event.stage ||
      event.agent ||
      event.step ||
      event.name
  );
}

function statusClass(status: string): string {
  const value = status.toLowerCase();

  if (
    ["completed", "complete", "success", "succeeded"].includes(value)
  ) {
    return "completed";
  }

  if (["failed", "error"].includes(value)) return "failed";

  if (["cancelled", "canceled"].includes(value)) return "cancelled";

  if (["warning", "partial"].includes(value)) return "warning";

  if (
    ["started", "running", "requested", "in_progress"].includes(value)
  ) {
    return "running";
  }

  return "pending";
}

function paperDate(paper: Record<string, any>): string {
  return String(
    paper.published_date ||
      paper.publication_date ||
      paper.publication_year ||
      "Publication date unavailable"
  );
}

export default function Research({
  initialTab,
  onNavigate,
}: Props) {
  const [tab, setTab] = useState<ResearchTab>(initialTab);

  // Research form
  const [topic, setTopic] = useState("");
  const [sources, setSources] = useState<string[]>([
    "openalex",
    "arxiv",
  ]);
  const [resultsPerSource, setResultsPerSource] = useState(5);
  const [papersToAnalyse, setPapersToAnalyse] = useState(8);

  // Live execution
  const [runId, setRunId] = useState<string | null>(null);
  const [runDetail, setRunDetail] = useState<Record<string, any>>({});
  const [events, setEvents] = useState<Record<string, any>[]>([]);
  const [retrievedPapers, setRetrievedPapers] = useState<
    Record<string, any>[]
  >([]);

  // UI state
  const [submitting, setSubmitting] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [loadingLibrary, setLoadingLibrary] = useState(false);

  const [library, setLibrary] = useState<Record<string, any>[]>([]);
  const [reports, setReports] = useState<Record<string, any>[]>([]);

  const [selectedPaper, setSelectedPaper] = useState<
    Record<string, any> | null
  >(null);

  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const runStatus = getRunStatus(runDetail);

  const activeRun = Boolean(
    runId && !isTerminalStatus(runStatus)
  );

  const discoveredCount = Number(
    runDetail.discovered_count ??
      runDetail.run?.discovered_count ??
      runDetail.paper_count ??
      retrievedPapers.length
  );

  const newCount = Number(
    runDetail.new_count ??
      runDetail.run?.new_count ??
      retrievedPapers.filter((paper) => paper.is_new).length
  );

  const analysedCount = Number(
    runDetail.analysed_count ??
      runDetail.analyzed_count ??
      runDetail.analysis_count ??
      runDetail.analyses?.length ??
      0
  );

  const progress = useMemo(() => {
    const completed = stages.filter((stage) =>
      events.some(
        (event) =>
          eventStage(event) === stage.id &&
          statusClass(String(event.status || "")) === "completed"
      )
    ).length;

    const hasRunning = events.some(
      (event) =>
        statusClass(String(event.status || "")) === "running"
    );

    if (isTerminalStatus(runStatus)) {
      return runStatus === "completed"
        ? 100
        : Math.round((completed / stages.length) * 100);
    }

    return Math.min(
      94,
      Math.round(
        ((completed + (hasRunning ? 0.5 : 0)) / stages.length) * 100
      )
    );
  }, [events, runStatus]);

  // Navigation
  function changeTab(next: ResearchTab) {
    setTab(next);

    if (next === "workspace") onNavigate("research");
    if (next === "library") onNavigate("library");
    if (next === "reports") onNavigate("reports");
  }

  // Source selection
  function toggleSource(source: string) {
    setSources((current) =>
      current.includes(source)
        ? current.filter((item) => item !== source)
        : [...current, source]
    );
  }

  // Load saved papers
  async function loadLibrary() {
    setLoadingLibrary(true);
    setError("");

    try {
      const response = await getPaperLibrary(100, 0);

      setLibrary(
        asRecords(response, [
          "papers",
          "items",
          "results",
          "data",
        ])
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not load papers."
      );
    } finally {
      setLoadingLibrary(false);
    }
  }

  // Load research runs
  async function loadReports() {
    setError("");

    try {
      const response = await getRunHistory(50);

      setReports(
        asRecords(response, [
          "runs",
          "items",
          "results",
          "data",
        ])
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not load research reports."
      );
    }
  }

  useEffect(() => {
    if (tab === "library") {
      void loadLibrary();
    }

    if (tab === "reports") {
      void loadReports();
    }

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  // Start autonomous research
  async function handleStart(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    const cleanTopic = topic.trim();

    if (cleanTopic.length < 3) {
      setError("Research topic must contain at least 3 characters.");
      return;
    }

    if (cleanTopic.length > 200) {
      setError("Research topic must not exceed 200 characters.");
      return;
    }

    if (sources.length === 0) {
      setError("Select at least one research source.");
      return;
    }

    if (resultsPerSource < 1 || resultsPerSource > 20) {
      setError("Results per source must be between 1 and 20.");
      return;
    }

    if (papersToAnalyse < 1 || papersToAnalyse > 12) {
      setError("Papers to analyse must be between 1 and 12.");
      return;
    }

    setSubmitting(true);
    setError("");
    setNotice("");

    setRunId(null);
    setRunDetail({});
    setEvents([]);
    setRetrievedPapers([]);
    setSelectedPaper(null);

    try {
      // Exact fields required by AgentResearchRequest.
      const response = await startAgentRun({
        topic: cleanTopic,
        sources,
        max_results_per_source: resultsPerSource,
        max_papers_to_analyze: papersToAnalyse,
      });

      const newRunId = getRunId(response);

      setRunDetail(response);

      if (!newRunId) {
        setError(
          "The request was accepted, but the backend response did not contain a run ID. Check Agent Monitor."
        );
        return;
      }

      setRunId(newRunId);

      // Display initial results if the response contains them.
      const initialPapers = getRunPapers(response);

      if (initialPapers.length > 0) {
        setRetrievedPapers(initialPapers);
      }

      const initialEvents = getRunEvents(response);

      if (initialEvents.length > 0) {
        setEvents(initialEvents);
      }

      setNotice(`Research run #${newRunId} has been submitted.`);

      // Bring the live execution panel into view.
      window.setTimeout(() => {
        document
          .getElementById("live-research")
          ?.scrollIntoView({
            behavior: "smooth",
            block: "start",
          });
      }, 150);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not start research."
      );
    } finally {
      setSubmitting(false);
    }
  }

  // Poll run details and events.
  useEffect(() => {
    if (!runId) return;

    let alive = true;
    let busy = false;

    const poll = async () => {
      if (!alive || busy) return;

      busy = true;

      try {
        const [detailResult, eventsResult] =
          await Promise.allSettled([
            getRunDetail(runId),
            getRunEventHistory(runId),
          ]);

        if (!alive) return;

        const detailData: Record<string, any> | null =
          detailResult.status === "fulfilled"
            ? detailResult.value
            : null;

        if (detailData) {
          setRunDetail(detailData);

          const papers = getRunPapers(detailData);

          if (papers.length > 0) {
            setRetrievedPapers(papers);
          }
        }

        if (eventsResult.status === "fulfilled") {
          const receivedEvents = getRunEvents(
            eventsResult.value
          );

          if (receivedEvents.length > 0) {
            setEvents(receivedEvents);
          } else if (detailData) {
            setEvents(getRunEvents(detailData));
          }
        } else if (detailData) {
          setEvents(getRunEvents(detailData));
        }
      } catch (err) {
        console.error("Research polling error:", err);
      } finally {
        busy = false;
      }
    };

    void poll();

    const interval = window.setInterval(() => {
      void poll();
    }, 2500);

    return () => {
      alive = false;
      window.clearInterval(interval);
    };
  }, [runId]);

  // Kill switch
  async function handleCancel() {
    if (!runId) return;

    setCancelling(true);
    setError("");

    try {
      await cancelAgentRun(runId);

      setNotice(
        "Cancellation requested. The agent will stop at its next safe checkpoint."
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not cancel research."
      );
    } finally {
      setCancelling(false);
    }
  }

  const latestEvents = [...events].reverse().slice(0, 12);

  function getStageInfo(stageId: string) {
    const related = events
      .filter((event) => eventStage(event) === stageId)
      .slice(-1)[0];

    if (!related) {
      return {
        status: "pending",
        message: "Waiting for this stage.",
      };
    }

    return {
      status: statusClass(String(related.status || "pending")),
      message: eventMessage(related),
    };
  }

  // Research workspace interface
  function renderWorkspace() {
    return (
      <>
        <section className="research-hero-card">
          <div className="eyebrow">
            <Sparkles size={14} />
            AUTONOMOUS RESEARCH
          </div>

          <h2>What would you like to investigate?</h2>

          <p>
            Discover academic research, analyse available abstracts
            and prepare evidence-bounded research briefs with
            ScholarFlow AI.
          </p>

          <form className="research-form" onSubmit={handleStart}>
            <label htmlFor="research-topic">
              Research topic
            </label>

            <textarea
              id="research-topic"
              value={topic}
              onChange={(event) =>
                setTopic(event.target.value.slice(0, 200))
              }
              placeholder="Example: Explainable AI for deepfake detection..."
              rows={4}
              maxLength={200}
              disabled={activeRun || submitting}
            />

            <div className="topic-character-row">
              <span>
                Use a focused academic research question.
              </span>

              <span
                className={
                  topic.length >= 190
                    ? "character-counter near-limit"
                    : "character-counter"
                }
              >
                {topic.length}/200
              </span>
            </div>

            <div className="research-controls">
              <div className="source-selector">
                <label>Research sources</label>

                <div className="source-options">
                  <label className="source-option">
                    <input
                      type="checkbox"
                      checked={sources.includes("openalex")}
                      onChange={() => toggleSource("openalex")}
                      disabled={activeRun || submitting}
                    />
                    OpenAlex
                  </label>

                  <label className="source-option">
                    <input
                      type="checkbox"
                      checked={sources.includes("arxiv")}
                      onChange={() => toggleSource("arxiv")}
                      disabled={activeRun || submitting}
                    />
                    arXiv
                  </label>
                </div>
              </div>

              <div className="select-field">
                <label htmlFor="result-limit">
                  Results per source
                </label>

                <select
                  id="result-limit"
                  value={resultsPerSource}
                  onChange={(event) =>
                    setResultsPerSource(Number(event.target.value))
                  }
                  disabled={activeRun || submitting}
                >
                  {[3, 5, 8, 10, 15, 20].map((number) => (
                    <option key={number} value={number}>
                      {number}
                    </option>
                  ))}
                </select>
              </div>

              <div className="select-field">
                <label htmlFor="analysis-limit">
                  Papers to analyse
                </label>

                <select
                  id="analysis-limit"
                  value={papersToAnalyse}
                  onChange={(event) =>
                    setPapersToAnalyse(Number(event.target.value))
                  }
                  disabled={activeRun || submitting}
                >
                  {[3, 5, 8, 10, 12].map((number) => (
                    <option key={number} value={number}>
                      {number}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="research-submit-row">
              <button
                type="submit"
                className="primary-button research-start-button"
                disabled={submitting || activeRun}
              >
                {submitting ? (
                  <Loader2 size={18} className="spin" />
                ) : (
                  <Sparkles size={18} />
                )}

                {submitting
                  ? "Submitting…"
                  : "Start autonomous research"}

                <ArrowRight size={18} />
              </button>

              {activeRun && (
                <button
                  type="button"
                  className="danger-button"
                  onClick={handleCancel}
                  disabled={cancelling}
                >
                  {cancelling ? (
                    <Loader2 size={16} className="spin" />
                  ) : (
                    <Pause size={16} />
                  )}

                  Request cancellation
                </button>
              )}
            </div>
          </form>
        </section>

        {(error || notice) && (
          <div className={error ? "inline-alert" : "inline-notice"}>
            {error || notice}
          </div>
        )}

        {runId && (
          <section
            className="panel live-research-panel"
            id="live-research"
          >
            <div className="panel-heading live-panel-heading">
              <div>
                <div className="eyebrow">
                  <span className="status-pulse" />
                  LIVE EXECUTION
                </div>

                <h3>Research run #{runId}</h3>

                <p className="panel-subtitle">
                  {runDetail.topic || runDetail.run?.topic || topic}
                </p>
              </div>

              <span
                className={`status-badge ${statusClass(runStatus)}`}
              >
                {runStatus === "unknown"
                  ? "Loading status"
                  : runStatus}
              </span>
            </div>

            <div className="live-progress-section">
              <div className="progress-label-row">
                <span>Research workflow</span>
                <strong>{progress}%</strong>
              </div>

              <div className="progress-track">
                <div
                  className="progress-fill"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>

            <div className="live-stats-grid">
              <div className="live-stat">
                <BookOpen size={19} />
                <strong>{discoveredCount}</strong>
                <span>Discovered</span>
              </div>

              <div className="live-stat">
                <Sparkles size={19} />
                <strong>{newCount}</strong>
                <span>New records</span>
              </div>

              <div className="live-stat">
                <CheckCircle2 size={19} />
                <strong>{analysedCount}</strong>
                <span>Analysed</span>
              </div>

              <div className="live-stat">
                <Activity size={19} />
                <strong>{events.length}</strong>
                <span>Events</span>
              </div>
            </div>

            <div className="live-content-grid">
              <section className="live-timeline-section">
                <div className="panel-heading compact-heading">
                  <div>
                    <span className="eyebrow">AGENT PIPELINE</span>
                    <h3>Execution timeline</h3>
                  </div>

                  <span className="small-live-text">
                    Auto-refresh · 2.5s
                  </span>
                </div>

                <div className="execution-timeline">
                  {stages.map((stage, index) => {
                    const info = getStageInfo(stage.id);
                    const currentStatus = info.status;

                    return (
                      <div
                        className={`timeline-item ${currentStatus}`}
                        key={stage.id}
                      >
                        <div className="timeline-marker">
                          {currentStatus === "completed" ? (
                            <Check size={14} />
                          ) : currentStatus === "failed" ? (
                            <X size={14} />
                          ) : currentStatus === "running" ? (
                            <Loader2
                              size={14}
                              className="spin"
                            />
                          ) : (
                            <span>{index + 1}</span>
                          )}
                        </div>

                        <div className="timeline-content">
                          <div className="timeline-title-row">
                            <strong>{stage.label}</strong>

                            <span
                              className={`mini-status ${currentStatus}`}
                            >
                              {currentStatus}
                            </span>
                          </div>

                          <p>
                            {info.message || stage.description}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              <section className="live-events-section">
                <div className="panel-heading compact-heading">
                  <div>
                    <span className="eyebrow">ACTIVITY STREAM</span>
                    <h3>Agent events</h3>
                  </div>
                </div>

                {latestEvents.length === 0 ? (
                  <div className="empty-state compact-empty">
                    <Loader2
                      size={23}
                      className="spin"
                    />
                    <strong>Waiting for agent events</strong>
                    <span>
                      Execution messages will appear here.
                    </span>
                  </div>
                ) : (
                  <div className="event-list">
                    {latestEvents.map((event, index) => (
                      <div
                        className="event-item"
                        key={event.id ?? index}
                      >
                        <span
                          className={`event-dot ${statusClass(
                            String(event.status || "")
                          )}`}
                        />

                        <div>
                          <strong>
                            {eventStage(event) || "Agent"} ·{" "}
                            {event.status || "update"}
                          </strong>

                          <p>{eventMessage(event)}</p>

                          <time>
                            {formatDate(
                              event.created_at ||
                                event.timestamp ||
                                event.time
                            )}
                          </time>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>

            <section className="retrieved-section">
              <div className="panel-heading compact-heading">
                <div>
                  <span className="eyebrow">
                    LIVE DISCOVERY RESULTS
                  </span>

                  <h3>Retrieved academic papers</h3>

                  <p className="panel-subtitle">
                    Actual academic records returned by the backend.
                  </p>
                </div>

                <span className="count-chip">
                  {retrievedPapers.length} displayed
                </span>
              </div>

              {retrievedPapers.length === 0 ? (
                <div className="empty-state retrieved-empty">
                  {activeRun ? (
                    <>
                      <Loader2
                        size={25}
                        className="spin"
                      />

                      <strong>Waiting for retrieved papers…</strong>

                      <span>
                        ScholarFlow is checking the discovery results.
                      </span>
                    </>
                  ) : (
                    <>
                      <BookOpen size={25} />

                      <strong>
                        No paper records in this run response
                      </strong>

                      <span>
                        Open the library to view saved academic records.
                      </span>

                      <button
                        type="button"
                        className="text-button"
                        onClick={() => changeTab("library")}
                      >
                        Open library <ArrowRight size={15} />
                      </button>
                    </>
                  )}
                </div>
              ) : (
                <div className="retrieved-paper-list">
                  {retrievedPapers.map((paper, index) => {
                    const url = getPaperUrl(paper);

                    return (
                      <article
                        className="retrieved-paper-card"
                        key={paper.paper_id ?? paper.id ?? index}
                      >
                        <div className="retrieved-paper-index">
                          {String(index + 1).padStart(2, "0")}
                        </div>

                        <div className="retrieved-paper-main">
                          <div className="paper-card-top">
                            <span className="source-chip">
                              {getPaperSource(paper)}
                            </span>

                            {paper.is_new && (
                              <span className="new-chip">
                                NEW RECORD
                              </span>
                            )}
                          </div>

                          <h4>{getPaperTitle(paper)}</h4>

                          <p className="paper-authors">
                            {getPaperAuthors(paper)}
                          </p>

                          <p className="paper-abstract">
                            {getPaperAbstract(paper)}
                          </p>

                          <div className="paper-meta-row">
                            <span>{paperDate(paper)}</span>

                            {paper.doi && (
                              <span>DOI: {paper.doi}</span>
                            )}
                          </div>
                        </div>

                        <div className="paper-card-actions">
                          <button
                            type="button"
                            className="icon-button"
                            title="View abstract"
                            onClick={() => setSelectedPaper(paper)}
                          >
                            <FileText size={18} />
                          </button>

                          {url && (
                            <a
                              className="icon-button"
                              href={url}
                              target="_blank"
                              rel="noreferrer"
                              aria-label="Open source paper"
                            >
                              <ExternalLink size={18} />
                            </a>
                          )}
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

  // Research library
  function renderLibrary() {
    return (
      <section className="panel library-page-panel">
        <div className="panel-heading">
          <div>
            <span className="eyebrow">
              KNOWLEDGE COLLECTION
            </span>

            <h2>Your research library</h2>

            <p className="panel-subtitle">
              Academic records saved by your research runs.
            </p>
          </div>

          <button
            type="button"
            className="secondary-button"
            onClick={() => void loadLibrary()}
          >
            <Activity size={16} />
            Refresh
          </button>
        </div>

        {loadingLibrary ? (
          <div className="empty-state">
            <Loader2 size={25} className="spin" />
            Loading your library…
          </div>
        ) : library.length === 0 ? (
          <div className="empty-state">
            <BookOpen size={30} />

            <strong>No saved papers yet</strong>

            <span>
              Start an investigation to build your research library.
            </span>

            <button
              type="button"
              className="primary-button"
              onClick={() => changeTab("workspace")}
            >
              Start research <ArrowRight size={16} />
            </button>
          </div>
        ) : (
          <div className="paper-library-grid">
            {library.map((paper, index) => {
              const url = getPaperUrl(paper);

              return (
                <article
                  className="library-paper-card"
                  key={paper.paper_id ?? paper.id ?? index}
                >
                  <div className="paper-card-top">
                    <span className="source-chip">
                      {getPaperSource(paper)}
                    </span>

                    <BookOpen size={18} />
                  </div>

                  <h3>{getPaperTitle(paper)}</h3>

                  <p>{getPaperAbstract(paper)}</p>

                  <div className="library-paper-footer">
                    <span>{paperDate(paper)}</span>

                    {url ? (
                      <a
                        href={url}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Read source <ExternalLink size={13} />
                      </a>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setSelectedPaper(paper)}
                      >
                        View details
                      </button>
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

  // Research reports
  function renderReports() {
    return (
      <section className="panel reports-page-panel">
        <div className="panel-heading">
          <div>
            <span className="eyebrow">RESEARCH ARCHIVE</span>

            <h2>Research reports</h2>

            <p className="panel-subtitle">
              Review your previous autonomous research executions.
            </p>
          </div>

          <button
            type="button"
            className="secondary-button"
            onClick={() => void loadReports()}
          >
            <Activity size={16} />
            Refresh
          </button>
        </div>

        {reports.length === 0 ? (
          <div className="empty-state">
            <FileText size={30} />

            <strong>No reports found</strong>

            <span>
              Research run records will appear here.
            </span>
          </div>
        ) : (
          <div className="report-list">
            {reports.map((report, index) => (
              <article
                className="report-row"
                key={report.id ?? report.run_id ?? index}
              >
                <div className="report-icon">
                  <FileText size={21} />
                </div>

                <div className="report-main">
                  <strong>
                    {report.topic ||
                      report.research_topic ||
                      `Research run #${report.id ?? report.run_id}`}
                  </strong>

                  <span>
                    {formatDate(
                      report.created_at || report.started_at
                    )}
                  </span>
                </div>

                <span
                  className={`status-badge ${statusClass(
                    String(report.status || "")
                  )}`}
                >
                  {report.status || "Unknown"}
                </span>

                <button
                  type="button"
                  className="icon-button"
                  onClick={() => onNavigate("monitor")}
                  title="Open agent monitor"
                >
                  <ArrowRight size={17} />
                </button>
              </article>
            ))}
          </div>
        )}
      </section>
    );
  }

  return (
    <div className="research-page">
      <div className="research-page-heading">
        <div>
          <div className="eyebrow">
            RESEARCH INTELLIGENCE
          </div>

          <h1>
            {tab === "workspace"
              ? "Research workspace"
              : tab === "library"
                ? "Research library"
                : "Research reports"}
          </h1>

          <p>
            {tab === "workspace"
              ? "Discover, analyse and organise academic research."
              : tab === "library"
                ? "Browse your saved academic knowledge."
                : "Review your previous research executions."}
          </p>
        </div>

        <div className="model-pill">
          <Sparkles size={15} />
          Gemini + LangGraph
        </div>
      </div>

      <div className="research-tabs">
        <button
          type="button"
          className={
            tab === "workspace"
              ? "research-tab active"
              : "research-tab"
          }
          onClick={() => changeTab("workspace")}
        >
          <Search size={17} />
          Workspace
        </button>

        <button
          type="button"
          className={
            tab === "library"
              ? "research-tab active"
              : "research-tab"
          }
          onClick={() => changeTab("library")}
        >
          <BookOpen size={17} />
          Library
        </button>

        <button
          type="button"
          className={
            tab === "reports"
              ? "research-tab active"
              : "research-tab"
          }
          onClick={() => changeTab("reports")}
        >
          <FileText size={17} />
          Reports
        </button>
      </div>

      {tab === "workspace" && renderWorkspace()}
      {tab === "library" && renderLibrary()}
      {tab === "reports" && renderReports()}

      {selectedPaper && (
        <div
          className="modal-backdrop"
          onClick={() => setSelectedPaper(null)}
        >
          <div
            className="paper-modal"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="panel-heading">
              <span className="source-chip">
                {getPaperSource(selectedPaper)}
              </span>

              <button
                type="button"
                className="icon-button"
                onClick={() => setSelectedPaper(null)}
                aria-label="Close paper details"
              >
                <X size={20} />
              </button>
            </div>

            <h2>{getPaperTitle(selectedPaper)}</h2>

            <p className="paper-authors">
              {getPaperAuthors(selectedPaper)}
            </p>

            <div className="modal-abstract">
              <span className="eyebrow">
                AVAILABLE ABSTRACT
              </span>

              <p>{getPaperAbstract(selectedPaper)}</p>
            </div>

            <p className="paper-modal-date">
              {paperDate(selectedPaper)}
            </p>

            {getPaperUrl(selectedPaper) && (
              <a
                className="primary-button"
                href={getPaperUrl(selectedPaper)!}
                target="_blank"
                rel="noreferrer"
              >
                Open source <ExternalLink size={16} />
              </a>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
