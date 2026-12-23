export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string, readonly fields: Record<string, string> = {}) { super(message); }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method, credentials: "same-origin",
      headers: body !== undefined && !(body instanceof FormData) ? { "Content-Type": "application/json" } : undefined,
      body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body),
    });
  } catch { throw new ApiError(0, "OFFLINE", "The server can't be reached. Check that it is running, then try again."); }
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    // "/auth/me" is how the app checks who is signed in, so its own 401 must not start another check.
    if (res.status === 401 && path !== "/auth/me" && data?.error?.code === "SIGNED_OUT") window.dispatchEvent(new Event("signed-out"));
    throw new ApiError(res.status, data?.error?.code ?? "ERROR", data?.error?.message ?? "The server can't be reached. Check that it is running, then try again.", data?.error?.fields);
  }
  return data as T;
}
export const api = {
  get: <T>(p: string) => request<T>("GET", p),
  post: <T>(p: string, body: unknown = {}) => request<T>("POST", p, body),
  put: <T>(p: string, body: unknown) => request<T>("PUT", p, body),
  del: (p: string) => request<void>("DELETE", p),
};

/** Saves a file from the server. */
export async function download(path: string) {
  const res = await fetch(`/api${path}`, { credentials: "same-origin" });
  if (!res.ok) { const d = await res.json().catch(() => null); throw new ApiError(res.status, "ERROR", d?.error?.message ?? "The file could not be created."); }
  const name = /filename="?([^";]+)"?/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? "download";
  const url = URL.createObjectURL(await res.blob());
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
export const query = (o: Record<string, string | null | undefined>) => {
  const s = new URLSearchParams(Object.entries(o).filter((e): e is [string, string] => Boolean(e[1]))).toString();
  return s ? `?${s}` : "";
};
