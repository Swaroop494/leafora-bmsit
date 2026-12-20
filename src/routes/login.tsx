import { zodResolver } from "@hookform/resolvers/zod";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { ApiError, COLLEGE_ID_HINT, loginSchema, type LoginFormValues } from "@/lib/auth";
import { useAuth } from "@/lib/auth-context";

export const Route = createFileRoute("/login")({
  validateSearch: (search: Record<string, unknown>): { redirect?: string } =>
    typeof search["redirect"] === "string" ? { redirect: search["redirect"] } : {},
  head: () => ({
    meta: [
      { title: "Sign in — Leafora" },
      { name: "description", content: "Sign in with your BMSIT College ID to log campus trees." },
      { property: "og:title", content: "Sign in — Leafora" },
      { property: "og:description", content: "Sign in to Leafora with your College ID." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Login,
});

function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const { redirect: redirectTo } = Route.useSearch();
  const [show, setShow] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { college_id: "", password: "" },
  });

  const onSubmit = handleSubmit(async (values) => {
    setServerError(null);
    try {
      await login({ college_id: values.college_id, password: values.password });
      const target =
        redirectTo && redirectTo.startsWith("/") && !redirectTo.startsWith("//")
          ? redirectTo
          : "/map";
      await navigate({ to: target as "/map" });
    } catch (err) {
      if (err instanceof ApiError) {
        setServerError(err.message);
      } else {
        setServerError("Unable to reach the server. Please try again.");
      }
    }
  });

  return (
    <div className="mx-auto grid max-w-6xl gap-12 px-5 py-16 md:grid-cols-2 md:px-10 md:py-20">
      <div>
        <p className="eyebrow text-primary">Field log access</p>
        <h1 className="mt-4 text-6xl leading-[0.95]">Welcome back to the canopy.</h1>
        <p className="mt-6 max-w-md text-sm leading-relaxed text-muted-foreground">
          Use your BMSIT&amp;M College ID (for example{" "}
          <span className="font-mono font-medium text-foreground">{COLLEGE_ID_HINT}</span>) to
          record tree scans, inspect the campus map, and adopt campus trees.
        </p>
      </div>

      <form
        noValidate
        className="space-y-6 rounded-md border bg-card p-8 shadow-lift"
        onSubmit={onSubmit}
      >
        <label className="block">
          <span className="eyebrow text-muted-foreground">College ID</span>
          <input
            type="text"
            autoComplete="username"
            autoCapitalize="characters"
            placeholder={COLLEGE_ID_HINT}
            aria-invalid={!!errors.college_id}
            {...register("college_id")}
            className={`mt-2 w-full rounded-sm border bg-background px-3 py-3 font-mono uppercase tracking-wider ${
              errors.college_id ? "border-destructive" : "border-input"
            }`}
          />
          <span className="mt-1 block text-xs text-muted-foreground">
            Format: <span className="font-mono">{COLLEGE_ID_HINT}</span> (case-insensitive)
          </span>
          {errors.college_id && (
            <span className="mt-1 block text-xs text-destructive">{errors.college_id.message}</span>
          )}
        </label>

        <label className="block">
          <span className="eyebrow text-muted-foreground">Password</span>
          <div className="relative mt-2">
            <input
              type={show ? "text" : "password"}
              autoComplete="current-password"
              aria-invalid={!!errors.password}
              {...register("password")}
              className={`w-full rounded-sm border bg-background px-3 py-3 pr-16 ${
                errors.password ? "border-destructive" : "border-input"
              }`}
            />
            <button
              type="button"
              onClick={() => setShow(!show)}
              className="eyebrow absolute right-3 top-3.5 text-muted-foreground hover:text-foreground"
            >
              {show ? "Hide" : "Show"}
            </button>
          </div>
          {errors.password && (
            <span className="mt-1 block text-xs text-destructive">{errors.password.message}</span>
          )}
        </label>

        {serverError && (
          <div
            role="alert"
            className="rounded-sm border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive"
          >
            {serverError}
          </div>
        )}

        <button
          type="submit"
          disabled={isSubmitting}
          className="w-full rounded-sm bg-primary px-6 py-3 font-medium text-primary-foreground transition-opacity hover:opacity-95 disabled:opacity-60"
        >
          {isSubmitting ? "Signing in…" : "Sign in"}
        </button>

        <p className="text-center text-xs text-muted-foreground">
          New to Leafora?{" "}
          <Link to="/register" className="font-medium text-foreground underline underline-offset-4">
            Register with your College ID
          </Link>
        </p>
      </form>
    </div>
  );
}
