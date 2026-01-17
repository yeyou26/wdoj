export const API_BASE = import.meta.env.VITE_API_BASE || "http://localhost:5178";

async function readJsonOrText<T>(res: Response) {
  const text = await res.text();
  if (!text) {
    return null as T;
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    return text as T;
  }
}

export async function apiFetch<T>(path: string, options: RequestInit = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {})
    },
    credentials: "include"
  });

  if (!res.ok) {
    const data = await readJsonOrText<{ error?: string } | string>(res);
    const error = typeof data === "string" ? data : data?.error || "Request failed";
    throw new Error(error || "Request failed");
  }

  return await readJsonOrText<T>(res);
}

export async function apiFetchForm<T>(path: string, form: FormData) {
  const res = await fetch(`${API_BASE}${path}`, {
    method: "POST",
    body: form,
    credentials: "include"
  });
  if (!res.ok) {
    const data = await readJsonOrText<{ error?: string } | string>(res);
    const error = typeof data === "string" ? data : data?.error || "Request failed";
    throw new Error(error || "Request failed");
  }
  return await readJsonOrText<T>(res);
}
