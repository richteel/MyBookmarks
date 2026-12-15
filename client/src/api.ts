import { noteServerVersion } from "./serverVersion";

/** The header the server requires on every state-changing API call (protection against cross-site requests). */
export const REQUEST_HEADER = "X-MyBookmarks-Request";

/** The header in which the server reports its version on every API response. */
export const VERSION_HEADER = "X-MyBookmarks-Version";

export type RegistrationMode = "Closed" | "InviteOnly" | "Open";

export interface SignInProvider {
  name: string;
  displayName: string;
}

export interface ProvidersResponse {
  providers: SignInProvider[];
  registrationMode: RegistrationMode;
}

export interface LoginInfo {
  provider: string;
  providerKey: string;
  email: string | null;
  addedAt: string;
}

export interface Me {
  id: string;
  displayName: string;
  email: string | null;
  isAdmin: boolean;
  hasKeys: boolean;
  logins: LoginInfo[];
}

export interface AdminUser {
  id: string;
  displayName: string;
  email: string | null;
  isAdmin: boolean;
  isDisabled: boolean;
  createdAt: string;
  lastSeenAt: string;
  providers: string[];
  ownedCollections: number;
}

export interface AdminInvite {
  id: string;
  note: string | null;
  createdAt: string;
  expiresAt: string;
  usedAt: string | null;
  usedBy: string | null;
}

export interface CreatedInvite {
  id: string;
  code: string;
  url: string;
  expiresAt: string;
}

/** An error response from the API, with the server's explanation when it gave one. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

type Fetch = typeof fetch;

/** Calls the API. Returns undefined for 204 and 404-on-GET is an error like any other. */
export async function request<T>(method: string, path: string, body?: unknown, fetchImpl: Fetch = fetch): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (method !== "GET") {
    headers[REQUEST_HEADER] = "1";
  }
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  const response = await fetchImpl(path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: "same-origin",
  });
  noteServerVersion(response.headers?.get(VERSION_HEADER) ?? null);

  if (!response.ok) {
    throw new ApiError(response.status, await errorMessage(response));
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

async function errorMessage(response: Response): Promise<string> {
  try {
    const problem = (await response.json()) as { detail?: string; title?: string; errors?: Record<string, string[]> };
    const firstFieldError = problem.errors ? Object.values(problem.errors)[0]?.[0] : undefined;
    return firstFieldError ?? problem.detail ?? problem.title ?? response.statusText;
  } catch {
    return response.statusText || `Request failed (${response.status})`;
  }
}

/** Reads the running server's version. Returns null when the server can't be reached. */
export async function fetchServerVersion(fetchImpl: Fetch = fetch): Promise<string | null> {
  try {
    const info = await request<{ version: string }>("GET", "/api/version", undefined, fetchImpl);
    return info.version;
  } catch {
    return null;
  }
}

export const api = {
  providers: () => request<ProvidersResponse>("GET", "/api/auth/providers"),
  inviteStatus: (code: string) => request<{ valid: boolean }>("GET", `/api/auth/invite/${encodeURIComponent(code)}`),
  logout: () => request<void>("POST", "/api/auth/logout"),

  me: () => request<Me>("GET", "/api/me"),
  updateMe: (displayName: string) => request<void>("PATCH", "/api/me", { displayName }),
  removeLogin: (provider: string, providerKey: string) =>
    request<void>("DELETE", `/api/me/logins/${encodeURIComponent(provider)}/${encodeURIComponent(providerKey)}`),
  deleteAccount: () => request<void>("DELETE", "/api/me"),

  adminSettings: () => request<{ registrationMode: RegistrationMode }>("GET", "/api/admin/settings"),
  setRegistrationMode: (registrationMode: RegistrationMode) =>
    request<void>("PUT", "/api/admin/settings", { registrationMode }),
  adminUsers: () => request<AdminUser[]>("GET", "/api/admin/users"),
  updateUser: (id: string, change: { isAdmin?: boolean; isDisabled?: boolean }) =>
    request<void>("PATCH", `/api/admin/users/${id}`, change),
  invites: () => request<AdminInvite[]>("GET", "/api/admin/invites"),
  createInvite: (note: string, daysValid: number) =>
    request<CreatedInvite>("POST", "/api/admin/invites", { note, daysValid }),
  revokeInvite: (id: string) => request<void>("DELETE", `/api/admin/invites/${id}`),
};

/** Where the browser goes to start a sign-in. This is a page navigation, not a fetch. */
export function signInUrl(provider: string, options: { returnUrl?: string; invite?: string } = {}): string {
  const params = new URLSearchParams();
  params.set("returnUrl", options.returnUrl ?? "/");
  if (options.invite) {
    params.set("invite", options.invite);
  }
  return `/api/auth/login/${encodeURIComponent(provider)}?${params.toString()}`;
}

export function linkUrl(provider: string): string {
  return `/api/auth/link/${encodeURIComponent(provider)}?returnUrl=${encodeURIComponent("/account")}`;
}
