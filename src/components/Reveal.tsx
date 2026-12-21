import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useRef, type ReactNode } from "react";

gsap.registerPlugin(useGSAP, ScrollTrigger);

// Set once the first page has loaded. Server-rendered content that is already on screen must not
// blink out and back in, so only later screens animate their first screenful.
let hydrated = false;

/**
 * Scroll reveal: children marked `.reveal` rise in, staggered, as they come on screen. They are
 * hidden only by GSAP, so content is never lost if scripts don't run.
 */
export function Reveal({
  children,
  className = "",
  as: Tag = "div",
}: {
  children: ReactNode;
  className?: string;
  as?: "div" | "section";
}) {
  const ref = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      const firstLoad = !hydrated;
      setTimeout(() => (hydrated = true), 0);
      gsap.matchMedia().add("(prefers-reduced-motion: no-preference)", () => {
        const items = gsap.utils
          .toArray<HTMLElement>(".reveal", ref.current)
          .filter((el) => !firstLoad || el.getBoundingClientRect().top > window.innerHeight);
        if (items.length === 0) return;
        gsap.set(items, { y: 36, autoAlpha: 0 });
        ScrollTrigger.batch(items, {
          start: "top 92%",
          once: true,
          onEnter: (batch) =>
            gsap.to(batch, {
              y: 0,
              autoAlpha: 1,
              duration: 1,
              ease: "expo.out",
              stagger: 0.07,
              // Leaves no transform behind: it would trap fixed dialogs and sticky panels.
              clearProps: "transform,opacity,visibility",
            }),
        });
      });
    },
    { scope: ref },
  );

  return (
    <Tag ref={ref as never} className={className}>
      {children}
    </Tag>
  );
}
