// Server-only helper for proxying requests to FastAPI with optional X-API-Secret.

const BACKEND_BASE =
  process.env.BACKEND_URL ||
  process.env.NEXT_PUBLIC_API_BASE_URL ||
  "http://127.0.0.1:8000";

export function getBackendHeaders(extra?: Record<string, string>): HeadersInit {
  const headers: Record<string, string> = { ...(extra || {}) };
  const secret = process.env.API_SECRET?.trim();
  if (secret) {
    headers["X-API-Secret"] = secret;
  }
  return headers;
}

export async function proxyBackendJson(
  path: string,
  init?: RequestInit
): Promise<Response> {
  const url = `${BACKEND_BASE.replace(/\/$/, "")}${path}`;
  const existingHeaders =
    init?.headers && !(init.headers instanceof Headers) && !Array.isArray(init.headers)
      ? (init.headers as Record<string, string>)
      : {};
  const headers = getBackendHeaders({
    "Content-Type": "application/json",
    ...existingHeaders,
  });

  return fetch(url, {
    ...init,
    headers,
    cache: "no-store",
  });
}

export async function proxyBackendFormData(
  path: string,
  formData: FormData
): Promise<Response> {
  const url = `${BACKEND_BASE.replace(/\/$/, "")}${path}`;
  return fetch(url, {
    method: "POST",
    headers: getBackendHeaders(),
    body: formData,
    cache: "no-store",
  });
}
