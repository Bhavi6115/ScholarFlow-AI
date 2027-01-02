import type {
  DriftClaimDetail,
  DriftClaimsListResponse,
  DriftReportDetail,
  DriftReportsListResponse,
} from "@/types/api";

import { getSupabaseBrowserClient } from "@/lib/supabase";

const API_BASE = (
  process.env.NEXT_PUBLIC_API_BASE_URL || "http://127.0.0.1:8000"
).replace(/\/$/, "");


type CachedApiEntry = {
  expiresAt: number;
  value: unknown;
};

const apiGetCache = new Map<string, CachedApiEntry>();
const apiGetInFlight = new Map<string, Promise<unknown>>();

export function invalidateApiCache(prefix?: string): void {
  if (!prefix) {
    apiGetCache.clear();
    apiGetInFlight.clear();
    return;
  }

  const matches = (key: string) => key.startsWith(prefix) || key.includes(`:${prefix}`);

  for (const key of apiGetCache.keys()) {
    if (matches(key)) apiGetCache.delete(key);
  }
  for (const key of apiGetInFlight.keys()) {
    if (matches(key)) apiGetInFlight.delete(key);
  }
}


export async function cachedGet<T>(
  path: string,
  ttlMs = 20_000
): Promise<T> {
  const {
    data: { session },
  } = await getSupabaseBrowserClient().auth.getSession();
  const cacheKey = `${session?.user.id ?? "anonymous"}:${path}`;

  const cached = apiGetCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value as T;
  }
  if (cached) apiGetCache.delete(cacheKey);

  const existingRequest = apiGetInFlight.get(cacheKey);
  if (existingRequest) return existingRequest as Promise<T>;

  const request = apiRequest<T>(path)
    .then((value) => {
      apiGetCache.set(cacheKey, {
        value,
        expiresAt: Date.now() + ttlMs,
      });
      return value;
    })
    .finally(() => {
      if (apiGetInFlight.get(cacheKey) === request) {
        apiGetInFlight.delete(cacheKey);
      }
    });

  apiGetInFlight.set(cacheKey, request);
  return request;
}


export type ApiRecord = Record<string, any>;

export type SavedPaperComparison = {
  id: number;
  title: string;
  first_paper_id: number;
  second_paper_id: number;
  first_paper: ApiRecord;
  first_analysis: ApiRecord;
  second_paper: ApiRecord;
  second_analysis: ApiRecord;
  created_at: string;
  updated_at: string;
};

export async function apiRequest<T = any>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const supabase = getSupabaseBrowserClient();
  const {
    data: { session },
    error: sessionError,
  } = await supabase.auth.getSession();

  if (sessionError) {
    throw new Error(`Could not read your sign-in session: ${sessionError.message}`);
  }

  const headers = new Headers(options.headers);
  const isFormData =
    typeof FormData !== "undefined" && options.body instanceof FormData;
  if (options.body && !isFormData && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (session?.access_token) {
    headers.set("Authorization", `Bearer ${session.access_token}`);
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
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

  if ((options.method || "GET").toUpperCase() !== "GET") {
    invalidateApiCache();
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
  keys: string[] = [
    "items",
    "results",
    "papers",
    "runs",
    "events",
    "data",
  ]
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

  return value === undefined || value === null
    ? null
    : String(value);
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
  const sources = [
    ...(Array.isArray(paper.sources) ? paper.sources : []),
    ...(Array.isArray(paper.source_names) ? paper.source_names : []),
  ].map((source: any) => String(source).toLowerCase());

  if (
    sources.some(
      (source) => source.includes("upload")
    ) ||
    String(paper.identity_key || "").startsWith("upload:")
  ) {
    return "Uploaded";
  }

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

  return typeof authors === "string"
    ? authors
    : "Authors unavailable";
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

/* Autonomous Research API */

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
  return cachedGet<any>(`/api/v1/runs?limit=${limit}`);
}

export async function getPaperLibrary(limit = 100, offset = 0) {
  return cachedGet<any>(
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

/* Uploaded Paper Investigation API */

export async function investigatePaper(paperId: number) {
  return apiRequest<any>(
    `/api/v1/papers/${paperId}/investigate`,
    {
      method: "POST",
    }
  );
}

export async function getPaperInvestigation(paperId: number) {
  return cachedGet<any>(
    `/api/v1/papers/${paperId}/investigation`
  );
}

/* Saved Paper Comparisons and Analysis Deletion */

export async function getSavedComparisons(
  limit = 50
): Promise<SavedPaperComparison[]> {
  return cachedGet<SavedPaperComparison[]>(
    `/api/v1/comparisons?limit=${limit}`
  );
}

export async function getSavedComparison(
  comparisonId: number
): Promise<SavedPaperComparison> {
  return apiRequest<SavedPaperComparison>(
    `/api/v1/comparisons/${comparisonId}`
  );
}

export async function savePaperComparison(payload: {
  first_paper_id: number;
  second_paper_id: number;
  title?: string;
}): Promise<SavedPaperComparison> {
  return apiRequest<SavedPaperComparison>("/api/v1/comparisons", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function deleteSavedComparison(
  comparisonId: number
): Promise<{ deleted: boolean; comparison_id: number }> {
  return apiRequest(`/api/v1/comparisons/${comparisonId}`, {
    method: "DELETE",
  });
}

export async function deletePaperAnalysis(
  paperId: number
): Promise<{
  deleted: boolean;
  paper_id: number;
  deleted_comparisons: number;
}> {
  return apiRequest(`/api/v1/analyses/${paperId}`, {
    method: "DELETE",
  });
}

/* Evidence Drift API */

export async function getDriftReports(
  limit = 50
): Promise<DriftReportsListResponse> {
  return cachedGet<DriftReportsListResponse>(
    `/api/v1/drift/reports?limit=${limit}`
  );
}

export async function getDriftReportDetail(
  reportId: number
): Promise<DriftReportDetail> {
  return cachedGet<DriftReportDetail>(
    `/api/v1/drift/reports/${reportId}`
  );
}

export async function getDriftClaims(params: {
  runId?: number;
  limit?: number;
  offset?: number;
} = {}): Promise<DriftClaimsListResponse> {
  const query = new URLSearchParams();

  if (params.runId !== undefined) {
    query.set("run_id", String(params.runId));
  }

  query.set("limit", String(params.limit ?? 50));
  query.set("offset", String(params.offset ?? 0));

  return cachedGet<DriftClaimsListResponse>(
    `/api/v1/drift/claims?${query.toString()}`
  );
}

export async function getDriftClaimDetail(
  claimId: number
): Promise<DriftClaimDetail> {
  return cachedGet<DriftClaimDetail>(
    `/api/v1/drift/claims/${claimId}`
  );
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