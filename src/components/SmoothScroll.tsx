import { useEffect } from "react";
import { useRouter } from "@tanstack/react-router";
import Lenis from "lenis";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { scrollStore } from "@/lib/scroll-store";

gsap.registerPlugin(ScrollTrigger);

/**
 * Mounts Lenis smooth scroll and keeps GSAP ScrollTrigger in lock-step with it.
 * Renders nothing. Falls back to native scrolling for reduced-motion users.
 */
export function SmoothScroll() {
  const router = useRouter();

  // Data that arrives late changes the page height, which moves every scroll trigger.
  useEffect(() => {
    let height = 0;
    const refresh = gsap.delayedCall(0.2, () => ScrollTrigger.refresh()).pause();
    const ro = new ResizeObserver(() => {
      const next = document.body.scrollHeight;
      if (Math.abs(next - height) < 2) return;
      height = next;
      refresh.restart(true);
    });
    ro.observe(document.body);
    return () => {
      ro.disconnect();
      refresh.kill();
    };
  }, []);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const lenis = new Lenis({
      duration: 1.15,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
      wheelMultiplier: 0.95,
      touchMultiplier: 1.4,
    });
    scrollStore.lenis = lenis;

    lenis.on("scroll", (l: Lenis) => {
      scrollStore.y = l.scroll;
      scrollStore.velocity = l.velocity;
      ScrollTrigger.update();
    });

    const tick = (time: number) => lenis.raf(time * 1000);
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);

    const onPointer = (e: PointerEvent) => {
      scrollStore.pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
      scrollStore.pointer.y = (e.clientY / window.innerHeight) * 2 - 1;
    };
    window.addEventListener("pointermove", onPointer, { passive: true });

    // Start every navigation at the top, without animating through the old page.
    const unsubscribe = router.subscribe("onResolved", ({ hrefChanged }) => {
      if (!hrefChanged) return;
      lenis.scrollTo(0, { immediate: true, force: true });
      requestAnimationFrame(() => ScrollTrigger.refresh());
    });

    return () => {
      unsubscribe();
      window.removeEventListener("pointermove", onPointer);
      gsap.ticker.remove(tick);
      lenis.destroy();
      scrollStore.lenis = null;
    };
  }, [router]);

  return null;
}
