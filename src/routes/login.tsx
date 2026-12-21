import { zodResolver } from "@hookform/resolvers/zod";
import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { AuthCard, AuthSubmit } from "@/components/auth/AuthLayout";
import { UsnField } from "@/components/auth/UsnField";
import {
  ApiError,
  fetchCurrentUser,
  loginSchema,
  safeInternalRedirect,
  studentLoginSchema,
  toIsoDate,
  type LoginFormValues,
  type StudentLoginFormValues,
} from "@/lib/auth";
import { useAuth } from "@/lib/auth-context";
import { getServerSessionFn } from "@/lib/auth-server";

const LAST_USN_KEY = "leafora:last-college-id";

export const Route = createFileRoute("/login")({
  validateSearch: (search: Record<string, unknown>): { redirect?: string } =>
    typeof search["redirect"] === "string" ? { redirect: search["redirect"] } : {},
  // Someone already signed in goes straight on. If the API is down, still show the form.
  beforeLoad: async ({ search }) => {
    const user = await (
      typeof window === "undefined" ? getServerSessionFn() : fetchCurrentUser()
    ).catch(() => null);
    if (user) {
      throw redirect({ href: safeInternalRedirect(search.redirect, "/dashboard"), replace: true });
    }
  },
  head: () => ({
    meta: [
      { title: "Sign in — Leafora" },
      {
        name: "description",
        content: "Sign in to Leafora with your BMSIT&M USN, date of birth and ID card number.",
      },
      { property: "og:title", content: "Sign in — Leafora" },
      { property: "og:description", content: "Sign in to Leafora with your USN." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Login,
});

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const THIS_YEAR = new Date().getFullYear();
const YEARS = Array.from({ length: THIS_YEAR - 1950 + 1 }, (_, i) => THIS_YEAR - i);
const DAYS = Array.from({ length: 31 }, (_, i) => i + 1);

function useSafeRedirect() {
  const { redirect: redirectTo } = Route.useSearch();
  return safeInternalRedirect(redirectTo, "/dashboard");
}

function describeError(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 401) return "That USN and password don't match.";
    // The dev proxy or gateway answers with these when the API itself is down.
    if (![502, 503, 504].includes(err.status)) return err.message;
  }
  return "Can't reach the Leafora server. Check your connection and try again.";
}

function Login() {
  const [staff, setStaff] = useState(false);

  return (
    <AuthCard
      title={staff ? "Staff sign in" : "Sign in to Leafora"}
      subtitle={
        staff
          ? "For campus staff and administrators with a Leafora password."
          : "Use your USN, date of birth and the number on your college ID card."
      }
      footer={
        <button
          type="button"
          onClick={() => setStaff(!staff)}
          className="press rounded-sm px-2 py-1 underline-offset-4 hover:underline"
        >
          {staff ? "Student? Sign in with your USN" : "Staff or admin? Sign in with a password"}
        </button>
      }
    >
      {staff ? <StaffForm /> : <StudentForm />}
    </AuthCard>
  );
}

function StudentForm() {
  const { studentLogin } = useAuth();
  const navigate = useNavigate();
  const target = useSafeRedirect();
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<StudentLoginFormValues>({
    resolver: zodResolver(studentLoginSchema),
    defaultValues: { college_id: "", dobDay: "", dobMonth: "", dobYear: "", id_card_number: "" },
  });

  useEffect(() => {
    const saved = window.localStorage.getItem(LAST_USN_KEY);
    if (saved) setValue("college_id", saved);
  }, [setValue]);

  const onSubmit = handleSubmit(async (v) => {
    setServerError(null);
    try {
      const user = await studentLogin({
        college_id: v.college_id,
        date_of_birth: toIsoDate(v.dobDay, v.dobMonth, v.dobYear),
        id_card_number: v.id_card_number,
      });
      window.localStorage.setItem(LAST_USN_KEY, user.college_id);
      await navigate({ href: target, replace: true });
    } catch (err) {
      setServerError(describeError(err));
    }
  });

  const dobError = errors.dobDay?.message ?? errors.dobMonth?.message ?? errors.dobYear?.message;

  return (
    <form noValidate onSubmit={onSubmit} className="space-y-5">
      <div data-auth-row>
        <UsnField
          registration={register("college_id")}
          value={watch("college_id") ?? ""}
          error={errors.college_id?.message}
        />
      </div>

      <fieldset data-auth-row>
        <legend className="text-sm font-medium">Date of birth</legend>
        <div className="mt-1.5 grid grid-cols-3 gap-2">
          <select
            aria-label="Day"
            required
            aria-invalid={!!errors.dobDay}
            {...register("dobDay")}
            className="auth-input auth-select"
          >
            <option value="" disabled>
              Day
            </option>
            {DAYS.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
          <select
            aria-label="Month"
            required
            aria-invalid={!!errors.dobMonth}
            {...register("dobMonth")}
            className="auth-input auth-select"
          >
            <option value="" disabled>
              Month
            </option>
            {MONTHS.map((m, i) => (
              <option key={m} value={i + 1}>
                {m}
              </option>
            ))}
          </select>
          <select
            aria-label="Year"
            required
            aria-invalid={!!errors.dobYear}
            {...register("dobYear")}
            className="auth-input auth-select"
          >
            <option value="" disabled>
              Year
            </option>
            {YEARS.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>
        {dobError && <p className="mt-1.5 text-xs text-destructive">{dobError}</p>}
      </fieldset>

      <div data-auth-row>
        <label htmlFor="id-card" className="text-sm font-medium">
          ID card number
        </label>
        <input
          id="id-card"
          type="text"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={32}
          placeholder="As printed on your college ID"
          aria-invalid={!!errors.id_card_number}
          {...register("id_card_number")}
          className="auth-input mt-1.5"
        />
        {errors.id_card_number && (
          <p className="mt-1.5 text-xs text-destructive">{errors.id_card_number.message}</p>
        )}
      </div>

      {serverError && (
        <p
          role="alert"
          className="rounded-md border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive"
        >
          {serverError}
        </p>
      )}

      <div data-auth-row className="pt-1">
        <AuthSubmit busy={isSubmitting} idle="Sign in" busyLabel="Signing in…" />
        <p className="mt-3 text-center text-xs text-muted-foreground">
          First time? Signing in creates your Leafora account.
        </p>
      </div>
    </form>
  );
}

function StaffForm() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const target = useSafeRedirect();
  const [show, setShow] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { college_id: "", password: "" },
  });

  const onSubmit = handleSubmit(async (v) => {
    setServerError(null);
    try {
      await login({ college_id: v.college_id, password: v.password });
      await navigate({ href: target, replace: true });
    } catch (err) {
      setServerError(describeError(err));
    }
  });

  return (
    <form noValidate onSubmit={onSubmit} className="space-y-5">
      <div data-auth-row>
        <UsnField
          registration={register("college_id")}
          value={watch("college_id") ?? ""}
          error={errors.college_id?.message}
        />
      </div>
      <div data-auth-row>
        <label htmlFor="staff-password" className="text-sm font-medium">
          Password
        </label>
        <div className="relative mt-1.5">
          <input
            id="staff-password"
            type={show ? "text" : "password"}
            autoComplete="current-password"
            aria-invalid={!!errors.password}
            {...register("password")}
            className="auth-input pr-16"
          />
          <button
            type="button"
            onClick={() => setShow(!show)}
            aria-pressed={show}
            aria-label={show ? "Hide password" : "Show password"}
            className="press absolute right-1.5 top-1.5 rounded-sm px-2.5 py-2 text-xs font-medium text-muted-foreground [@media(hover:hover)]:hover:text-foreground"
          >
            {show ? "Hide" : "Show"}
          </button>
        </div>
        {errors.password && (
          <p className="mt-1.5 text-xs text-destructive">{errors.password.message}</p>
        )}
      </div>
      {serverError && (
        <p
          role="alert"
          className="rounded-md border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive"
        >
          {serverError}
        </p>
      )}
      <div data-auth-row className="pt-1">
        <AuthSubmit busy={isSubmitting} idle="Sign in" busyLabel="Signing in…" />
      </div>
    </form>
  );
}
