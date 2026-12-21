import { z } from "zod";
import { USN_HINT, USN_REGEX, describeUsnProblem, normalizeUsn } from "./usn";

// The account identifier is the student's USN; the API field keeps its historical name `college_id`.
export const COLLEGE_ID_REGEX = USN_REGEX;
export const COLLEGE_ID_HINT = USN_HINT;

export function normalizeCollegeId(raw: string): string {
  return normalizeUsn(raw);
}

export const collegeIdSchema = z
  .string()
  .transform(normalizeUsn)
  .superRefine((v, ctx) => {
    const problem = describeUsnProblem(v);
    if (problem) ctx.addIssue({ code: z.ZodIssueCode.custom, message: problem });
  });

export const loginSchema = z.object({
  college_id: collegeIdSchema,
  password: z.string().min(8, "At least 8 characters"),
});
export type LoginFormValues = z.input<typeof loginSchema>;

/** True when day/month/year form a real calendar date (so 30 February is rejected). */
export function isRealDate(day: number, month: number, year: number): boolean {
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
}

/** Student sign-in accepts any non-blank USN for now; staff login and register stay strict. */
const studentUsnSchema = z
  .string()
  .transform(normalizeUsn)
  .pipe(z.string().min(1, "Enter your USN").max(16, "USN is too long"));

export const studentLoginSchema = z
  .object({
    college_id: studentUsnSchema,
    dobDay: z.string().min(1, "Pick a day"),
    dobMonth: z.string().min(1, "Pick a month"),
    dobYear: z.string().min(1, "Pick a year"),
    id_card_number: z
      .string()
      .trim()
      .min(1, "Enter the number printed on your college ID card")
      .max(32, "ID card number is too long"),
  })
  .superRefine((v, ctx) => {
    if (!v.dobDay || !v.dobMonth || !v.dobYear) return;
    const [d, m, y] = [Number(v.dobDay), Number(v.dobMonth), Number(v.dobYear)];
    if (!isRealDate(d, m, y)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["dobDay"],
        message: "That date doesn't exist",
      });
    }
  });
export type StudentLoginFormValues = z.input<typeof studentLoginSchema>;

export function toIsoDate(day: string, month: string, year: string): string {
  return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
}

export const registerSchema = z
  .object({
    college_id: collegeIdSchema,
    name: z.string().trim().min(2, "Enter your full name (at least 2 characters)").max(120),
    email: z
      .string()
      .trim()
      .optional()
      .refine((v) => !v || /^\S+@\S+\.\S+$/.test(v), "Enter a valid email address"),
    password: z.string().min(8, "Password must be at least 8 characters").max(128),
    confirmPassword: z.string().min(1, "Please confirm your password"),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match",
  });
export type RegisterFormValues = z.input<typeof registerSchema>;

const SAFE_REDIRECT_PREFIXES = [
  "/dashboard",
  "/map",
  "/capture",
  "/trees/",
  "/admin/",
  "/roadmap",
  "/method",
];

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
    !url.includes("/auth/student-login") &&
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

export async function loginWithCollegeId(input: {
  college_id: string;
  password: string;
}): Promise<AuthUser> {
  const res = await apiFetch(
    "/auth/login",
    {
      method: "POST",
      body: JSON.stringify({
        college_id: normalizeCollegeId(input.college_id),
        password: input.password,
      }),
    },
    false,
  );
  if (!res.ok) {
    throw new ApiError(res.status, await parseErrorMessage(res));
  }
  return (await res.json()) as AuthUser;
}

export async function loginWithStudentIdentity(input: {
  college_id: string;
  date_of_birth: string;
  id_card_number: string;
}): Promise<AuthUser> {
  const res = await apiFetch(
    "/auth/student-login",
    {
      method: "POST",
      body: JSON.stringify({
        college_id: normalizeCollegeId(input.college_id),
        date_of_birth: input.date_of_birth,
        id_card_number: input.id_card_number.trim(),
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
  password: string;
  email?: string | undefined;
}): Promise<AuthUser> {
  const res = await apiFetch(
    "/auth/register",
    {
      method: "POST",
      body: JSON.stringify({
        college_id: normalizeCollegeId(input.college_id),
        name: input.name.trim(),
        password: input.password,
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
