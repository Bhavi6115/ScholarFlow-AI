"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertCircle,
  BookOpen,
  Ban,
  CheckCircle2,
  Clock3,
  Loader2,
  RefreshCw,
  Terminal,
} from "lucide-react";
import "./MonitorStatus.css";

import {
  ApiRecord,
  asRecords,
  cancelAgentRun,
  formatDate,
  getRunDetail,
  getRunEventHistory,
  getRunEvents,
  getRunHistory,
  getRunStatus,
  isTerminalStatus,
} from "@/lib/api";

function eventNode(event: ApiRecord): string {
  return String(event.node || event.stage || event.agent || event.step || "Research workflow");
}

function eventStatus(event: ApiRecord): string {
  return String(event.status || event.event_type || event.level || "update").toLowerCase();
}

function eventMessage(event: ApiRecord): string {
  const value =
    event.error_message || event.failure_reason || event.message ||
    event.description || event.detail || event.exception || event.event || event.status;
  if (typeof value === "string" && value.trim()) return value.trim();
  if (value && typeof value === "object") return JSON.stringify(value);
  return "Execution update";
}

function normaliseStatus(value: unknown): string {
  const status = String(value || "unknown").toLowerCase().replace(/[\s-]+/g, "_");
  if (["completed", "complete", "success", "succeeded"].includes(status)) return "completed";
  if (status.includes("fail") || status.includes("error") || status.includes("exception")) return "failed";
  if (status.includes("cancel")) return "cancelled";
  if (["partial", "warning", "completed_with_warnings"].includes(status)) return "warning";
  if (["running", "started", "requested", "in_progress", "processing"].includes(status)) return "running";
  if (["queued", "pending", "created"].includes(status)) return "pending";
  return status;
}

function statusLabel(status: string): string {
  if (status === "completed") return "Completed";
  if (status === "failed") return "Failed";
  if (status === "cancelled") return "Cancelled";
  if (status === "running") return "In progress";
  if (status === "pending") return "Queued";
  if (status === "warning") return "Completed with warnings";
  return "Status unavailable";
}

function getRunTopic(run: ApiRecord): string {
  return String(run.topic || run.research_topic || run.query || "Untitled research investigation");
}

function getRunDate(run: ApiRecord): string | number | null {
  const value =
    run.created_at ||
    run.started_at ||
    run.updated_at ||
    run.completed_at;

  if (typeof value === "string" || typeof value === "number") {
    return value;
  }

  return null;
}

function failureText(detail: ApiRecord, events: ApiRecord[]): string {
  const direct =
    detail.error_message || detail.failure_reason || detail.error || detail.run?.error_message ||
    detail.run?.failure_reason || detail.run?.error || detail.detail;
  if (typeof direct === "string" && direct.trim()) return direct.trim();
  if (direct && typeof direct === "object") return JSON.stringify(direct);

  const failedEvent = [...events].reverse().find((event) => {
    const status = normaliseStatus(eventStatus(event));
    const level = String(event.level || "").toLowerCase();
    return status === "failed" || status === "warning" || level === "error";
  });
  return failedEvent ? eventMessage(failedEvent) : "The research workflow stopped before completing. Check the event timeline for the last successful stage.";
}

function isFailureEvent(event: ApiRecord): boolean {
  const status = normaliseStatus(eventStatus(event));
  const level = String(event.level || event.severity || "").toLowerCase();
  return status === "failed" || level === "error" || level === "fatal";
}

export default function Monitor() {
  const [runs, setRuns] = useState<ApiRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ApiRecord>({});
  const [events, setEvents] = useState<ApiRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState("");

  const selectedStatus = normaliseStatus(getRunStatus(detail));
  const selectedRunActive = Boolean(selectedId) && !isTerminalStatus(getRunStatus(detail));

  const counts = useMemo(() => {
    const statuses = runs.map((run) => normaliseStatus(run.status || run.state));
    return {
      total: runs.length,
      running: statuses.filter((status) => status === "running" || status === "pending").length,
      completed: statuses.filter((status) => status === "completed" || status === "warning").length,
      failed: statuses.filter((status) => status === "failed").length,
    };
  }, [runs]);

  const loadRuns = useCallback(async (showLoader = false) => {
    if (showLoader) setRefreshing(true);
    try {
      const response = await getRunHistory(50);
      const items = asRecords(response, ["runs", "items", "results", "data"]);
      setRuns(items);
      setSelectedId((current) => {
        if (current && items.some((run) => String(run.id ?? run.run_id) === current)) return current;
        const first = items[0];
        return first ? String(first.id ?? first.run_id) : null;
      });
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load research history.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadRuns();
    const interval = window.setInterval(() => void loadRuns(), 8000);
    return () => window.clearInterval(interval);
  }, [loadRuns]);

  useEffect(() => {
    if (!selectedId) {
      setDetail({});
      setEvents([]);
      return;
    }

    let alive = true;
    let busy = false;

    const pollDetail = async () => {
      if (busy || !alive) return;
      busy = true;
      try {
        const [detailResult, eventResult] = await Promise.allSettled([
          getRunDetail(selectedId),
          getRunEventHistory(selectedId),
        ]);

        if (!alive) return;
        if (detailResult.status === "fulfilled") setDetail(detailResult.value);
        if (eventResult.status === "fulfilled") {
          const nextEvents = getRunEvents(eventResult.value);
          if (nextEvents.length) setEvents(nextEvents);
          else if (detailResult.status === "fulfilled") setEvents(getRunEvents(detailResult.value));
        } else if (detailResult.status === "fulfilled") {
          setEvents(getRunEvents(detailResult.value));
        }
      } finally {
        busy = false;
      }
    };

    void pollDetail();
    const interval = window.setInterval(() => void pollDetail(), 3000);
    return () => {
      alive = false;
      window.clearInterval(interval);
    };
  }, [selectedId]);

  async function handleCancel() {
    if (!selectedId) return;
    setCancelling(true);
    setError("");
    try {
      await cancelAgentRun(selectedId);
      await loadRuns(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Cancellation request failed.");
    } finally {
      setCancelling(false);
    }
  }

  const discovered = Number(detail.discovered_count ?? detail.run?.discovered_count ?? detail.paper_count ?? 0);
  const newRecords = Number(detail.new_count ?? detail.run?.new_count ?? 0);
  const selectedRunRecord = runs.find((run) => String(run.id ?? run.run_id) === selectedId) || {};
  const selectedTopic = String(detail.run?.topic || detail.topic || getRunTopic(selectedRunRecord));
  const selectedRunDate = getRunDate(detail.run || selectedRunRecord);
  const failedEvents = events.filter(isFailureEvent);
  const hasFailure = selectedStatus === "failed" || failedEvents.length > 0;
  const issueMessage = useMemo(() => failureText(detail, events), [detail, events]);

  return (
    <div className="monitor-page">
      <div className="monitor-heading">
        <div>
          <div className="eyebrow">RESEARCH ACTIVITY</div>
          <h1>Monitor</h1>
          <p>Track research progress and understand what happened when an investigation stops.</p>
        </div>
        <button className="secondary-button" type="button" onClick={() => void loadRuns(true)} disabled={refreshing}>
          <RefreshCw size={16} className={refreshing ? "spin" : ""} /> Refresh
        </button>
      </div>

      {error && <div className="inline-alert">{error}</div>}

      <div className="monitor-summary-grid">
        <div className="monitor-summary-card"><Activity size={18} /><strong>{counts.total}</strong><span>Investigations</span></div>
        <div className="monitor-summary-card"><Loader2 size={18} /><strong>{counts.running}</strong><span>In progress</span></div>
        <div className="monitor-summary-card"><CheckCircle2 size={18} /><strong>{counts.completed}</strong><span>Completed</span></div>
        <div className="monitor-summary-card"><AlertCircle size={18} /><strong>{counts.failed}</strong><span>Failed</span></div>
      </div>

      <div className="monitor-layout">
        <section className="panel monitor-history">
          <div className="panel-heading">
            <div><span className="eyebrow">RECENT ACTIVITY</span><h3>Research history</h3></div>
            <span className="count-chip">{runs.length} total</span>
          </div>

          {loading ? (
            <div className="empty-state"><Loader2 size={23} className="spin" /> Loading research history…</div>
          ) : runs.length === 0 ? (
            <div className="empty-state"><Activity size={28} /><strong>No research activity yet</strong><span>Start an investigation to see its progress here.</span></div>
          ) : (
            <div className="monitor-run-list">
              {runs.map((run, index) => {
                const id = String(run.id ?? run.run_id ?? index);
                const selected = id === selectedId;
                const status = normaliseStatus(run.status || run.state);
                return (
                  <button key={id} type="button" className={`monitor-run-item ${selected ? "selected" : ""}`} onClick={() => setSelectedId(id)}>
                    <div className="monitor-run-top">
                      <strong>{getRunTopic(run)}</strong>
                      <span className={`status-badge ${status}`}>{statusLabel(status)}</span>
                    </div>
                    <div className="monitor-run-meta">
                      <span>{Number(run.discovered_count ?? run.paper_count ?? 0)} papers found</span>
                      <span>{formatDate(getRunDate(run))}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        <div className="monitor-detail-column">
          {!selectedId ? (
            <section className="panel empty-state"><Activity size={30} /><strong>Select an investigation</strong><span>Its progress and execution details will appear here.</span></section>
          ) : (
            <>
              <section className="panel monitor-overview">
                <div className="panel-heading">
                  <div><span className="eyebrow">INVESTIGATION DETAILS</span><h2>{selectedTopic}</h2></div>
                  <span className={`status-badge ${selectedStatus}`}>{statusLabel(selectedStatus)}</span>
                </div>
                {selectedRunDate && <p className="monitor-selected-date">Started {formatDate(selectedRunDate)}</p>}

                <div className="monitor-stats">
                  <div><BookOpen size={19} /><strong>{discovered}</strong><span>Discovered</span></div>
                  <div><CheckCircle2 size={19} /><strong>{newRecords}</strong><span>New records</span></div>
                  <div><Activity size={19} /><strong>{events.length}</strong><span>Updates</span></div>
                </div>

                {hasFailure && (
                  <div className="monitor-failure-panel">
                    <div className="monitor-failure-heading"><AlertCircle size={18} /><strong>{selectedStatus === "failed" ? "Investigation failed" : "A workflow step reported an error"}</strong></div>
                    <p>{issueMessage}</p>
                    <small>{failedEvents.length > 0 ? `${failedEvents.length} failed event${failedEvents.length === 1 ? "" : "s"} recorded.` : "No successful completion was recorded."} To try again, start a new investigation from Explore Literature.</small>
                  </div>
                )}

                {selectedRunActive && (
                  <button className="danger-button" type="button" onClick={() => void handleCancel()} disabled={cancelling}>
                    {cancelling ? <Loader2 size={16} className="spin" /> : <Ban size={16} />}
                    Request cancellation
                  </button>
                )}
              </section>

              <section className="panel monitor-events">
                <div className="panel-heading"><div><span className="eyebrow">WORKFLOW LOG</span><h3>What happened</h3></div><Terminal size={19} /></div>
                {events.length === 0 ? (
                  <div className="empty-state"><Clock3 size={24} /><strong>Waiting for updates</strong><span>Progress messages will appear as the investigation runs.</span></div>
                ) : (
                  <div className="monitor-event-list">
                    {events.map((event, index) => {
                      const status = normaliseStatus(eventStatus(event));
                      return (
                        <div className="monitor-event" key={event.id ?? index}>
                          <span className={`event-dot ${status}`} />
                          <div>
                            <div className="monitor-event-top"><strong>{eventNode(event)}</strong><span className={`mini-status ${status}`}>{statusLabel(status)}</span></div>
                            <p>{eventMessage(event)}</p>
                            <time>{formatDate(event.created_at || event.timestamp || event.time)}</time>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
