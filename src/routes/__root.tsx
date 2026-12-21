import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
  useRouterState,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import type { ReactNode } from "react";

import appCss from "../styles.css?url";
import { describeThrown } from "../lib/error-utils";
import { SiteFooter, SiteNav } from "../components/SiteNav";
import { Backdrop } from "../components/scene/Backdrop";
import { SmoothScroll } from "../components/SmoothScroll";
import { AuthProvider } from "../lib/auth-context";
import { Toaster } from "../components/ui/sonner";

function NotFoundComponent() {
  return (
    <div className="flex min-h-svh items-center justify-center px-4">
      <div className="max-w-md rounded-lg bg-card px-8 py-12 text-center shadow-lift">
        <h1 className="text-7xl text-foreground">404</h1>
        <h2 className="mt-4 text-2xl text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();

  return (
    <div className="flex min-h-svh items-center justify-center px-4">
      <div className="max-w-md rounded-lg bg-card px-8 py-12 text-center shadow-lift">
        <h1 className="text-3xl text-foreground">This page didn't load</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    // Each content route, / included, must still set its own head(). Never add og:image or
    // twitter:image here: every page without its own would inherit the root's preview image.
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Leafora — Campus Tree Health" },
      {
        name: "description",
        content: "Geo-tagged campus tree inventory with AI health screening and carbon estimates.",
      },
      { property: "og:title", content: "Leafora — Campus Tree Health" },
      {
        property: "og:description",
        content: "Geo-tagged campus tree inventory with AI health screening and carbon estimates.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&family=Barlow:wght@400;500;600;700&family=Geist+Mono:wght@400;500&display=swap",
      },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  // The page actually on screen. `location` already points at the next page while it loads, and
  // keying on that would remount the old page just before it leaves.
  const page = useRouterState({ select: (s) => s.matches.at(-1)?.pathname ?? s.location.pathname });
  const isLoading = useRouterState({ select: (s) => s.isLoading });

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <Backdrop />
        <SmoothScroll />
        {isLoading && (
          <div
            aria-hidden="true"
            className="route-progress fixed inset-x-0 top-0 z-[60] h-0.5 bg-white shadow-[0_0_10px_white]"
          />
        )}
        <SiteNav />
        {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
        <main key={page}>
          <Outlet />
        </main>
        {page !== "/login" && <SiteFooter />}
        <Toaster position="bottom-center" closeButton />
      </AuthProvider>
    </QueryClientProvider>
  );
}
