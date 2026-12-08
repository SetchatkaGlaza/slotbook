export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

type Opts = { method?: string; json?: unknown; headers?: Record<string, string>; body?: BodyInit };

export async function request<T>(url: string, opts: Opts = {}): Promise<T> {
  const headers: Record<string, string> = { ...(opts.headers ?? {}) };
  let body = opts.body;
  if (opts.json !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(opts.json);
  }
  let r: Response;
  try {
    r = await fetch(url, { method: opts.method ?? (body ? "POST" : "GET"), headers, body });
  } catch {
    throw new ApiError("Нет связи с сервером. Проверьте интернет", 0);
  }
  const text = await r.text();
  let data: unknown = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!r.ok) {
    const d = (data as { detail?: unknown })?.detail;
    const msg = typeof d === "string" ? d : Array.isArray(d) ? "Проверьте заполнение полей" : `Ошибка ${r.status}`;
    throw new ApiError(msg, r.status);
  }
  return data as T;
}

// ---------- админка ----------
const TOKEN = "sb_admin_token";
export const adminToken = {
  get: () => localStorage.getItem(TOKEN) ?? "",
  set: (t: string) => localStorage.setItem(TOKEN, t),
  clear: () => localStorage.removeItem(TOKEN),
};

export async function api<T>(url: string, opts: Opts = {}): Promise<T> {
  try {
    return await request<T>(url, { ...opts, headers: { ...(opts.headers ?? {}), Authorization: `Bearer ${adminToken.get()}` } });
  } catch (e) {
    if (e instanceof ApiError && e.status === 401 && url.startsWith("/api/admin")) {
      adminToken.clear();
      window.dispatchEvent(new Event("sb-logout"));
    }
    throw e;
  }
}
