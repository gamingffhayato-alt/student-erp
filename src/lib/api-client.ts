import type { ApiFailureResponse, ApiSuccessResponse, PaginationMeta } from "@/types/api";

export class ClientApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "ClientApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

let activeRefreshPromise: Promise<boolean> | null = null;

async function tryRefreshSession(): Promise<boolean> {
  if (!activeRefreshPromise) {
    activeRefreshPromise = fetch("/api/auth/refresh", {
      method: "POST",
      credentials: "include",
    })
      .then((res) => res.ok)
      .catch(() => false)
      .finally(() => {
        activeRefreshPromise = null;
      });
  }
  return activeRefreshPromise;
}

export interface ApiFetchOptions extends Omit<RequestInit, "body"> {
  body?: unknown;
  skipAuthRefresh?: boolean;
}

export async function apiFetch<TData, TMeta = PaginationMeta>(
  url: string,
  options: ApiFetchOptions = {}
): Promise<{ data: TData; meta?: TMeta }> {
  const { body, headers: customHeaders, skipAuthRefresh = false, ...rest } = options;

  const isFormData = typeof FormData !== "undefined" && body instanceof FormData;
  const headers = new Headers(customHeaders);

  if (!isFormData && body !== undefined && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const performRequest = () =>
    fetch(url, {
      ...rest,
      credentials: "include",
      headers,
      body:
        body === undefined
          ? undefined
          : isFormData
          ? (body as FormData)
          : JSON.stringify(body),
    });

  let response = await performRequest();

  if (response.status === 401 && !skipAuthRefresh && !url.startsWith("/api/auth/")) {
    const refreshed = await tryRefreshSession();
    if (refreshed) {
      response = await performRequest();
    }
  }

  let parsed: ApiSuccessResponse<TData, TMeta> | ApiFailureResponse | null = null;
  try {
    parsed = await response.json();
  } catch {
    parsed = null;
  }

  if (!response.ok || !parsed || !parsed.success) {
    const errPayload = parsed && !parsed.success ? parsed.error : null;
    throw new ClientApiError(
      response.status,
      errPayload?.code ?? "REQUEST_FAILED",
      errPayload?.message ?? `Request failed with status ${response.status}`,
      errPayload?.details
    );
  }

  return {
    data: parsed.data,
    meta: parsed.meta,
  };
}
