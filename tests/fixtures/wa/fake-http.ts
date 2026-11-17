import { WaApiError, type WaHttp } from "@/channels/whatsapp/http";

export interface RecordedCall {
  kind: "json" | "upload" | "download";
  method?: string;
  path: string;
  body?: unknown;
}

/** Captures every outbound Graph API call (docs/11); never touches the network. */
export class FakeWaHttp implements WaHttp {
  calls: RecordedCall[] = [];
  private n = 0;
  /** wa_messages.wamid is unique across the whole database; parallel suites must not reuse ids. */
  private tag = Math.random().toString(36).slice(2, 8);
  media = new Map<string, { data: Buffer; mime: string }>();
  failNext: { status: number; code: number } | null = null;

  async json(method: "GET" | "POST", path: string, body?: unknown): Promise<unknown> {
    this.calls.push({ kind: "json", method, path, body });
    if (this.failNext) {
      const f = this.failNext;
      this.failNext = null;
      throw new WaApiError(f.status, f.code, "graph error");
    }
    if (method === "GET") {
      const m = this.media.get(path);
      if (!m) throw new WaApiError(404, null, "media not found");
      return { url: `https://media.test/${path}`, mime_type: m.mime };
    }
    return { messages: [{ id: `wamid.OUT${this.tag}${++this.n}` }] };
  }

  async upload(
    path: string,
    fields: Record<string, string>,
    file: { name: string; type: string; data: Buffer },
  ): Promise<unknown> {
    this.calls.push({
      kind: "upload",
      path,
      body: { fields, name: file.name, type: file.type, size: file.data.length },
    });
    return { id: `MEDIA${++this.n}` };
  }

  async download(url: string): Promise<Buffer> {
    this.calls.push({ kind: "download", path: url });
    const id = url.split("/").pop()!;
    const m = this.media.get(id);
    if (!m) throw new WaApiError(404, null, "media not found");
    return m.data;
  }

  /** The `messages` POST bodies, in order. */
  get sent(): Record<string, unknown>[] {
    return this.calls
      .filter((c) => c.kind === "json" && c.method === "POST" && c.path.endsWith("/messages"))
      .map((c) => c.body as Record<string, unknown>);
  }
  get uploads() {
    return this.calls.filter((c) => c.kind === "upload");
  }
  reset() {
    this.calls = [];
  }
}
