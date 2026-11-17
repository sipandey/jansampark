import { getConfig } from "@/lib/config";

// Thin, injectable HTTP layer over the Graph API (docs/11: outbound calls are captured and asserted in tests).

export class WaApiError extends Error {
  constructor(
    public status: number,
    public code: number | null,
    message: string,
  ) {
    super(message);
  }
}

export interface WaHttp {
  /** JSON request to `/{path}` on the Graph API. */
  json(method: "GET" | "POST", path: string, body?: unknown): Promise<unknown>;
  /** multipart upload (media). */
  upload(
    path: string,
    fields: Record<string, string>,
    file: { name: string; type: string; data: Buffer },
  ): Promise<unknown>;
  /** authenticated binary download of an absolute URL (inbound media). */
  download(url: string): Promise<Buffer>;
}

export function createWaHttp(): WaHttp | null {
  const cfg = getConfig();
  if (!cfg.WA_ACCESS_TOKEN || !cfg.WA_PHONE_NUMBER_ID) return null;
  const base = `https://graph.facebook.com/${cfg.WA_GRAPH_VERSION}`;
  const headers = { authorization: `Bearer ${cfg.WA_ACCESS_TOKEN}` };

  async function ok(res: Response): Promise<unknown> {
    const text = await res.text();
    let data: unknown = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      /* non-JSON error body */
    }
    if (!res.ok) {
      const err = (data as { error?: { code?: number; message?: string } } | null)?.error;
      // Never include the token or message bodies in the error.
      throw new WaApiError(
        res.status,
        err?.code ?? null,
        err?.message?.slice(0, 200) ?? `graph api ${res.status}`,
      );
    }
    return data;
  }

  return {
    async json(method, path, body) {
      const res = await fetch(`${base}/${path}`, {
        method,
        headers: { ...headers, ...(body ? { "content-type": "application/json" } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
      return ok(res);
    },
    async upload(path, fields, file) {
      const form = new FormData();
      for (const [k, v] of Object.entries(fields)) form.set(k, v);
      form.set("file", new Blob([new Uint8Array(file.data)], { type: file.type }), file.name);
      return ok(await fetch(`${base}/${path}`, { method: "POST", headers, body: form }));
    },
    async download(url) {
      const res = await fetch(url, { headers });
      if (!res.ok) throw new WaApiError(res.status, null, `media download ${res.status}`);
      return Buffer.from(await res.arrayBuffer());
    },
  };
}
