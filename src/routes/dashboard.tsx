import { useGSAP } from "@gsap/react";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { formatDistanceToNow } from "date-fns";
import gsap from "gsap";
import { ArrowUpRight, Camera, Droplets, ScanLine } from "lucide-react";
import { useMemo, useRef } from "react";
import { HealthBadge } from "@/components/HealthBadge";
import { PageHead } from "@/components/SiteNav";
import { CtaGhost, CtaPrimary } from "@/components/ui/cta";
import { RESCAN_AFTER_DAYS, daysSince, fetchMyActivity } from "@/lib/activity";
import { useAuth } from "@/lib/auth-context";
import { requireAuthBeforeLoad } from "@/lib/route-guards";
import { latest, type Tree } from "@/lib/trees";
import { useTrees } from "@/lib/use-trees";
import { parseUsn } from "@/lib/usn";

gsap.registerPlugin(useGSAP);

export const Route = createFileRoute("/dashboard")({
  beforeLoad: requireAuthBeforeLoad,
  head: () => ({
    meta: [
      { title: "My trees — Leafora" },
      {
        name: "description",
        content: "Your scans, adoptions and care logs on the BMSIT&M campus.",
      },
      { property: "og:title", content: "My trees — Leafora" },
      { property: "og:description", content: "Your Leafora field log." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Dashboard,
});

const CARE_LABEL: Record<string, string> = {
  watering: "Watered",
  mulching: "Mulched",
  pruning: "Pruned",
  compost: "Added compost",
  observation: "Logged an observation",
};

function Dashboard() {
  const { user } = useAuth();
  const { trees } = useTrees();
  const activity = useQuery({ queryKey: ["me", "activity"], queryFn: fetchMyActivity });
  const scope = useRef<HTMLDivElement>(null);

  const byId = useMemo(() => new Map((trees ?? []).map((t) => [t.id, t])), [trees]);
  const usn = activity.data?.usn ?? (user ? parseUsn(user.college_id) : null);
  // Accounts created by USN sign-in have no name yet; their name field holds the USN.
  const firstName =
    user && user.name !== user.college_id ? (user.name.split(/\s+/)[0] ?? null) : null;

  const mine = useMemo(() => {
    if (!activity.data) return [];
    const { treesAdopted, treesLogged, treesScanned } = activity.data;
    const ids = [...new Set([...treesAdopted, ...treesLogged, ...treesScanned])];
    return ids
      .map((id) => byId.get(id))
      .filter((t): t is Tree => !!t)
      .map((t) => ({
        tree: t,
        adopted: treesAdopted.includes(t.id),
        logged: treesLogged.includes(t.id),
        age: daysSince(latest(t).date),
      }))
      .sort((a, b) => Number(b.adopted) - Number(a.adopted) || b.age - a.age);
  }, [activity.data, byId]);

  const needsVisit = useMemo(
    () =>
      (trees ?? [])
        .filter((t) => {
          const c = latest(t).category;
          return c === "Critical" || c === "Stressed";
        })
        .sort((a, b) => latest(a).score - latest(b).score)
        .slice(0, 5),
    [trees],
  );

  const ready = activity.isSuccess && trees !== null;

  // One entrance once data lands: figures, then lists cascade in.
  useGSAP(
    () => {
      if (!ready) return;
      gsap.matchMedia().add("(prefers-reduced-motion: no-preference)", () => {
        gsap.from("[data-dash-in]", {
          y: 14,
          opacity: 0,
          duration: 0.55,
          ease: "expo.out",
          stagger: { amount: 0.35, ease: "power2.out" },
        });
      });
    },
    { scope, dependencies: [ready] },
  );

  const stats = activity.data
    ? [
        { label: "Trees logged", value: activity.data.treesLogged.length },
        { label: "Scans", value: activity.data.scanCount },
        { label: "Adopted", value: activity.data.treesAdopted.length },
        { label: "Care actions", value: activity.data.careCount },
      ]
    : [];
  const hasContributions = mine.length > 0 || (activity.data?.careCount ?? 0) > 0;

  return (
    <div ref={scope}>
      <PageHead
        eyebrow={user?.college_id ?? "Your field log"}
        title={firstName ? `Namaste, ${firstName}.` : "Namaste."}
        intro={usn ? `${usn.branchName}, batch of ${usn.batchYear}` : undefined}
      >
        <CtaPrimary to="/capture">Log a tree</CtaPrimary>
        <CtaGhost to="/map">Campus map</CtaGhost>
      </PageHead>

      <div className="sheet">
        <div className="shell">
          {activity.isError && (
            <div
              role="alert"
              className="mt-8 flex flex-wrap items-center justify-between gap-3 rounded-sm border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
            >
              Couldn't load your field log. The Leafora server may be offline.
              <button
                type="button"
                onClick={() => void activity.refetch()}
                className="press rounded-sm border border-destructive/40 px-3 py-1.5 text-xs font-medium"
              >
                Try again
              </button>
            </div>
          )}

          {!ready && !activity.isError && <DashboardSkeleton />}

          {ready && (
            <>
              <dl className="grid grid-cols-2 gap-x-6 gap-y-8 border-b pb-10 sm:grid-cols-4">
                {stats.map((s) => (
                  <div key={s.label} data-dash-in>
                    <dt className="text-sm font-semibold text-muted-foreground">{s.label}</dt>
                    <dd className="mt-1 font-display text-6xl leading-none tabular-nums">
                      {s.value}
                    </dd>
                  </div>
                ))}
              </dl>

              <div className="mt-12 grid gap-12 lg:grid-cols-[1.4fr_1fr]">
                <section aria-labelledby="your-trees">
                  <h2 id="your-trees" className="text-4xl">
                    Your trees
                  </h2>
                  {hasContributions ? (
                    <ul className="mt-5 divide-y overflow-hidden rounded-lg border bg-card">
                      {mine.map(({ tree, adopted, logged, age }) => {
                        const scan = latest(tree);
                        const stale = age >= RESCAN_AFTER_DAYS;
                        return (
                          <li key={tree.id} data-dash-in>
                            <Link
                              to="/trees/$id"
                              params={{ id: tree.id }}
                              className="group flex items-center gap-4 px-4 py-3.5 transition-colors duration-200 [@media(hover:hover)]:hover:bg-muted/60"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-baseline gap-x-2">
                                  <span className="font-medium">{tree.species}</span>
                                  <span className="font-mono text-xs text-muted-foreground">
                                    {tree.id}
                                  </span>
                                </div>
                                <div className="mt-0.5 text-xs text-muted-foreground">
                                  {tree.zone} ·{" "}
                                  {[adopted && "adopted", logged && "logged by you"]
                                    .filter(Boolean)
                                    .join(", ") || "scanned by you"}{" "}
                                  ·{" "}
                                  <span className={stale ? "font-medium text-stressed" : undefined}>
                                    last scan{" "}
                                    {formatDistanceToNow(new Date(scan.date), { addSuffix: true })}
                                  </span>
                                </div>
                              </div>
                              <HealthBadge cat={scan.category} score={scan.score} />
                              <ArrowUpRight
                                className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 ease-[var(--ease-out-ui)] [@media(hover:hover)]:group-hover:-translate-y-0.5 [@media(hover:hover)]:group-hover:translate-x-0.5"
                                aria-hidden="true"
                              />
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <div data-dash-in className="mt-5 rounded-lg bg-secondary px-6 py-10">
                      <p className="font-display text-2xl">Your field log is empty.</p>
                      <p className="mt-2 max-w-md text-sm text-muted-foreground">
                        Photograph a tree's leaf, bark and crown to log it, or open the campus map
                        and adopt one that needs a steward. Everything you do shows up here.
                      </p>
                      <div className="mt-5 flex flex-wrap gap-2">
                        <Link
                          to="/capture"
                          className="press inline-flex items-center gap-2 rounded-sm bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground"
                        >
                          <Camera className="size-4" aria-hidden="true" /> Log your first tree
                        </Link>
                        <Link
                          to="/map"
                          className="press inline-flex items-center gap-2 rounded-sm border border-input px-4 py-2.5 text-sm font-medium"
                        >
                          Find a tree to adopt
                        </Link>
                      </div>
                    </div>
                  )}

                  {needsVisit.length > 0 && (
                    <>
                      <h2 className="mt-12 text-4xl">Trees that need a visit</h2>
                      <p className="mt-2 text-sm text-muted-foreground">
                        The lowest-scoring trees on campus. A fresh scan tells grounds staff whether
                        they're recovering.
                      </p>
                      <ul className="mt-5 divide-y overflow-hidden rounded-lg border bg-card">
                        {needsVisit.map((tree) => {
                          const scan = latest(tree);
                          return (
                            <li key={tree.id} data-dash-in>
                              <Link
                                to="/trees/$id"
                                params={{ id: tree.id }}
                                className="flex items-center gap-4 px-4 py-3 transition-colors duration-200 [@media(hover:hover)]:hover:bg-muted/60"
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="font-medium">{tree.species}</div>
                                  <div className="text-xs text-muted-foreground">
                                    {tree.zone}
                                    {scan.diseaseName ? ` · ${scan.diseaseName}` : ""}
                                  </div>
                                </div>
                                <HealthBadge cat={scan.category} score={scan.score} />
                              </Link>
                            </li>
                          );
                        })}
                      </ul>
                    </>
                  )}
                </section>

                <section aria-labelledby="recent">
                  <h2 id="recent" className="text-4xl">
                    Recent activity
                  </h2>
                  {activity.data.recent.length === 0 ? (
                    <p data-dash-in className="mt-5 text-sm text-muted-foreground">
                      Nothing yet. Your scans and care logs will be listed here, newest first.
                    </p>
                  ) : (
                    <ol className="mt-5 space-y-1">
                      {activity.data.recent.map((item, i) => {
                        const tree = byId.get(item.treeId);
                        const Icon = item.kind === "scan" ? ScanLine : Droplets;
                        return (
                          <li key={`${item.kind}-${item.treeId}-${item.date}-${i}`} data-dash-in>
                            <Link
                              to="/trees/$id"
                              params={{ id: item.treeId }}
                              className="flex gap-3 rounded-sm px-2 py-2.5 transition-colors duration-200 [@media(hover:hover)]:hover:bg-muted/60"
                            >
                              <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full border bg-card text-muted-foreground">
                                <Icon className="size-3.5" aria-hidden="true" />
                              </span>
                              <span className="min-w-0 text-sm">
                                <span className="block">
                                  {item.kind === "scan"
                                    ? "Scanned"
                                    : (CARE_LABEL[item.detail] ?? "Cared for")}{" "}
                                  <span className="font-medium">
                                    {tree?.species ?? item.treeId}
                                  </span>
                                </span>
                                <span className="block text-xs text-muted-foreground">
                                  {item.kind === "scan" ? `${item.detail} · ` : ""}
                                  {formatDistanceToNow(new Date(item.date), { addSuffix: true })}
                                </span>
                              </span>
                            </Link>
                          </li>
                        );
                      })}
                    </ol>
                  )}
                </section>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading your field log" className="space-y-8">
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="h-[88px] animate-pulse rounded-lg bg-muted" />
        ))}
      </div>
      <div className="h-64 animate-pulse rounded-lg border bg-card" />
    </div>
  );
}
