import { Link, type LinkProps } from "@tanstack/react-router";
import { ArrowUpRight } from "lucide-react";
import type { ReactNode } from "react";
import Magnet from "@/components/reactbits/Magnet";

interface CtaProps {
  to: NonNullable<LinkProps["to"]>;
  children: ReactNode;
  className?: string;
}

const SHAPE =
  "press group inline-flex items-center gap-2 rounded-full px-6 py-3.5 text-base font-semibold";
const ARROW =
  "size-4 transition-transform duration-500 ease-out-expo group-hover:translate-x-0.5 group-hover:-translate-y-0.5";

/** Main action on the meadow: a white pill with a slight magnetic pull. */
export function CtaPrimary({ to, children, className = "" }: CtaProps) {
  return (
    <Magnet padding={50} magnetStrength={5} innerClassName="inline-flex">
      <Link
        to={to}
        className={`${SHAPE} bg-white text-ink shadow-lift hover:bg-white/90 ${className}`}
      >
        {children}
        <ArrowUpRight aria-hidden="true" className={ARROW} />
      </Link>
    </Magnet>
  );
}

/** Secondary action on the meadow: a clear glass pill. */
export function CtaGhost({ to, children, className = "" }: CtaProps) {
  return (
    <Link to={to} className={`${SHAPE} glass text-white hover:bg-white/20 ${className}`}>
      {children}
      <ArrowUpRight aria-hidden="true" className={ARROW} />
    </Link>
  );
}

/** Main action on a page sheet. */
export function CtaInk({ to, children, className = "" }: CtaProps) {
  return (
    <Link to={to} className={`${SHAPE} bg-ink text-ink-foreground hover:bg-ink-soft ${className}`}>
      {children}
      <ArrowUpRight aria-hidden="true" className={ARROW} />
    </Link>
  );
}
