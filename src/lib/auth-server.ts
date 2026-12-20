import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader, setResponseStatus } from "@tanstack/react-start/server";
import type { AuthUser } from "./auth";

const API_INTERNAL_URL = process.env["API_INTERNAL_URL"] ?? "http://localhost:8010";

export interface ServerAdminCheckResult {
  status: 200 | 401 | 403;
  user: AuthUser | null;
}

/**
 * Verifies the user's session cookies on the SSR server directly against FastAPI.
 */
export const getServerSessionFn = createServerFn({ method: "GET" }).handler(
  async (): Promise<AuthUser | null> => {
    const cookie = getRequestHeader("cookie");
    if (!cookie) return null;

    try {
      const res = await fetch(`${API_INTERNAL_URL}/auth/me`, {
        headers: { cookie },
      });
      if (res.ok) {
        return (await res.json()) as AuthUser;
      }
      if (res.status === 401) {
        const refreshed = await fetch(`${API_INTERNAL_URL}/auth/refresh`, {
          method: "POST",
          headers: { cookie },
        });
        if (refreshed.ok) {
          return (await refreshed.json()) as AuthUser;
        }
      }
    } catch {
      return null;
    }
    return null;
  },
);

/**
 * Verifies admin authorization on the server via FastAPI `GET /admin/campus`.
 * Sets HTTP 403 on SSR responses when an authenticated non-admin requests `/admin/campus`.
 */
export const checkServerAdminFn = createServerFn({ method: "GET" }).handler(
  async (): Promise<ServerAdminCheckResult> => {
    const cookie = getRequestHeader("cookie");
    if (!cookie) {
      return { status: 401, user: null };
    }

    try {
      const meRes = await fetch(`${API_INTERNAL_URL}/auth/me`, {
        headers: { cookie },
      });
      if (!meRes.ok) {
        return { status: 401, user: null };
      }
      const user = (await meRes.json()) as AuthUser;

      const adminRes = await fetch(`${API_INTERNAL_URL}/admin/campus`, {
        headers: { cookie },
      });
      if (adminRes.status === 403) {
        setResponseStatus(403);
        return { status: 403, user };
      }
      if (!adminRes.ok) {
        return { status: 401, user: null };
      }
      return { status: 200, user };
    } catch {
      return { status: 401, user: null };
    }
  },
);
