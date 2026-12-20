import { Link, type LinkProps } from "@tanstack/react-router";
import { ArrowUpRight } from "lucide-react";
import type { ReactNode } from "react";
import Magnet from "@/components/reactbits/Magnet";
import StarBorder from "@/components/reactbits/StarBorder";

type Tone = "dark" | "light";

interface CtaProps {
  to: NonNullable<LinkProps["to"]>;
  children: ReactNode;
  className?: string;
  /** Surface the button sits on. Drives border and text colours. */
  tone?: Tone;
  magnetic?: boolean;
}

/**
 * Primary call to action: persimmon fill, orbiting star-border light, magnetic pull.
 * Built from ReactBits `StarBorder` + `Magnet`.
 */
export function CtaPrimary({ to, children, className = "", magnetic = true }: CtaProps) {
  const button = (
    <StarBorder
      as={Link}
      to={to}
      theme="dark"
      color="#ffd9bf"
      trailColor="#ffffff"
      radius={999}
      thickness={1.5}
      duration={4.2}
      trailLength={0.35}
      stars={2}
      glow={0.7}
      sparkle
      backgroundColor="var(--primary)"
      textColor="var(--primary-foreground)"
      borderColor="rgba(255,255,255,0.35)"
      className={`group !px-7 !py-4 text-[0.95rem] font-semibold tracking-tight ${className}`}
    >
      <span>{children}</span>
      <ArrowUpRight
        aria-hidden="true"
        className="size-4 transition-transform duration-500 ease-out-expo group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
      />
    </StarBorder>
  );
  return magnetic ? (
    <Magnet padding={50} magnetStrength={4} innerClassName="inline-flex">
      {button}
    </Magnet>
  ) : (
    button
  );
}

/** Quiet secondary action with a drawn underline and nudging arrow. */
export function CtaGhost({ to, children, className = "", tone = "dark" }: CtaProps) {
  const palette =
    tone === "dark"
      ? "border-white/20 text-ink-foreground hover:border-white/50 hover:bg-white/5"
      : "border-foreground/20 text-foreground hover:border-foreground/50 hover:bg-foreground/5";
  return (
    <Link
      to={to}
      className={`group inline-flex items-center gap-2 rounded-full border px-6 py-3.5 text-[0.95rem] font-medium tracking-tight transition-[border-color,background-color] duration-500 ${palette} ${className}`}
    >
      <span>{children}</span>
      <ArrowUpRight
        aria-hidden="true"
        className="size-4 opacity-60 transition-all duration-500 ease-out-expo group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100"
      />
    </Link>
  );
}
