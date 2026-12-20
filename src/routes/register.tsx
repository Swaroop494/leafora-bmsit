import { zodResolver } from "@hookform/resolvers/zod";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { ApiError, COLLEGE_ID_HINT, registerSchema, type RegisterFormValues } from "@/lib/auth";
import { useAuth } from "@/lib/auth-context";

export const Route = createFileRoute("/register")({
  head: () => ({
    meta: [
      { title: "Register — Leafora" },
      {
        name: "description",
        content: "Create a Leafora account with your BMSIT&M College ID.",
      },
      { property: "og:title", content: "Register — Leafora" },
      { property: "og:description", content: "Register for Leafora with your College ID." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: RegisterPage,
});

function RegisterPage() {
  const { register: registerAccount } = useAuth();
  const navigate = useNavigate();
  const [show, setShow] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterFormValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      college_id: "",
      name: "",
      email: "",
      password: "",
      confirmPassword: "",
    },
  });

  const onSubmit = handleSubmit(async (values) => {
    setServerError(null);
    try {
      await registerAccount({
        college_id: values.college_id,
        name: values.name,
        email: values.email,
        password: values.password,
      });
      await navigate({ to: "/map" });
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
        <p className="eyebrow text-primary">Student registration</p>
        <h1 className="mt-4 text-6xl leading-[0.95]">Join the BMSIT&amp;M tree survey.</h1>
        <p className="mt-6 max-w-md text-sm leading-relaxed text-muted-foreground">
          Register with your BMSIT&amp;M College ID (format:{" "}
          <span className="font-mono font-medium text-foreground">{COLLEGE_ID_HINT}</span>). Your ID
          is normalized to uppercase and secures your field logs and tree adoptions.
        </p>
      </div>

      <form
        noValidate
        className="space-y-5 rounded-md border bg-card p-8 shadow-lift"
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
            Example: <span className="font-mono">{COLLEGE_ID_HINT}</span>
          </span>
          {errors.college_id && (
            <span className="mt-1 block text-xs text-destructive">{errors.college_id.message}</span>
          )}
        </label>

        <label className="block">
          <span className="eyebrow text-muted-foreground">Full Name</span>
          <input
            type="text"
            autoComplete="name"
            placeholder="Your full name"
            aria-invalid={!!errors.name}
            {...register("name")}
            className={`mt-2 w-full rounded-sm border bg-background px-3 py-3 ${
              errors.name ? "border-destructive" : "border-input"
            }`}
          />
          {errors.name && (
            <span className="mt-1 block text-xs text-destructive">{errors.name.message}</span>
          )}
        </label>

        <label className="block">
          <span className="eyebrow text-muted-foreground">Email (optional)</span>
          <input
            type="email"
            autoComplete="email"
            placeholder="name@bmsit.in"
            aria-invalid={!!errors.email}
            {...register("email")}
            className={`mt-2 w-full rounded-sm border bg-background px-3 py-3 ${
              errors.email ? "border-destructive" : "border-input"
            }`}
          />
          {errors.email && (
            <span className="mt-1 block text-xs text-destructive">{errors.email.message}</span>
          )}
        </label>

        <label className="block">
          <span className="eyebrow text-muted-foreground">Password</span>
          <div className="relative mt-2">
            <input
              type={show ? "text" : "password"}
              autoComplete="new-password"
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

        <label className="block">
          <span className="eyebrow text-muted-foreground">Confirm Password</span>
          <input
            type={show ? "text" : "password"}
            autoComplete="new-password"
            aria-invalid={!!errors.confirmPassword}
            {...register("confirmPassword")}
            className={`mt-2 w-full rounded-sm border bg-background px-3 py-3 ${
              errors.confirmPassword ? "border-destructive" : "border-input"
            }`}
          />
          {errors.confirmPassword && (
            <span className="mt-1 block text-xs text-destructive">
              {errors.confirmPassword.message}
            </span>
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
          {isSubmitting ? "Creating account…" : "Create account"}
        </button>

        <p className="text-center text-xs text-muted-foreground">
          Already registered?{" "}
          <Link to="/login" className="font-medium text-foreground underline underline-offset-4">
            Sign in
          </Link>
        </p>
      </form>
    </div>
  );
}
