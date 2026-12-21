import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { AnimatePresence, motion } from "motion/react";
import { Fragment, useEffect, useState, type ReactNode } from "react";
import { LogOut, MapPinned, QrCode } from "lucide-react";
import { LanguageSelector } from "./LanguageSelector";
import { QrScannerModal } from "./QrScannerModal";
import { Reveal } from "./Reveal";
import { CtaPrimary } from "./ui/cta";
import { TRANSLATIONS, getCurrentLanguage, type LanguageCode } from "@/lib/i18n";
import { useAuth } from "@/lib/auth-context";
import { scrollStore } from "@/lib/scroll-store";

export function LeafMark({ className = "" }: { className?: string }) {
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
  const [overPage, setOverPage] = useState(false);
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
      setOverPage(y > window.innerHeight * 0.4);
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
    ...(user ? ([{ to: "/dashboard", label: t.navDashboard }] as const) : []),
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
        className="pointer-events-none fixed inset-x-0 top-0 z-50 pt-3 md:pt-5"
      >
        <nav
          aria-label="Main"
          className="shell flex items-center justify-between gap-4 text-white [&>*]:pointer-events-auto"
        >
          <Link
            to="/"
            className={`group flex items-center gap-2.5 rounded-full py-1 pl-1 pr-4 transition-colors duration-500 ${overPage ? "bg-ink/80 backdrop-blur-xl" : ""}`}
            aria-label="Leafora home"
          >
            <span className="grid size-10 place-items-center rounded-full bg-white text-ink transition-transform duration-500 ease-out-expo group-hover:rotate-[18deg]">
              <LeafMark className="size-5" />
            </span>
            <span className="font-display text-[1.7rem] italic leading-none">Leafora</span>
          </Link>

          <div
            className={`flex items-center gap-1 rounded-full p-1.5 transition-colors duration-500 ${
              overPage ? "border border-white/15 bg-ink/80 backdrop-blur-xl" : "glass"
            }`}
          >
            <div
              className="hidden items-center gap-0.5 lg:flex"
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
                    className={`relative whitespace-nowrap rounded-full px-3 py-2 text-[0.9375rem] font-medium transition-colors duration-300 xl:px-3.5 ${
                      active ? "text-white" : "text-white/85 hover:text-white"
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="nav-active"
                        className="absolute inset-0 rounded-full bg-white/25"
                        transition={{ type: "spring", stiffness: 420, damping: 38 }}
                      />
                    )}
                    {hovered === l.to && !active && (
                      <motion.span
                        layoutId="nav-hover"
                        className="absolute inset-0 -z-0 rounded-full bg-white/10"
                        transition={{ type: "spring", stiffness: 500, damping: 38 }}
                      />
                    )}
                    <span className="relative z-10">{l.label}</span>
                  </Link>
                );
              })}
            </div>

            <div className="hidden items-center gap-1.5 lg:flex">
              <div className="hidden xl:block">
                <LanguageSelector />
              </div>
              <button
                type="button"
                onClick={() => setIsQrScanOpen(true)}
                className="grid size-9 place-items-center rounded-full border border-white/10 bg-white/5 text-white transition-colors duration-300 hover:bg-white hover:text-ink"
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
                      className="inline-flex items-center gap-1.5 rounded-full border border-lime/40 bg-lime/10 px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-lime/30"
                      title="Campus Map Editor (Admin)"
                    >
                      <MapPinned className="size-3.5" />
                      <span>Editor</span>
                    </Link>
                  )}
                  <span className="hidden font-mono text-xs text-ink-foreground/75 2xl:inline">
                    {user.college_id}
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      await logout();
                      void navigate({ to: "/" });
                    }}
                    className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-white px-4 py-2 text-sm font-semibold text-ink transition-colors duration-300 hover:bg-white/85"
                  >
                    <LogOut className="size-3.5" />
                    <span>Log out</span>
                  </button>
                </div>
              ) : (
                <Link
                  to="/login"
                  className="whitespace-nowrap rounded-full bg-white px-4.5 py-2 text-sm font-semibold text-ink transition-colors duration-300 hover:bg-white/85"
                >
                  {t.navSignIn}
                </Link>
              )}
            </div>

            <div className="flex items-center gap-1.5 lg:hidden">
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
            className="fixed inset-0 z-40 flex flex-col justify-between overflow-y-auto bg-ink px-6 pb-8 pt-28 text-ink-foreground lg:hidden"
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
                    className="flex items-baseline border-b border-white/10 py-4 font-display text-5xl italic leading-none"
                  >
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
                    className="flex w-full items-center justify-between rounded-full bg-white px-6 py-4 text-lg font-semibold text-ink"
                  >
                    <span>Log out</span>
                    <LogOut className="size-5" />
                  </button>
                </div>
              ) : (
                <Link
                  to="/login"
                  className="flex items-center justify-between rounded-full bg-white px-6 py-4 text-lg font-semibold text-ink"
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
    <footer className="relative flex min-h-[92svh] flex-col justify-between overflow-hidden pt-32 text-white">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-linear-to-b from-transparent via-ink/20 to-ink/80"
      />
      <Reveal className="shell relative flex flex-col items-center text-center">
        <p className="reveal scene-text font-display text-[clamp(2.75rem,7vw,6rem)] italic leading-[0.95] tracking-tight text-balance">
          Measured, monitored and protected.
        </p>
        <div className="reveal mt-9">
          <CtaPrimary to="/capture">Frame a leaf</CtaPrimary>
        </div>
      </Reveal>

      <div className="shell relative mt-24 pb-8">
        <div className="grid gap-10 border-t border-white/25 pt-8 text-[0.9375rem] md:grid-cols-12">
          <p className="max-w-md leading-relaxed text-white/85 md:col-span-5">
            Leafora combines leaf identification, disease screening and Chave biomass allometry into
            one explainable health and carbon record for BMSIT.
          </p>
          <nav aria-label="Footer" className="md:col-span-3">
            <ul className="grid grid-cols-2 gap-x-6 gap-y-2.5">
              {[
                ["/capture", "Capture"],
                ["/map", "Campus map"],
                ["/roadmap", "Feature hub"],
                ["/method", "Method & AI"],
              ].map(([to, label]) => (
                <li key={to}>
                  <Link to={to as "/"} className="link-draw whitespace-nowrap text-white">
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <div className="space-y-1.5 md:col-span-4">
            <p className="font-medium">Swaroop Patil · Gagan KS · Sneha Tapse · Madhurya B O</p>
            <p className="text-white/85">Guide: Chandrashekhar N</p>
            <p className="text-white/85">
              BMS Institute of Technology and Management, Yelahanka, Bangalore
            </p>
          </div>
        </div>
        <p className="mt-8 text-sm text-white/75">
          A proactive AI screening tool, not a replacement for an arborist. Biomass and carbon
          values are estimates.
        </p>
      </div>
    </footer>
  );
}

/** Opening of an inner screen, set directly on the meadow. Follow it with a `sheet`. */
export function PageHead({
  eyebrow,
  title,
  intro,
  children,
}: {
  eyebrow: ReactNode;
  title: string;
  intro?: ReactNode;
  /** Actions shown under the intro. */
  children?: ReactNode;
}) {
  const words = title.split(" ");
  const after = words.length * 45;
  return (
    <header className="shell flex min-h-[66svh] flex-col items-center justify-center pb-14 pt-32 text-center text-white">
      <p className="enter glass rounded-full px-4 py-1.5 text-sm font-medium">{eyebrow}</p>
      <h1 className="scene-title mt-6 max-w-5xl text-balance text-[clamp(2.75rem,6.4vw,5.5rem)] leading-[0.98]">
        {words.map((w, i) => (
          <Fragment key={`${w}-${i}`}>
            <span className="line-mask">
              <span style={{ ["--d" as string]: `${80 + i * 45}ms` }}>{w}</span>
            </span>{" "}
          </Fragment>
        ))}
      </h1>
      {intro && (
        <div
          className="enter scene-text mt-5 max-w-2xl text-pretty text-lg leading-relaxed"
          style={{ ["--d" as string]: `${after + 120}ms` }}
        >
          {intro}
        </div>
      )}
      {children && (
        <div
          className="enter mt-8 flex flex-wrap justify-center gap-2.5"
          style={{ ["--d" as string]: `${after + 220}ms` }}
        >
          {children}
        </div>
      )}
    </header>
  );
}
