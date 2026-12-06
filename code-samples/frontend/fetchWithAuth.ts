// Demonstrates: authenticated fetch with one silent token refresh on a 401, and a session-expired callback only if the user had a session.
// Copied from the production source with only this header added.

import { apiUrl } from "./apiBase";

const ACCESS_TOKEN_KEY = "gx_access_token";
const SESSION_KEY = "gx_session";

let sessionExpiredCallback: (() => void) | null = null;

export function registerSessionExpiredCallback(cb: () => void) {
  sessionExpiredCallback = cb;
}

async function tryRefresh(): Promise<string | null> {
  try {
    const res = await fetch(apiUrl("/api/auth/refresh"), {
      method: "POST",
      credentials: "include",
    });
    if (!res.ok) return null;
    const json = await res.json();
    const token: string = json.data?.accessToken;
    if (!token) return null;
    localStorage.setItem(ACCESS_TOKEN_KEY, token);
    return token;
  } catch {
    return null;
  }
}

export async function fetchWithAuth(
  url: string,
  options: RequestInit = {},
): Promise<Response> {
  const token = localStorage.getItem(ACCESS_TOKEN_KEY);

  const makeHeaders = (t: string | null): HeadersInit => {
    const incoming = (options.headers as Record<string, string>) ?? {};
    const isFormData = options.body instanceof FormData;
    return {
      ...(isFormData ? {} : { "Content-Type": "application/json" }),
      ...incoming,
      ...(t ? { Authorization: `Bearer ${t}` } : {}),
    };
  };

  let res = await fetch(apiUrl(url), {
    ...options,
    credentials: "include",
    headers: makeHeaders(token),
  });

  if (res.status === 401) {
    // Any 401 from an authenticated endpoint means the access token is no
    // longer usable — expired, invalid, rotated secret, deleted user, etc.
    // The backend distinguishes these with codes (TOKEN_EXPIRED, TOKEN_INVALID,
    // USER_NOT_FOUND, NO_TOKEN, AUTH_FAILED) but the client recovery is the same
    // for all of them: try a silent refresh, and if that fails, expire the
    // session. Handling only a subset of codes would leave the UI stuck showing
    // empty data ("No orders yet") for the codes that slipped through.
    const hadSession =
      !!token || !!localStorage.getItem(SESSION_KEY);

    const newToken = await tryRefresh();
    if (newToken) {
      res = await fetch(apiUrl(url), {
        ...options,
        credentials: "include",
        headers: makeHeaders(newToken),
      });
      return res;
    }

    // Refresh failed. Only treat this as an expired session if the user
    // actually had one — an anonymous request hitting a protected endpoint
    // (e.g. cart for a logged-out visitor) should fail silently, not pop the
    // session-expired dialog.
    if (hadSession) {
      localStorage.removeItem(ACCESS_TOKEN_KEY);
      localStorage.removeItem(SESSION_KEY);
      sessionExpiredCallback?.();
    }
  }

  return res;
}
