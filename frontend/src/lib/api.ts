
const API_BASE = (
  process.env.NEXT_PUBLIC_API_BASE_URL || "http://127.0.0.1:8000"
).replace(/\/$/, "");

export type ApiRecord = Record<string, any>;

export async function apiRequest<T = any>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...options.headers,
    },
    cache: "no-store",
  });

  const text = await response.text();
  let data: any = null;

  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }

  if (!response.ok) {
    const message =
      typeof data === "object" && data
        ? data.detail || data.message || data.error || JSON.stringify(data)
        : data || `Request failed with status ${response.status}`;

    throw new Error(String(message));
  }

  return data as T;
}

export function asRecord(value: any): ApiRecord {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value;
  }
  return {};
}

export function asRecords(
  payload: any,
  keys: string[] = ["items", "results", "papers", "runs", "events", "data"]
): ApiRecord[] {
  if (Array.isArray(payload)) {
    return payload;
  }

  const object = asRecord(payload);

  for (const key of keys) {
    if (Array.isArray(object[key])) {
      return object[key];
    }
  }

  if (object.data && typeof object.data === "object") {
    return asRecords(object.data, keys);
  }

  if (object.result && typeof object.result === "object") {
    return asRecords(object.result, keys);
  }

  return [];
}

export function getRunId(payload: any): string | null {
  const object = asRecord(payload);
  const nested = asRecord(object.run);

  const value =
    object.run_id ??
    object.id ??
    object.research_run_id ??
    nested.run_id ??
    nested.id;

  return value === undefined || value === null ? null : String(value);
}

export function getRunStatus(payload: any): string {
  const object = asRecord(payload);
  const nested = asRecord(object.run);

  return String(
    object.status ??
    nested.status ??
    object.state ??
    nested.state ??
    "unknown"
  ).toLowerCase();
}

export function isTerminalStatus(status: string): boolean {
  return [
    "completed",
    "complete",
    "partial",
    "failed",
    "cancelled",
    "canceled",
    "stopped",
  ].includes(status.toLowerCase());
}

export function getRunPapers(payload: any): ApiRecord[] {
  const object = asRecord(payload);
  const nestedRun = asRecord(object.run);

  const possibleArrays = [
    object.papers,
    object.discovered_papers,
    object.paper_records,
    object.records,
    nestedRun.papers,
    nestedRun.discovered_papers,
    object.result?.papers,
    object.data?.papers,
  ];

  return possibleArrays.find(Array.isArray) || [];
}

export function getRunEvents(payload: any): ApiRecord[] {
  const object = asRecord(payload);
  const nestedRun = asRecord(object.run);

  const possibleArrays = [
    object.events,
    object.execution_events,
    object.timeline,
    nestedRun.events,
    object.data?.events,
  ];

  return possibleArrays.find(Array.isArray) || [];
}

export function getPaperTitle(paper: ApiRecord): string {
  return String(
    paper.title ||
    paper.paper_title ||
    paper.name ||
    "Untitled research paper"
  );
}

export function getPaperSource(paper: ApiRecord): string {
  return String(
    paper.source ||
    paper.source_name ||
    paper.provider ||
    paper.database ||
    "Academic source"
  );
}

export function getPaperAuthors(paper: ApiRecord): string {
  const authors = paper.authors;

  if (Array.isArray(authors)) {
    return authors
      .map((author: any) =>
        typeof author === "string"
          ? author
          : author?.name || author?.display_name || ""
      )
      .filter(Boolean)
      .join(", ");
  }

  return typeof authors === "string" ? authors : "Authors unavailable";
}

export function getPaperUrl(paper: ApiRecord): string | null {
  const value =
    paper.url ||
    paper.paper_url ||
    paper.doi_url ||
    paper.link ||
    paper.pdf_url;

  return typeof value === "string" && value.startsWith("http")
    ? value
    : null;
}

export function getPaperAbstract(paper: ApiRecord): string {
  return String(
    paper.abstract ||
    paper.summary ||
    paper.description ||
    "No abstract was provided by the source."
  );
}

export async function startAgentRun(payload: {
  topic: string;
  sources: string[];
  max_results_per_source: number;
  max_papers_to_analyze: number;
}) {
  return apiRequest<ApiRecord>("/api/v1/agent/runs", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function getRunHistory(limit = 50) {
  return apiRequest<any>(`/api/v1/runs?limit=${limit}`);
}

export async function getPaperLibrary(limit = 100, offset = 0) {
  return apiRequest<any>(
    `/api/v1/papers?limit=${limit}&offset=${offset}`
  );
}

export async function getRunDetail(runId: string | number) {
  return apiRequest<any>(`/api/v1/agent/runs/${runId}`);
}

export async function getRunEventHistory(runId: string | number) {
  return apiRequest<any>(`/api/v1/agent/runs/${runId}/events`);
}

export async function cancelAgentRun(runId: string | number) {
  return apiRequest<any>(`/api/v1/agent/runs/${runId}/cancel`, {
    method: "POST",
  });
}

export function formatDate(value: any): string {
  if (!value) return "Date unavailable";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return String(value);
  }

  return date.toLocaleString([], {
    dateStyle: "medium",
    timeStyle: "short",
  });
}
