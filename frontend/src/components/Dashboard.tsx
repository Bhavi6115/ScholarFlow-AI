
"use client";

import { useEffect, useState } from "react";
import {
  Activity,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock3,
  FileText,
  Search,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import {
  asRecords,
  formatDate,
  getPaperTitle,
  getPaperSource,
  getRunHistory,
  getPaperLibrary,
} from "@/lib/api";
import type { Section } from "./Sidebar";

type Props = {
  onNavigate: (section: Section) => void;
};

export default function Dashboard({ onNavigate }: Props) {
  const [runs, setRuns] = useState<any[]>([]);
  const [papers, setPapers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;

    async function load() {
      try {
        const [runResponse, paperResponse] = await Promise.all([
          getRunHistory(50),
          getPaperLibrary(100, 0),
        ]);

        if (!alive) return;

        setRuns(asRecords(runResponse, ["runs", "items", "results", "data"]));
        setPapers(asRecords(paperResponse, ["papers", "items", "results", "data"]));
        setError("");
      } catch (err) {
        if (alive) {
          setError(
            err instanceof Error ? err.message : "Could not load dashboard data."
          );
        }
      } finally {
        if (alive) setLoading(false);
      }
    }

    load();
    const interval = window.setInterval(load, 12000);

    return () => {
      alive = false;
      window.clearInterval(interval);
    };
  }, []);

  const completedRuns = runs.filter(
    (run) => String(run.status).toLowerCase() === "completed"
  ).length;

  const partialRuns = runs.filter(
    (run) => String(run.status).toLowerCase() === "partial"
  ).length;

  const totalDiscovered = runs.reduce(
    (sum, run) =>
      sum + Number(run.discovered_count ?? run.paper_count ?? 0),
    0
  );

  const stats = [
    {
      label: "Research runs",
      value: loading ? "—" : runs.length,
      icon: Activity,
      color: "teal",
      note: "Recorded executions",
    },
    {
      label: "Papers in library",
      value: loading ? "—" : papers.length,
      icon: BookOpen,
      color: "violet",
      note: "Saved academic records",
    },
    {
      label: "Completed runs",
      value: loading ? "—" : completedRuns,
      icon: CheckCircle2,
      color: "blue",
      note: "Successfully completed",
    },
    {
      label: "Partial runs",
      value: loading ? "—" : partialRuns,
      icon: Clock3,
      color: "amber",
      note: "Runs with recorded warnings",
    },
  ];

  return (
    <div className="dashboard-page">
      <section className="welcome-banner">
        <div className="welcome-content">
          <div className="eyebrow">
            <Sparkles size={14} /> AUTONOMOUS RESEARCH INTELLIGENCE
          </div>

          <h1>Your next discovery <span>starts here.</span></h1>

          <p>
            Explore academic research, discover evidence and turn papers into
            organised knowledge with ScholarFlow AI.
          </p>

          <div className="welcome-actions">
            <button
              className="primary-button"
              onClick={() => onNavigate("research")}
            >
              <Sparkles size={17} />
              Start investigating
              <ArrowRight size={17} />
            </button>

            <button
              className="secondary-button"
              onClick={() => onNavigate("library")}
            >
              <BookOpen size={17} />
              Explore library
            </button>
          </div>
        </div>

        <div className="welcome-orb">
          <div className="orb-ring ring-one" />
          <div className="orb-ring ring-two" />
          <div className="orb-core">
            <Sparkles size={38} />
          </div>
          <span className="orb-label">RESEARCH ENGINE</span>
        </div>
      </section>

      {error && <div className="inline-alert">{error}</div>}

      <div className="section-heading">
        <div>
          <span className="eyebrow">OVERVIEW</span>
          <h2>Research at a glance</h2>
        </div>

        <span className="live-label">
          <i /> Synced with your backend
        </span>
      </div>

      <div className="stats-grid">
        {stats.map((stat) => {
          const Icon = stat.icon;

          return (
            <div className="stat-card" key={stat.label}>
              <div className={`stat-icon ${stat.color}`}>
                <Icon size={21} />
              </div>
              <div className="stat-value">
                {stat.value}
                <TrendingUp size={15} />
              </div>
              <strong>{stat.label}</strong>
              <span>{stat.note}</span>
            </div>
          );
        })}
      </div>

      <div className="dashboard-grid">
        <section className="panel recent-runs-panel">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">EXECUTION HISTORY</span>
              <h3>Recent research runs</h3>
            </div>
            <button
              className="text-button"
              onClick={() => onNavigate("monitor")}
            >
              View monitor <ArrowRight size={15} />
            </button>
          </div>

          {loading ? (
            <div className="empty-state">Loading your research runs…</div>
          ) : runs.length === 0 ? (
            <div className="empty-state">
              <Activity size={27} />
              <strong>No research runs yet</strong>
              <span>Start an investigation to see activity here.</span>
            </div>
          ) : (
            <div className="recent-list">
              {runs.slice(0, 6).map((run, index) => (
                <div className="recent-row" key={run.id ?? index}>
                  <div className="recent-row-icon">
                    <FileText size={18} />
                  </div>

                  <div className="recent-row-main">
                    <strong>
                      {run.topic || run.research_topic || `Research run #${run.id}`}
                    </strong>
                    <span>
                      {formatDate(run.created_at || run.started_at)}
                    </span>
                  </div>

                  <span className={`status-badge ${String(run.status || "unknown").toLowerCase()}`}>
                    {run.status || "Unknown"}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="panel quick-panel">
          <span className="eyebrow">QUICK ACTIONS</span>
          <h3>What would you like to do?</h3>

          <button
            className="quick-action"
            onClick={() => onNavigate("research")}
          >
            <span className="quick-action-icon teal">
              <Search size={19} />
            </span>
            <span>
              <strong>Investigate a topic</strong>
              <small>Discover academic papers</small>
            </span>
            <ArrowRight size={16} />
          </button>

          <button
            className="quick-action"
            onClick={() => onNavigate("library")}
          >
            <span className="quick-action-icon violet">
              <BookOpen size={19} />
            </span>
            <span>
              <strong>Browse paper library</strong>
              <small>Explore saved records</small>
            </span>
            <ArrowRight size={16} />
          </button>

          <button
            className="quick-action"
            onClick={() => onNavigate("security")}
          >
            <span className="quick-action-icon blue">
              <CheckCircle2 size={19} />
            </span>
            <span>
              <strong>Review safeguards</strong>
              <small>Inspect ingestion security</small>
            </span>
            <ArrowRight size={16} />
          </button>
        </section>
      </div>

      <section className="panel library-preview">
        <div className="panel-heading">
          <div>
            <span className="eyebrow">KNOWLEDGE BASE</span>
            <h3>Recently indexed papers</h3>
          </div>
          <button
            className="text-button"
            onClick={() => onNavigate("library")}
          >
            Open library <ArrowRight size={15} />
          </button>
        </div>

        {loading ? (
          <div className="empty-state">Loading papers…</div>
        ) : papers.length === 0 ? (
          <div className="empty-state">
            <BookOpen size={27} />
            <strong>Your library is waiting</strong>
            <span>Discovered papers will appear here.</span>
          </div>
        ) : (
          <div className="paper-mini-grid">
            {papers.slice(0, 4).map((paper, index) => (
              <article className="paper-mini-card" key={paper.id ?? index}>
                <div className="paper-card-top">
                  <span className="source-chip">{getPaperSource(paper)}</span>
                  <FileText size={17} />
                </div>
                <h4>{getPaperTitle(paper)}</h4>
                <span className="paper-mini-date">
                  {paper.published_date || paper.publication_date || "Publication date unavailable"}
                </span>
              </article>
            ))}
          </div>
        )}
      </section>

      <div className="dashboard-discovery-note">
        <Sparkles size={16} />
        {loading
          ? "Connecting to your research database…"
          : `${totalDiscovered} discovered paper records reported across the loaded research runs.`}
      </div>
    </div>
  );
}
