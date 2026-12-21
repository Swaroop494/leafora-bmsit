import { z } from "zod";

export const COLLEGE_ID_REGEX = /^1TD\d{2}[A-Z]{2}\d{3}$/;
export const COLLEGE_ID_HINT = "1TD24CS097";

export function normalizeCollegeId(raw: string): string {
  return raw.trim().toUpperCase();
}

export const collegeIdSchema = z
  .string()
  .trim()
  .min(1, "College ID is required")
  .transform((v) => v.toUpperCase())
  .refine((v) => COLLEGE_ID_REGEX.test(v), {
    message: `Enter a valid College ID (format: ${COLLEGE_ID_HINT})`,
  });

export const loginSchema = z.object({
  college_id: collegeIdSchema,
});
export type LoginFormValues = z.input<typeof loginSchema>;

export const registerSchema = z.object({
  college_id: collegeIdSchema,
  name: z.string().trim().min(2, "Enter your full name (at least 2 characters)").max(120),
  email: z
    .string()
    .trim()
    .optional()
    .refine((v) => !v || /^\S+@\S+\.\S+$/.test(v), "Enter a valid email address"),
});
export type RegisterFormValues = z.input<typeof registerSchema>;

const SAFE_REDIRECT_PREFIXES = ["/map", "/capture", "/trees/", "/admin/", "/roadmap", "/method"];

export function safeInternalRedirect(raw?: string, fallback = "/"): string {
  if (!raw) return fallback;

  let path = raw.trim();
  try {
    if (/^https?:\/\//i.test(path)) {
      const url = new URL(path);
      path = `${url.pathname}${url.search}`;
    }
  } catch {
    return fallback;
  }

  if (!path.startsWith("/") || path.startsWith("//") || path.startsWith("/login")) {
    return fallback;
  }

  const pathname = path.split("?")[0] ?? path;
  if (
    pathname === "/" ||
    SAFE_REDIRECT_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(prefix))
  ) {
    return path;
  }
  return fallback;
}

export interface AuthUser {
  id: string;
  college_id: string;
  name: string;
  email: string | null;
  role: "student" | "admin";
  created_at: string;
  last_login: string | null;
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function parseErrorMessage(res: Response): Promise<string> {
  try {
    const data = (await res.json()) as {
      detail?: string | { msg?: string }[];
    };
    if (typeof data.detail === "string") return data.detail;
    if (Array.isArray(data.detail) && data.detail[0]?.msg) {
      return data.detail[0].msg.replace(/^Value error,\s*/i, "");
    }
  } catch {
    // Ignore parse error
  }
  return `Request failed (${res.status})`;
}

/**
 * Browser-side fetch to `/api/*` with credentials and one automatic refresh retry on 401.
 */
export async function apiFetch(
  path: string,
  init: RequestInit = {},
  retryOn401 = true,
): Promise<Response> {
  const url = path.startsWith("/api") ? path : `/api${path.startsWith("/") ? path : `/${path}`}`;
  const res = await fetch(url, {
    ...init,
    credentials: "include",
    headers: {
      ...(init.body && !(init.body instanceof FormData)
        ? { "Content-Type": "application/json" }
        : {}),
      ...(init.headers ?? {}),
    },
  });

  if (
    res.status === 401 &&
    retryOn401 &&
    !url.includes("/auth/login") &&
    !url.includes("/auth/register") &&
    !url.includes("/auth/refresh")
  ) {
    const refreshed = await fetch("/api/auth/refresh", {
      method: "POST",
      credentials: "include",
    });
    if (refreshed.ok) {
      return apiFetch(path, init, false);
    }
  }

  return res;
}

export async function fetchCurrentUser(): Promise<AuthUser | null> {
  const res = await apiFetch("/auth/me");
  if (!res.ok) return null;
  return (await res.json()) as AuthUser;
}

export async function loginWithCollegeId(input: { college_id: string }): Promise<AuthUser> {
  const res = await apiFetch(
    "/auth/login",
    {
      method: "POST",
      body: JSON.stringify({
        college_id: normalizeCollegeId(input.college_id),
      }),
    },
    false,
  );
  if (!res.ok) {
    throw new ApiError(res.status, await parseErrorMessage(res));
  }
  return (await res.json()) as AuthUser;
}

export async function registerWithCollegeId(input: {
  college_id: string;
  name: string;
  email?: string | undefined;
}): Promise<AuthUser> {
  const res = await apiFetch(
    "/auth/register",
    {
      method: "POST",
      body: JSON.stringify({
        college_id: normalizeCollegeId(input.college_id),
        name: input.name.trim(),
        email: input.email?.trim() || null,
      }),
    },
    false,
  );
  if (!res.ok) {
    throw new ApiError(res.status, await parseErrorMessage(res));
  }
  return (await res.json()) as AuthUser;
}

export async function logoutSession(): Promise<void> {
  await apiFetch("/auth/logout", { method: "POST" }, false);
}
