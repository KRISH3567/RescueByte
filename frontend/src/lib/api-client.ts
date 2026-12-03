export const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000";

export class ApiError extends Error {
  status: number;
  code: string;
  fieldErrors: Record<string, string[]>;
  requestId: string;

  constructor(
    status: number,
    code: string,
    message: string,
    fieldErrors: Record<string, string[]> = {},
    requestId = "",
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.fieldErrors = fieldErrors;
    this.requestId = requestId;
  }
}

let currentCsrfToken = "";

export function setCsrfToken(token: string) {
  currentCsrfToken = token;
}

export function getCsrfToken(): string {
  return currentCsrfToken;
}

export async function apiFetch<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const method = (init.method || "GET").toUpperCase();
  const headers = new Headers(init.headers || {});

  if (
    ["POST", "PATCH", "PUT", "DELETE"].includes(method) &&
    !path.startsWith("/api/v1/auth/login") &&
    !path.startsWith("/api/v1/auth/demo-switch") &&
    currentCsrfToken
  ) {
    headers.set("X-CSRF-Token", currentCsrfToken);
  }

  if (init.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    method,
    headers,
    credentials: "include",
  });

  if (!res.ok) {
    let parsed: {
      code?: string;
      message?: string;
      field_errors?: Record<string, string[]>;
      request_id?: string;
    } = {};
    try {
      parsed = await res.json();
    } catch {
      // non-JSON response
    }
    throw new ApiError(
      res.status,
      parsed.code || `HTTP_${res.status}`,
      parsed.message || res.statusText || "Request failed",
      parsed.field_errors || {},
      parsed.request_id || "",
    );
  }

  const contentType = res.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    return (await res.json()) as T;
  }
  return (await res.text()) as unknown as T;
}
