import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { LogOut, MapPinned, QrCode } from "lucide-react";
import { LanguageSelector } from "./LanguageSelector";
import { QrScannerModal } from "./QrScannerModal";
import { CtaPrimary } from "./ui/cta";
import GradientWordmark from "./GradientWordmark";
import { TRANSLATIONS, getCurrentLanguage, type LanguageCode } from "@/lib/i18n";
import { useAuth } from "@/lib/auth-context";
import { scrollStore } from "@/lib/scroll-store";

function LeafMark({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M12 21V9M12 9c0-4 3-6 7-6 0 4-2 7-7 6ZM12 13c0-3-2-5-6-5 0 3 2 6 6 5Z"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function SiteNav() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [isQrScanOpen, setIsQrScanOpen] = useState(false);
  const [lang, setLang] = useState<LanguageCode>("en");
  const [hidden, setHidden] = useState(false);
  const [hovered, setHovered] = useState<string | null>(null);
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  useEffect(() => {
    setLang(getCurrentLanguage());
    const handler = () => setLang(getCurrentLanguage());
    window.addEventListener("leafora:lang-update", handler);
    return () => window.removeEventListener("leafora:lang-update", handler);
  }, []);

  // Hide on scroll down, reveal on scroll up.
  useEffect(() => {
    let last = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      if (y < 120) setHidden(false);
      else if (y > last + 6) setHidden(true);
      else if (y < last - 6) setHidden(false);
      last = y;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Close the sheet on navigation and freeze page scroll while it is open.
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    scrollStore.lenis?.stop();
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      scrollStore.lenis?.start();
      document.body.style.overflow = prev;
    };
  }, [open]);

  const t = TRANSLATIONS[lang];

  const links = [
    { to: "/capture", label: t.navCapture },
    { to: "/map", label: t.navMap },
    { to: "/roadmap", label: t.navRoadmap },
    { to: "/method", label: t.navMethod },
  ] as const;

  return (
    <>
      <motion.header
        initial={false}
        animate={{ y: hidden && !open ? "-130%" : 0 }}
        transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
        className="pointer-events-none fixed inset-x-0 top-0 z-50 flex justify-center px-3 pt-3 md:px-6 md:pt-5"
      >
        <nav
          aria-label="Main"
          className="pointer-events-auto flex w-full max-w-5xl items-center justify-between gap-3 rounded-full border border-white/10 bg-ink/75 py-2 pl-2.5 pr-2 text-ink-foreground shadow-[0_20px_60px_-24px_oklch(0.1_0.02_165/0.8)] backdrop-blur-xl"
        >
          <Link
            to="/"
            className="group flex items-center gap-2.5 rounded-full pr-2"
            aria-label="Leafora home"
          >
            <span className="grid size-9 place-items-center rounded-full bg-primary text-primary-foreground transition-transform duration-500 ease-out-expo group-hover:rotate-[18deg]">
              <LeafMark className="size-5" />
            </span>
            <span className="font-display text-[1.65rem] leading-none tracking-tight">Leafora</span>
            <span className="eyebrow hidden pt-0.5 text-ink-foreground/45 xl:inline">BMSIT</span>
          </Link>

          <div
            className="hidden items-center gap-0.5 md:flex"
            onMouseLeave={() => setHovered(null)}
          >
            {links.map((l) => {
              const active = pathname === l.to || pathname.startsWith(`${l.to}/`);
              return (
                <Link
                  key={l.to}
                  to={l.to}
                  onMouseEnter={() => setHovered(l.to)}
                  onFocus={() => setHovered(l.to)}
                  className={`relative rounded-full px-3.5 py-2 text-sm font-medium transition-colors duration-300 ${
                    active
                      ? "text-ink-foreground"
                      : "text-ink-foreground/60 hover:text-ink-foreground"
                  }`}
                >
                  {hovered === l.to && (
                    <motion.span
                      layoutId="nav-hover"
                      className="absolute inset-0 -z-0 rounded-full bg-white/10"
                      transition={{ type: "spring", stiffness: 500, damping: 38 }}
                    />
                  )}
                  <span className="relative z-10">{l.label}</span>
                  {active && (
                    <motion.span
                      layoutId="nav-active"
                      className="absolute inset-x-3.5 -bottom-0.5 h-px bg-primary"
                      transition={{ type: "spring", stiffness: 500, damping: 38 }}
                    />
                  )}
                </Link>
              );
            })}
          </div>

          <div className="hidden items-center gap-2 md:flex">
            <div className="hidden lg:block">
              <LanguageSelector />
            </div>
            <button
              type="button"
              onClick={() => setIsQrScanOpen(true)}
              className="grid size-9 place-items-center rounded-full border border-white/10 bg-white/5 text-ink-foreground/80 transition-colors duration-300 hover:border-primary hover:text-primary"
              title="Scan Campus Tree QR Tag"
              aria-label="Scan campus tree QR tag"
            >
              <QrCode className="size-4" />
            </button>
            {user ? (
              <div className="flex items-center gap-2">
                {user.role === "admin" && (
                  <Link
                    to="/admin/campus"
                    className="inline-flex items-center gap-1.5 rounded-full border border-lime/40 bg-lime/10 px-3 py-1.5 text-xs font-medium text-lime transition-colors hover:bg-lime/20"
                    title="Campus Map Editor (Admin)"
                  >
                    <MapPinned className="size-3.5" />
                    <span>Editor</span>
                  </Link>
                )}
                <span className="hidden font-mono text-xs text-ink-foreground/75 xl:inline">
                  {user.college_id}
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    await logout();
                    void navigate({ to: "/" });
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-semibold text-ink-foreground transition-colors duration-300 hover:border-primary hover:bg-primary hover:text-primary-foreground"
                >
                  <LogOut className="size-3.5" />
                  <span>Log out</span>
                </button>
              </div>
            ) : (
              <Link
                to="/login"
                className="rounded-full bg-ink-foreground px-4 py-2 text-sm font-semibold text-ink transition-colors duration-300 hover:bg-primary hover:text-primary-foreground"
              >
                {t.navSignIn}
              </Link>
            )}
          </div>

          <div className="flex items-center gap-2 md:hidden">
            <button
              type="button"
              onClick={() => setIsQrScanOpen(true)}
              className="grid size-9 place-items-center rounded-full border border-white/10 bg-white/5 text-ink-foreground/80"
              aria-label="Scan QR Tag"
            >
              <QrCode className="size-4" />
            </button>
            <button
              type="button"
              aria-expanded={open}
              aria-controls="mobile-menu"
              aria-label={open ? "Close menu" : "Open menu"}
              onClick={() => setOpen((v) => !v)}
              className="relative grid size-9 place-items-center rounded-full bg-ink-foreground text-ink"
            >
              <span
                className={`absolute h-px w-4 bg-current transition-transform duration-500 ease-out-expo ${open ? "rotate-45" : "-translate-y-[3px]"}`}
              />
              <span
                className={`absolute h-px w-4 bg-current transition-transform duration-500 ease-out-expo ${open ? "-rotate-45" : "translate-y-[3px]"}`}
              />
            </button>
          </div>
        </nav>
      </motion.header>

      <AnimatePresence>
        {open && (
          <motion.div
            id="mobile-menu"
            data-lenis-prevent
            initial={{ clipPath: "circle(0% at calc(100% - 2rem) 2.5rem)" }}
            animate={{ clipPath: "circle(150% at calc(100% - 2rem) 2.5rem)" }}
            exit={{ clipPath: "circle(0% at calc(100% - 2rem) 2.5rem)" }}
            transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
            className="fixed inset-0 z-40 flex flex-col justify-between overflow-y-auto bg-ink px-6 pb-8 pt-28 text-ink-foreground md:hidden"
          >
            <ul className="space-y-1">
              {links.map((l, i) => (
                <motion.li
                  key={l.to}
                  initial={{ opacity: 0, y: 28 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.15 + i * 0.07, duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
                >
                  <Link
                    to={l.to}
                    className="flex items-baseline gap-4 border-b border-white/10 py-4 font-display text-5xl leading-none"
                  >
                    <span className="eyebrow text-primary">0{i + 1}</span>
                    {l.label}
                  </Link>
                </motion.li>
              ))}
            </ul>
            <div className="mt-10 space-y-5">
              <LanguageSelector className="w-fit" />
              {user ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-sm">
                    <span className="font-mono text-xs text-lime">{user.college_id}</span>
                    <span className="text-ink-foreground/75">{user.name}</span>
                  </div>
                  {user.role === "admin" && (
                    <Link
                      to="/admin/campus"
                      className="flex items-center justify-between rounded-full border border-lime/40 bg-lime/10 px-6 py-3.5 text-base font-semibold text-lime"
                    >
                      <span>Campus Map Editor</span>
                      <MapPinned className="size-4" />
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={async () => {
                      await logout();
                      setOpen(false);
                      void navigate({ to: "/" });
                    }}
                    className="flex w-full items-center justify-between rounded-full bg-primary px-6 py-4 text-lg font-semibold text-primary-foreground"
                  >
                    <span>Log out</span>
                    <LogOut className="size-5" />
                  </button>
                </div>
              ) : (
                <Link
                  to="/login"
                  className="flex items-center justify-between rounded-full bg-primary px-6 py-4 text-lg font-semibold text-primary-foreground"
                >
                  {t.navSignIn}
                  <span aria-hidden="true">→</span>
                </Link>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <QrScannerModal isOpen={isQrScanOpen} onClose={() => setIsQrScanOpen(false)} />
    </>
  );
}

export function SiteFooter() {
  return (
    <footer className="grain-dark relative mt-24 overflow-hidden rounded-t-[2.25rem] bg-ink text-ink-foreground md:mt-32 md:rounded-t-[3.5rem]">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-40 -top-40 size-[34rem] rounded-full bg-primary/15 blur-[120px]"
      />
      <div className="relative z-10 mx-auto max-w-7xl px-5 pb-6 pt-20 md:px-10 md:pt-28">
        <div className="flex flex-col gap-10 md:flex-row md:items-end md:justify-between">
          <div className="max-w-3xl">
            <p className="eyebrow text-lime">Healthy trees, healthy campus</p>
            <p className="mt-5 font-display text-5xl leading-[0.95] md:text-7xl">
              Measured, monitored
              <br />
              and <em className="text-primary">protected.</em>
            </p>
          </div>
          <CtaPrimary to="/capture">Frame a leaf</CtaPrimary>
        </div>

        <div className="mt-20 grid gap-10 border-t border-white/10 pt-10 md:grid-cols-12">
          <p className="max-w-xl text-sm leading-relaxed text-ink-foreground/65 md:col-span-6">
            Leafora combines computer vision tree leaf identification (TreeID), deep learning
            pathological disease screening (Plant-Health-Monitoring), and Chave pantropical biomass
            allometry to build an explainable campus carbon bank for BMSIT.
          </p>
          <nav aria-label="Footer" className="md:col-span-2">
            <p className="eyebrow text-ink-foreground/40">Explore</p>
            <ul className="mt-4 space-y-2.5 text-sm">
              {[
                ["/capture", "Capture"],
                ["/map", "Campus map"],
                ["/roadmap", "Feature hub"],
                ["/method", "Method & AI"],
              ].map(([to, label]) => (
                <li key={to}>
                  <Link
                    to={to as "/"}
                    className="link-draw text-ink-foreground/80 transition-colors hover:text-ink-foreground"
                  >
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <div className="space-y-2 text-sm md:col-span-4">
            <p className="eyebrow text-lime">Guide · Chandrashekhar N</p>
            <p className="font-medium">Swaroop Patil · Gagan KS · Sneha Tapse · Madhurya B O</p>
            <p className="text-xs text-ink-foreground/55">
              BMS Institute of Technology and Management, Yelahanka, Bangalore
            </p>
            <p className="pt-3 text-xs leading-relaxed text-ink-foreground/45">
              A proactive AI screening tool, not a replacement for an arborist. Biomass and carbon
              values are estimates.
            </p>
          </div>
        </div>
      </div>
      <GradientWordmark />
    </footer>
  );
}

export function PageHead({
  eyebrow,
  title,
  intro,
}: {
  eyebrow: string;
  title: string;
  intro?: string;
}) {
  const words = title.split(" ");
  return (
    <header className="relative isolate overflow-hidden">
      <div aria-hidden="true" className="aura absolute inset-0 -z-10 opacity-80" />
      <div
        aria-hidden="true"
        className="absolute -right-24 top-6 -z-10 size-[26rem] rounded-full border border-foreground/10"
      />
      <div
        aria-hidden="true"
        className="absolute -right-4 top-24 -z-10 size-[16rem] rounded-full border border-foreground/10"
      />
      <div className="mx-auto max-w-7xl px-5 pb-12 pt-10 md:px-10 md:pb-16 md:pt-14">
        <p className="enter eyebrow flex items-center gap-3 text-primary">
          <span className="h-px w-8 bg-primary" />
          {eyebrow}
        </p>
        <h1 className="mt-6 max-w-5xl text-balance text-[clamp(2.75rem,7.5vw,6.5rem)] leading-[0.92]">
          {words.map((w, i) => (
            <span key={`${w}-${i}`} className="line-mask mr-[0.22em] inline-block align-top">
              <span style={{ ["--d" as string]: `${i * 55}ms` }}>{w}</span>
            </span>
          ))}
        </h1>
        {intro && (
          <p
            className="enter mt-8 max-w-2xl text-pretty text-lg leading-relaxed text-muted-foreground"
            style={{ ["--d" as string]: `${words.length * 55 + 120}ms` }}
          >
            {intro}
          </p>
        )}
      </div>
    </header>
  );
}
