const configuredApiUrl = import.meta.env.VITE_IDENTITY_API_URL?.trim();

export const apiBaseUrl = (
  configuredApiUrl || (import.meta.env.PROD ? "" : "http://localhost:3001")
).replace(/\/$/, "");

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function bodyOrError(response: Response) {
  const contentType = response.headers.get("content-type") || "";
  const payload: unknown = contentType.includes("application/json")
    ? await response.json()
    : await response.text();

  if (!response.ok) {
    const value = payload as { error?: string; error_description?: string };
    throw new ApiError(
      value?.error_description || value?.error || `Request failed (${response.status})`,
      response.status,
      value?.error,
    );
  }
  return payload;
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${apiBaseUrl}${path}`, {
    credentials: "include",
    ...init,
    headers: {
      ...(init.body ? { "content-type": "application/json" } : {}),
      ...init.headers,
    },
  });
  return bodyOrError(response) as Promise<T>;
}

export const post = <T>(path: string, payload: unknown) =>
  api<T>(path, { method: "POST", body: JSON.stringify(payload) });

export const remove = <T>(path: string) => api<T>(path, { method: "DELETE" });

export type ServiceStatus = { status: "ok" | "ready" | "not_ready"; signingKey?: string };
export type Challenge = {
  challengeId: string;
  challenge: string;
  message: string;
  expiresIn: number;
};
export type EnrollmentStart = {
  enrollmentId: string;
  challenge: string;
  message: string;
  expiresIn: number;
};
export type DeviceGrant = {
  userCode: string;
  client: string;
  resource: string;
  scopes: string[];
};
