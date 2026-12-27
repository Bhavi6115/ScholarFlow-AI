
"use client";

import { useEffect, useState } from "react";
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  FileSearch,
  FileText,
  Library,
  Search,
} from "lucide-react";

import {
  asRecord,
  asRecords,
  invalidateApiCache,
  formatDate,
  getDriftReports,
  getPaperAuthors,
  getPaperTitle,
  getPaperUrl,
  getPaperLibrary,
  getRunHistory,
} from "@/lib/api";

import type { Section } from "./Sidebar";

type Props = {
  onNavigate: (section: Section) => void;
};

type RecentRun = {
  id: number;
  topic: string;
  status: string;
  discovered_count: number;
  started_at?: string;
  completed_at?: string | null;
};

type RecentPaper = {
  id: number;
  title?: string;
  abstract?: string;
  published_date?: string | null;
  authors?: string[];
  venue?: string | null;
  url?: string | null;
};

type RecentReport = {
  id: number;
  topic_key: string;
  previous_run_id: number;
  current_run_id: number;
  summary: string;
  created_at: string;
};

function statusLabel(status: string) {
  const labels: Record<string, string> = {
    completed: "Completed",
    partial: "Partially completed",
    running: "In progress",
    failed: "Failed",
    cancelled: "Cancelled",
  };

  return labels[status.toLowerCase()] || status;
}

function cleanTopic(value: string) {
  return value.replace(/\s+/g, " ").trim();
}

export default function Dashboard({ onNavigate }: Props) {
  const [runs, setRuns] = useState<RecentRun[]>([]);
  const [papers, setPapers] = useState<RecentPaper[]>([]);
  const [paperTotal, setPaperTotal] = useState(0);
  const [reports, setReports] = useState<RecentReport[]>([]);
  const [reportTotal, setReportTotal] = useState(0);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;

    async function loadDashboard() {
      try {
        const [runResult, paperResult, driftResult] =
          await Promise.allSettled([
            getRunHistory(50),
            getPaperLibrary(100, 0),
            getDriftReports(20),
          ]);

        if (!alive) return;

        if (runResult.status === "fulfilled") {
          setRuns(
            asRecords(runResult.value, [
              "runs",
              "items",
              "results",
              "data",
            ]) as RecentRun[]
          );
        }

        if (paperResult.status === "fulfilled") {
          const response = paperResult.value;
          const record = asRecord(response);

          setPapers(
            asRecords(response, [
              "papers",
              "items",
              "results",
              "data",
            ]) as RecentPaper[]
          );

          setPaperTotal(
            Number(
              record.total ??
                asRecords(response).length
            )
          );
        }

        if (driftResult.status === "fulfilled") {
          setReports(driftResult.value.items || []);

          setReportTotal(
            Number(driftResult.value.total || 0)
          );
        }

        const failures = [
          runResult,
          paperResult,
          driftResult,
        ].filter((item) => item.status === "rejected");

        if (failures.length === 3) {
          setError(
            "The research library could not be reached. Check that the API is running."
          );
        } else {
          setError("");
        }
      } catch (err) {
        if (alive) {
          setError(
            err instanceof Error
              ? err.message
              : "Could not load your research desk."
          );
        }
      } finally {
        if (alive) setLoading(false);
      }
    }

    const handleResearchUpdated = () => {
      invalidateApiCache();
      void loadDashboard();
    };

    window.addEventListener("scholarflow:research-updated", handleResearchUpdated);
    void loadDashboard();

    return () => {
      alive = false;
      window.removeEventListener("scholarflow:research-updated", handleResearchUpdated);
    };
  }, []);

  const completedRuns = runs.filter(
    (run) => run.status?.toLowerCase() === "completed"
  ).length;

  const stats = [
    {
      label: "Research investigations",
      value: loading ? "—" : runs.length,
      note: "Questions explored",
      icon: Search,
    },
    {
      label: "Papers collected",
      value: loading ? "—" : paperTotal,
      note: "In your literature library",
      icon: BookOpen,
    },
    {
      label: "Completed studies",
      value: loading ? "—" : completedRuns,
      note: "Successfully saved runs",
      icon: CheckCircle2,
    },
    {
      label: "Evidence comparisons",
      value: loading ? "—" : reportTotal,
      note: "Research changes recorded",
      icon: FileSearch,
    },
  ];

  const latestRuns = runs.slice(0, 4);
  const latestPapers = papers.slice(0, 4);
  const latestReport = reports[0];

  return (
    <div className="desk-page">

      {/* Dashboard background animation */}
      <style jsx global>{`
        .desk-page {
          position: relative !important;
          isolation: isolate !important;
          background: transparent !important;
          overflow: visible !important;
        }

        .desk-ambient-background {
          position: absolute;
          inset: -35px -40px;
          z-index: 0;
          pointer-events: none;
          overflow: hidden;
          background:
            radial-gradient(
              ellipse at 15% 15%,
              rgba(83, 105, 146, 0.20),
              transparent 48%
            ),
            radial-gradient(
              ellipse at 85% 75%,
              rgba(129, 107, 156, 0.19),
              transparent 46%
            ),
            radial-gradient(
              ellipse at 48% 95%,
              rgba(83, 105, 146, 0.12),
              transparent 48%
            );
          background-size: 180% 180%;
          animation: scholarflowDashboardDrift 16s ease-in-out infinite alternate;
        }

        .desk-page > *:not(.desk-ambient-background):not(style) {
          position: relative;
          z-index: 1;
        }

        @keyframes scholarflowDashboardDrift {
          0% {
            background-position: 0% 0%;
          }
          50% {
            background-position: 100% 45%;
          }
          100% {
            background-position: 10% 100%;
          }
        }

        @media (prefers-reduced-motion: reduce) {
          .desk-ambient-background {
            animation: none;
          }
        }
      `}</style>

      <div
        className="desk-ambient-background"
        aria-hidden="true"
      />

      {/* Welcome section */}
      <section className="desk-welcome">
        <div className="desk-welcome-copy">
          <div className="desk-kicker">
            <span className="desk-kicker-line" />
            YOUR ACADEMIC WORKSPACE
          </div>

          <h1>
            A space for
            <br />
            deeper <em>research.</em>
          </h1>

          <p>
            Explore scholarly literature, organise your sources
            and follow how research evidence develops.
            Your research, thoughtfully brought together.
          </p>

          <div className="desk-welcome-actions">
            <button
              className="desk-primary-button"
              onClick={() => onNavigate("research")}
            >
              <Search size={16} />
              Explore literature
              <ArrowRight size={16} />
            </button>

            <button
              className="desk-secondary-button"
              onClick={() => onNavigate("library")}
            >
              <Library size={16} />
              My library
            </button>
          </div>
        </div>

        <div className="desk-welcome-note">
          <div className="desk-note-top">
            <span>FIELD NOTE · 001</span>
            <BookOpen size={17} />
          </div>

          <div className="desk-note-rule" />

          <p className="desk-note-quote">
            Good research begins with a question worth pursuing.
          </p>

          <div className="desk-note-bottom">
            <span>OBSERVE</span>
            <span>COMPARE</span>
            <span>UNDERSTAND</span>
          </div>
        </div>
      </section>

      {error && (
        <div className="desk-error">
          {error}
        </div>
      )}

      {/* Research overview */}
      <section className="desk-overview-section">
        <div className="desk-section-heading">
          <div>
            <span className="desk-kicker">AT A GLANCE</span>
            <h2>Your research record</h2>
          </div>

          <span className="desk-updated">
            <span />
            Live library data
          </span>
        </div>

        <div className="desk-stat-grid">
          {stats.map((stat, index) => {
            const Icon = stat.icon;

            return (
              <article
                className="desk-stat"
                key={stat.label}
              >
                <div className={`desk-stat-symbol symbol-${index}`}>
                  <Icon size={19} strokeWidth={1.7} />
                </div>

                <div className="desk-stat-number">
                  {stat.value}
                </div>

                <strong>{stat.label}</strong>

                <span>{stat.note}</span>
              </article>
            );
          })}
        </div>
      </section>

      {/* Recent research and evidence */}
      <div className="desk-content-grid">
        <section className="desk-section desk-recent-section">
          <div className="desk-section-heading">
            <div>
              <span className="desk-kicker">YOUR NOTEBOOK</span>
              <h2>Recent investigations</h2>
            </div>

            <button
              className="desk-text-link"
              onClick={() => onNavigate("reports")}
            >
              All studies <ArrowRight size={14} />
            </button>
          </div>

          {loading ? (
            <div className="desk-empty">
              Loading investigations…
            </div>
          ) : latestRuns.length === 0 ? (
            <div className="desk-empty">
              <Search size={25} />
              <strong>Your first investigation starts here.</strong>
              <span>
                Explore a research question to begin building your notebook.
              </span>

              <button
                className="desk-text-link"
                onClick={() => onNavigate("research")}
              >
                Start an investigation <ArrowRight size={14} />
              </button>
            </div>
          ) : (
            <div className="desk-investigation-list">
              {latestRuns.map((run) => (
                <button
                  type="button"
                  className="desk-investigation-row"
                  key={run.id}
                  onClick={() => onNavigate("reports")}
                >
                  <div className="desk-investigation-index">
                    {String(run.id).padStart(2, "0")}
                  </div>

                  <div className="desk-investigation-copy">
                    <strong>{cleanTopic(run.topic)}</strong>

                    <span>
                      {Number(run.discovered_count || 0)} papers collected
                      <span className="desk-meta-dot">·</span>
                      {formatDate(run.started_at)}
                    </span>
                  </div>

                  <span
                    className={`desk-run-status ${run.status}`}
                  >
                    {statusLabel(run.status)}
                  </span>

                  <ChevronRight size={17} />
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="desk-section desk-evidence-section">
          <div className="desk-section-heading">
            <div>
              <span className="desk-kicker">EVIDENCE NOTEBOOK</span>
              <h2>Research evolution</h2>
            </div>

            <FileSearch size={19} />
          </div>

          {!loading && latestReport ? (
            <div className="desk-evidence-card">
              <div className="desk-evidence-card-top">
                <span>COMPARISON #{latestReport.id}</span>
                <CheckCircle2 size={17} />
              </div>

              <h3>{latestReport.topic_key}</h3>

              <div className="desk-evidence-runs">
                <span>Run #{latestReport.previous_run_id}</span>
                <ArrowRight size={14} />
                <span>Run #{latestReport.current_run_id}</span>
              </div>

              <p>{latestReport.summary}</p>

              <button
                className="desk-evidence-link"
                onClick={() => onNavigate("evidence")}
              >
                Inspect evidence changes
                <ArrowRight size={15} />
              </button>
            </div>
          ) : (
            <div className="desk-evidence-empty">
              <div className="desk-empty-icon">
                <FileSearch size={22} />
              </div>

              <strong>No evidence comparisons yet</strong>

              <p>
                Once you revisit a research topic, its earlier and
                newer claim snapshots can be compared here.
              </p>

              <button
                className="desk-text-link"
                onClick={() => onNavigate("evidence")}
              >
                Open evidence notebook
                <ArrowRight size={14} />
              </button>
            </div>
          )}
        </section>
      </div>

      {/* Recently collected literature */}
      <section className="desk-section desk-library-section">
        <div className="desk-section-heading">
          <div>
            <span className="desk-kicker">READING SHELF</span>
            <h2>Recently collected literature</h2>
          </div>

          <button
            className="desk-text-link"
            onClick={() => onNavigate("library")}
          >
            Browse library <ArrowRight size={14} />
          </button>
        </div>

        {loading ? (
          <div className="desk-empty">
            Loading your reading shelf…
          </div>
        ) : latestPapers.length === 0 ? (
          <div className="desk-empty">
            <BookOpen size={25} />
            <strong>Your reading shelf is empty.</strong>
            <span>Discovered papers will appear here.</span>
          </div>
        ) : (
          <div className="desk-paper-grid">
            {latestPapers.map((paper, index) => {
              const paperUrl = getPaperUrl(paper);

              const CardContent = (
                <>
                  <div className="desk-paper-top">
                    <span>
                      PAPER {String(index + 1).padStart(2, "0")}
                    </span>
                    <FileText size={17} />
                  </div>

                  <h3>{getPaperTitle(paper)}</h3>

                  <p className="desk-paper-authors">
                    {getPaperAuthors(paper)}
                  </p>

                  <div className="desk-paper-bottom">
                    <span>
                      {paper.published_date || "Date unavailable"}
                    </span>

                    <ChevronRight size={15} />
                  </div>
                </>
              );

              return paperUrl ? (
                <a
                  className="desk-paper-card"
                  href={paperUrl}
                  target="_blank"
                  rel="noreferrer"
                  key={paper.id}
                >
                  {CardContent}
                </a>
              ) : (
                <article
                  className="desk-paper-card"
                  key={paper.id}
                >
                  {CardContent}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Dashboard footer note */}
      <section className="desk-bottom-note">
        <div>
          <CalendarDays size={18} />
          <span>
            A clear record of what you explore, collect and compare.
          </span>
        </div>

        <button
          onClick={() => onNavigate("research")}
        >
          Begin a new inquiry <ArrowRight size={14} />
        </button>
      </section>
    </div>
  );
}
