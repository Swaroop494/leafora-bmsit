import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { useRef, type ReactNode } from "react";
import { LeafMark } from "@/components/SiteNav";

gsap.registerPlugin(useGSAP);

interface AuthCardProps {
  title: string;
  subtitle: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}

/**
 * Centered sign-in card. One entrance on mount: the card rises out of a soft blur, then its
 * rows follow with a compressing stagger.
 */
export function AuthCard({ title, subtitle, children, footer }: AuthCardProps) {
  const scope = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      gsap.matchMedia().add("(prefers-reduced-motion: no-preference)", () => {
        gsap
          .timeline({ defaults: { ease: "expo.out" } })
          .from("[data-auth-card]", {
            y: 18,
            opacity: 0,
            filter: "blur(6px)",
            duration: 0.8,
            clearProps: "filter",
          })
          .from(
            "[data-auth-row]",
            { y: 10, opacity: 0, duration: 0.5, stagger: { amount: 0.3, ease: "power2.out" } },
            "<0.15",
          );
      });
    },
    { scope },
  );

  return (
    <div ref={scope} className="grid min-h-svh place-items-center px-5 pb-12 pt-28">
      <div data-auth-card className="w-full max-w-[27rem]">
        <div className="rounded-[2rem] border border-white/60 bg-card/92 px-6 py-8 shadow-lift backdrop-blur-xl sm:px-9 sm:py-9">
          <div data-auth-row className="flex flex-col items-center text-center">
            <span className="grid size-11 place-items-center rounded-full bg-ink text-white">
              <LeafMark className="size-5" />
            </span>
            <h1 className="mt-5 text-4xl leading-none text-balance">{title}</h1>
            <p className="mt-3 max-w-[30ch] text-sm leading-relaxed text-muted-foreground text-pretty">
              {subtitle}
            </p>
          </div>
          <div className="mt-8">{children}</div>
        </div>
        {footer && (
          <div data-auth-row className="mt-4 text-center text-sm">
            <div className="glass inline-block rounded-full px-3 py-1.5 text-white">{footer}</div>
          </div>
        )}
      </div>
    </div>
  );
}

/** Submit button with press feedback; the label swaps in place while busy. */
export function AuthSubmit({
  busy,
  idle,
  busyLabel,
}: {
  busy: boolean;
  idle: string;
  busyLabel: string;
}) {
  return (
    <button
      type="submit"
      disabled={busy}
      aria-busy={busy}
      className="press w-full rounded-full bg-ink px-6 py-3.5 text-sm font-semibold text-ink-foreground disabled:opacity-70 [@media(hover:hover)]:hover:bg-ink-soft"
    >
      <span className="inline-flex items-center justify-center gap-2">
        {busy && (
          <span
            aria-hidden="true"
            className="size-3.5 animate-spin rounded-full border-2 border-current border-r-transparent [animation-duration:600ms]"
          />
        )}
        {busy ? busyLabel : idle}
      </span>
    </button>
  );
}
