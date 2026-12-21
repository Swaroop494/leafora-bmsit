import { ClientOnly, useRouterState } from "@tanstack/react-router";
import { lazy, Suspense, useEffect, useState } from "react";

const MeadowScene = lazy(() => import("./MeadowScene"));

/**
 * The meadow every screen lives in. Mounted once at the root, so changing screens moves the
 * camera instead of reloading a background. A CSS sky stands in until WebGL paints, and stays if
 * WebGL is unavailable.
 */
export function Backdrop() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [active, setActive] = useState(true);
  const [reduced, setReduced] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduced(query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);

  // Only the first screenful and the footer show the scene; pause it everywhere between.
  useEffect(() => {
    const update = () => {
      const vh = window.innerHeight;
      const fromEnd = document.documentElement.scrollHeight - vh - window.scrollY;
      setActive(window.scrollY < vh * 1.1 || fromEnd < vh * 1.1);
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    const ro = new ResizeObserver(update);
    ro.observe(document.body);
    return () => {
      window.removeEventListener("scroll", update);
      ro.disconnect();
    };
  }, []);

  return (
    <div aria-hidden="true" className="sky-fallback pointer-events-none fixed inset-0 -z-10">
      <div
        className={`absolute inset-0 transition-opacity duration-1000 ease-out ${ready ? "opacity-100" : "opacity-0"}`}
      >
        <ClientOnly fallback={null}>
          <Suspense fallback={null}>
            <MeadowScene
              pathname={pathname}
              active={active}
              reduced={reduced}
              onReady={() => setReady(true)}
            />
          </Suspense>
        </ClientOnly>
      </div>
      <div className="scene-scrim absolute inset-0" />
    </div>
  );
}
