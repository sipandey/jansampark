"use client";

export interface ApiResult<T = unknown> {
  ok: boolean;
  status: number;
  data: T | null;
  error: { code: string; message: string } | null;
}

/** Tiny JSON fetch wrapper for the console islands: never throws, always returns {ok, data, error}. */
export async function api<T = unknown>(
  method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE",
  path: string,
  body?: unknown,
): Promise<ApiResult<T>> {
  try {
    const res = await fetch(path, {
      method,
      headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const json = (await res.json().catch(() => null)) as {
      error?: { code: string; message: string };
    } | null;
    return res.ok
      ? { ok: true, status: res.status, data: json as T, error: null }
      : {
          ok: false,
          status: res.status,
          data: null,
          error: json?.error ?? { code: "error", message: `HTTP ${res.status}` },
        };
  } catch {
    return {
      ok: false,
      status: 0,
      data: null,
      error: { code: "network", message: "Network error" },
    };
  }
}
