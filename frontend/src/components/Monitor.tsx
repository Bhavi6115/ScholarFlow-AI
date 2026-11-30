
"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  ArrowRight,
  Ban,
  CheckCircle2,
  Clock3,
  Loader2,
  RefreshCw,
  Terminal,
} from "lucide-react";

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

function eventNode(event: ApiRecord) {
  return String(
    event.node || event.stage || event.agent || event.step || "Agent"
  );
}

function eventMessage(event: ApiRecord) {
  return String(
    event.message || event.description || event.detail || event.status || "Execution update"
  );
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

  const selectedStatus = getRunStatus(detail);
  const selectedRunActive =
    Boolean(selectedId) && !isTerminalStatus(selectedStatus);

  const loadRuns = useCallback(async (showLoader = false) => {
    if (showLoader) setRefreshing(true);

    try {
      const response = await getRunHistory(50);
      const items = asRecords(response, ["runs", "items", "results", "data"]);

      setRuns(items);

      setSelectedId((current) => {
        if (current && items.some(
          (run) => String(run.id ?? run.run_id) === current
        )) {
          return current;
        }

        const first = items[0];
        return first
          ? String(first.id ?? first.run_id)
          : null;
      });

      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load run history.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadRuns();
    const interval = window.setInterval(() => loadRuns(), 8000);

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

      const [detailResult, eventResult] = await Promise.allSettled([
        getRunDetail(selectedId),
        getRunEventHistory(selectedId),
      ]);

      if (alive) {
        if (detailResult.status === "fulfilled") {
          setDetail(detailResult.value);
        }

        if (eventResult.status === "fulfilled") {
          const nextEvents = getRunEvents(eventResult.value);
          if (nextEvents.length) {
            setEvents(nextEvents);
          } else if (detailResult.status === "fulfilled") {
            setEvents(getRunEvents(detailResult.value));
          }
        } else if (detailResult.status === "fulfilled") {
          setEvents(getRunEvents(detailResult.value));
        }
      }

      busy = false;
    };

    pollDetail();
    const interval = window.setInterval(pollDetail, 3000);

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
      setError(err instanceof Error ? err.message : "Cancellation failed.");
    } finally {
      setCancelling(false);
    }
  }

  const discovered = Number(
    detail.discovered_count ??
    detail.run?.discovered_count ??
    detail.paper_count ??
    0
  );

  const newRecords = Number(
    detail.new_count ??
    detail.run?.new_count ??
    0
  );

  return (
    <div className="monitor-page">
      <div className="monitor-heading">
        <div>
          <div className="eyebrow">AUTONOMOUS EXECUTION</div>
          <h1>Agent monitor</h1>
          <p>Inspect research runs, stage updates and execution events.</p>
        </div>

        <button
          className="secondary-button"
          onClick={() => loadRuns(true)}
          disabled={refreshing}
        >
          <RefreshCw size={16} className={refreshing ? "spin" : ""} />
          Refresh
        </button>
      </div>

      {error && <div className="inline-alert">{error}</div>}

      <div className="monitor-layout">
        <section className="panel monitor-history">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">EXECUTION HISTORY</span>
              <h3>Research runs</h3>
            </div>
            <span className="count-chip">{runs.length} runs</span>
          </div>

          {loading ? (
            <div className="empty-state">
              <Loader2 size={23} className="spin" />
              Loading execution history…
            </div>
          ) : runs.length === 0 ? (
            <div className="empty-state">
              <Activity size={28} />
              <strong>No execution history</strong>
              <span>Start research to create your first run.</span>
            </div>
          ) : (
            <div className="monitor-run-list">
              {runs.map((run, index) => {
                const id = String(run.id ?? run.run_id ?? index);
                const selected = id === selectedId;
                const status = String(run.status || "unknown").toLowerCase();

                return (
                  <button
                    key={id}
                    className={`monitor-run-item ${selected ? "selected" : ""}`}
                    onClick={() => setSelectedId(id)}
                  >
                    <div className="monitor-run-top">
                      <strong>Run #{id}</strong>
                      <span className={`status-badge ${status}`}>
                        {status}
                      </span>
                    </div>

                    <p>{run.topic || run.research_topic || "Untitled research run"}</p>

                    <div className="monitor-run-meta">
                      <span>{Number(run.discovered_count ?? run.paper_count ?? 0)} papers</span>
                      <span>{formatDate(run.created_at || run.started_at)}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        <div className="monitor-detail-column">
          {!selectedId ? (
            <section className="panel empty-state">
              <Activity size={30} />
              <strong>Select a research run</strong>
              <span>Its live execution details will appear here.</span>
            </section>
          ) : (
            <>
              <section className="panel monitor-overview">
                <div className="panel-heading">
                  <div>
                    <span className="eyebrow">SELECTED EXECUTION</span>
                    <h2>Run #{selectedId}</h2>
                  </div>
                  <span className={`status-badge ${selectedStatus}`}>
                    {selectedStatus}
                  </span>
                </div>

                <h3 className="monitor-topic">
                  {detail.topic ||
                    detail.run?.topic ||
                    runs.find(
                      (run) => String(run.id ?? run.run_id) === selectedId
                    )?.topic ||
                    "Research run"}
                </h3>

                <div className="monitor-stats">
                  <div>
                    <BookOpenIcon />
                    <strong>{discovered}</strong>
                    <span>Discovered</span>
                  </div>
                  <div>
                    <CheckCircle2 size={19} />
                    <strong>{newRecords}</strong>
                    <span>New records</span>
                  </div>
                  <div>
                    <Activity size={19} />
                    <strong>{events.length}</strong>
                    <span>Events</span>
                  </div>
                </div>

                {selectedRunActive && (
                  <button
                    className="danger-button"
                    onClick={handleCancel}
                    disabled={cancelling}
                  >
                    {cancelling ? (
                      <Loader2 size={16} className="spin" />
                    ) : (
                      <Ban size={16} />
                    )}
                    Request cancellation
                  </button>
                )}
              </section>

              <section className="panel monitor-events">
                <div className="panel-heading">
                  <div>
                    <span className="eyebrow">EVENT LOG</span>
                    <h3>Execution timeline</h3>
                  </div>
                  <Terminal size={19} />
                </div>

                {events.length === 0 ? (
                  <div className="empty-state">
                    <Clock3 size={24} />
                    <strong>Waiting for execution events</strong>
                    <span>Run events will appear as they are recorded.</span>
                  </div>
                ) : (
                  <div className="monitor-event-list">
                    {events.map((event, index) => {
                      const status = String(event.status || "update").toLowerCase();

                      return (
                        <div className="monitor-event" key={event.id ?? index}>
                          <span className={`event-dot ${status}`} />
                          <div>
                            <div className="monitor-event-top">
                              <strong>{eventNode(event)}</strong>
                              <span className={`mini-status ${status}`}>
                                {status}
                              </span>
                            </div>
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

function BookOpenIcon() {
  return <Activity size={19} />;
}
