import { ClientOnly, createFileRoute, Link } from "@tanstack/react-router";
import { lazy, Suspense } from "react";
import { ShieldAlert } from "lucide-react";
import { PageHead } from "@/components/SiteNav";
import { requireAdminBeforeLoad } from "@/lib/route-guards";

const AdminCampusEditor = lazy(() => import("@/components/AdminCampusEditor"));

export const Route = createFileRoute("/admin/campus")({
  beforeLoad: requireAdminBeforeLoad,
  head: () => ({
    meta: [
      { title: "Campus Map Editor (Admin) — Leafora" },
      {
        name: "description",
        content: "Administrator campus geometry editor for BMSIT&M boundary, buildings, and zones.",
      },
    ],
  }),
  component: AdminCampusPage,
});

function AdminCampusPage() {
  const { forbidden, user } = Route.useRouteContext();

  if (forbidden) {
    return (
      <div className="grid min-h-svh place-items-center px-5 pt-24">
        <div className="max-w-xl rounded-lg bg-card px-8 py-12 text-center shadow-lift">
          <div className="mx-auto mb-5 grid size-14 place-items-center rounded-full bg-destructive/15 text-destructive">
            <ShieldAlert className="size-7" />
          </div>
          <p className="eyebrow text-destructive">403 · Forbidden</p>
          <h1 className="mt-3 text-4xl font-display">Administrator access required</h1>
          <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
            Signed in as <span className="font-mono text-foreground">{user.college_id}</span> (role:{" "}
            <span className="font-mono">{user.role}</span>). Only campus administrators can edit
            buildings, boundaries, and zones.
          </p>
          <Link
            to="/map"
            className="mt-8 inline-block rounded-sm bg-ink px-6 py-3 text-sm font-medium text-ink-foreground hover:bg-primary hover:text-primary-foreground"
          >
            Return to Campus Map
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div>
      <PageHead
        eyebrow="Administrator"
        title="Campus geometry editor."
        intro="Add missing buildings, adjust the BMSIT&M boundary, or label campus zones directly over Esri satellite imagery. Changes save to PostGIS and update tree zones automatically."
      />

      <div className="sheet">
        <div className="shell">
          <ClientOnly
            fallback={
              <div className="grid h-[580px] place-items-center rounded-md border bg-card font-mono text-xs text-muted-foreground">
                Loading Leaflet Geoman editor…
              </div>
            }
          >
            <Suspense
              fallback={
                <div className="grid h-[580px] place-items-center rounded-md border bg-card font-mono text-xs text-muted-foreground">
                  Loading Leaflet Geoman editor…
                </div>
              }
            >
              <AdminCampusEditor />
            </Suspense>
          </ClientOnly>
        </div>
      </div>
    </div>
  );
}
