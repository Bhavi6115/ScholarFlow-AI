"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowLeftRight, BookOpen, ChevronRight, Clock3, FileSearch, Loader2 } from "lucide-react";
import { formatDate, getSavedComparisons } from "@/lib/api";
import type { SavedPaperComparison } from "@/lib/api";
import "./EvidenceNotebook.css";

const PENDING_SAVED_COMPARISON_KEY = "scholarflow_pending_saved_comparison_id";

type Props = {
  onOpenEvidence: () => void;
};

function paperTitle(paper: Record<string, any> | undefined, fallback: string): string {
  const title = paper?.title ?? paper?.paper_title ?? paper?.name;
  return typeof title === "string" && title.trim() ? title.trim() : fallback;
}

function paperSource(paper: Record<string, any> | undefined): string {
  const sources = paper?.sources;
  if (Array.isArray(sources) && sources.length) return sources.join(" · ");
  if (typeof paper?.source === "string" && paper.source.trim()) return paper.source;
  if (typeof paper?.venue === "string" && paper.venue.trim()) return paper.venue;
  return "Research library";
}

export default function EvidenceNotebook({ onOpenEvidence }: Props) {
  const [comparison, setComparison] = useState<SavedPaperComparison | null>(null);
  const [comparisonCount, setComparisonCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const loadLatest = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const comparisons = await getSavedComparisons(20);
      setComparisonCount(comparisons.length);
      setComparison(comparisons[0] ?? null);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Could not load saved comparisons.");
      setComparison(null);
      setComparisonCount(0);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadLatest();
  }, [loadLatest]);

  function openLatestComparison() {
    if (comparison && typeof window !== "undefined") {
      window.localStorage.setItem(PENDING_SAVED_COMPARISON_KEY, String(comparison.id));
    }
    onOpenEvidence();
  }

  return (
    <section className="panel dashboard-evidence-notebook">
      <div className="dashboard-evidence-heading">
        <div>
          <span className="eyebrow">EVIDENCE NOTEBOOK</span>
          <h2>Paper comparisons</h2>
          <p className="dashboard-evidence-subtitle">A clear record of how two analysed studies relate.</p>
        </div>
        <div className="dashboard-evidence-count" aria-label={`${comparisonCount} saved comparisons`}>
          <FileSearch size={15} />
          <strong>{comparisonCount}</strong>
          <span>saved</span>
        </div>
      </div>

      {loading ? (
        <div className="dashboard-evidence-state">
          <Loader2 size={20} className="spin" />
          <span>Loading your saved comparisons…</span>
        </div>
      ) : comparison ? (
        <article className="dashboard-evidence-feature">
          <div className="dashboard-evidence-feature-top">
            <span className="dashboard-evidence-label">LATEST SAVED COMPARISON</span>
            <span className="dashboard-evidence-date"><Clock3 size={12} /> {formatDate(comparison.created_at)}</span>
          </div>

          <div className="dashboard-evidence-papers">
            <div className="dashboard-evidence-paper">
              <span className="dashboard-evidence-paper-label">PAPER A</span>
              <strong title={paperTitle(comparison.first_paper, "First paper")}>
                {paperTitle(comparison.first_paper, "First paper")}
              </strong>
              <small>{paperSource(comparison.first_paper)}</small>
            </div>
            <div className="dashboard-evidence-versus" aria-hidden="true">
              <ArrowLeftRight size={17} />
              <span>VS</span>
            </div>
            <div className="dashboard-evidence-paper">
              <span className="dashboard-evidence-paper-label">PAPER B</span>
              <strong title={paperTitle(comparison.second_paper, "Second paper")}>
                {paperTitle(comparison.second_paper, "Second paper")}
              </strong>
              <small>{paperSource(comparison.second_paper)}</small>
            </div>
          </div>

          <div className="dashboard-evidence-feature-footer">
            <span>{comparison.title || "Saved paper-to-paper review"}</span>
            <button type="button" onClick={openLatestComparison}>
              Inspect comparison <ChevronRight size={15} />
            </button>
          </div>
        </article>
      ) : (
        <div className="dashboard-evidence-empty">
          <div className="dashboard-evidence-empty-icon"><BookOpen size={21} /></div>
          <div>
            <strong>Your evidence notebook is ready</strong>
            <p>{loadError || "Compare two completed paper analyses and save the result. Your latest paper-to-paper review will appear here."}</p>
          </div>
          <button type="button" onClick={onOpenEvidence}>Open Evidence <ChevronRight size={15} /></button>
        </div>
      )}
    </section>
  );
}
