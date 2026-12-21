import { useGSAP } from "@gsap/react";
import { createFileRoute } from "@tanstack/react-router";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useRef } from "react";
import { Reveal } from "@/components/Reveal";
import { CtaGhost, CtaInk, CtaPrimary } from "@/components/ui/cta";

gsap.registerPlugin(useGSAP, ScrollTrigger);

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Leafora — Mapping & protecting campus trees with AI" },
      {
        name: "description",
        content:
          "Photograph a tree, get species, health score, carbon value and a care plan, then log it on the BMSIT campus map.",
      },
      { property: "og:title", content: "Leafora — Campus Tree Health Inventory" },
      {
        property: "og:description",
        content: "Geo-tagged inventory, AI health screening and carbon estimates for campus trees.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

const HEADLINE = ["Trees work hard.", "Let’s keep the record."].map((line) => line.split(" "));
const SPECIES = ["Neem", "Rain Tree", "Gulmohar", "Peepal", "Honge"];
const GAP =
  "Campus trees give shade, cooling, cleaner air and habitat. Yet shrinking girth, oozing sap and discoloured leaves go unnoticed until a branch falls, or the tree is gone.";

const objectives = [
  ["Geo-tagged inventory", "A dependable digital record of every campus tree."],
  ["Species identification", "Top-3 species with confidence from leaf, bark and flower."],
  ["Multi-input screening", "Leaf, trunk and crown models fused into one score."],
  ["Actionable care", "Recommendations that go to qualified review."],
  ["Carbon value", "Estimated storage from girth, height and wood density."],
  ["Student participation", "Adopt, rescan and protect — a living campus record."],
] as const;
const steps = [
  ["Capture", "Guided photos plus GPS."],
  ["Identify", "Top-3 species with confidence."],
  ["Assess", "Health score and care plan."],
  ["Map & monitor", "Log on the campus map."],
] as const;

function Index() {
  const scope = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      gsap.matchMedia().add("(prefers-reduced-motion: no-preference)", () => {
        // The hero copy drifts up and dissolves while the camera lifts into the sky.
        gsap.to("[data-hero-copy]", {
          yPercent: -28,
          autoAlpha: 0,
          ease: "none",
          scrollTrigger: {
            trigger: "[data-hero]",
            start: "top top",
            end: "70% top",
            scrub: true,
          },
        });
        // The statement lights up word by word as it is read.
        gsap.fromTo(
          "[data-word]",
          { opacity: 0.16 },
          {
            opacity: 1,
            ease: "none",
            stagger: 0.5,
            scrollTrigger: {
              trigger: "[data-statement]",
              start: "top 78%",
              end: "bottom 45%",
              scrub: 0.4,
            },
          },
        );
        // The sample record counts up to its score.
        const score = { v: 0 };
        const label = scope.current?.querySelector("[data-score]");
        gsap
          .timeline({
            scrollTrigger: { trigger: "[data-record]", start: "top 75%", once: true },
            defaults: { duration: 1.6, ease: "expo.out" },
          })
          .to(score, {
            v: 74,
            onUpdate: () => {
              if (label) label.textContent = String(Math.round(score.v));
            },
          })
          .from("[data-score-bar]", { scaleX: 0, transformOrigin: "left" }, 0);
      });
    },
    { scope },
  );

  return (
    <div ref={scope}>
      <section
        data-hero
        className="relative flex min-h-svh flex-col items-center justify-between pb-10 pt-24 text-center text-white"
      >
        <div data-hero-copy className="shell my-auto flex flex-col items-center py-8">
          <p className="enter glass flex items-center gap-2.5 rounded-full p-1 pr-4 text-sm font-medium">
            <span className="rounded-full bg-white px-3 py-1 font-semibold text-ink">BMSIT</span>
            Campus tree health inventory
          </p>
          <h1 className="scene-title mt-6 text-[clamp(3.1rem,8.2vw,7.25rem)] leading-[0.94]">
            {HEADLINE.map((words, row) => (
              <span key={row} className="block">
                {words.map((w, i) => (
                  <span key={w}>
                    <span className="line-mask">
                      <span style={{ ["--d" as string]: `${100 + (row * 3 + i) * 60}ms` }}>
                        {w}
                      </span>
                    </span>{" "}
                  </span>
                ))}
              </span>
            ))}
          </h1>
          <p
            className="enter scene-text mt-6 max-w-xl text-pretty text-lg leading-relaxed"
            style={{ ["--d" as string]: "560ms" }}
          >
            Photograph a tree and get its species, health score, carbon value and a care plan, then
            log it on the campus map.
          </p>
          <div
            className="enter mt-8 flex flex-wrap justify-center gap-3"
            style={{ ["--d" as string]: "680ms" }}
          >
            <CtaPrimary to="/capture">Frame a leaf</CtaPrimary>
            <CtaGhost to="/map">Explore the campus map</CtaGhost>
          </div>
        </div>
        <div className="enter shell" style={{ ["--d" as string]: "860ms" }}>
          <p className="glass mx-auto w-fit rounded-full px-3.5 py-1 text-sm">
            Species you can meet on campus
          </p>
          <ul className="scene-text mt-4 flex flex-wrap items-baseline justify-center gap-x-9 gap-y-1 font-display text-2xl italic md:gap-x-14 md:text-3xl">
            {SPECIES.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        </div>
      </section>

      <div className="sheet">
        <section className="shell py-12 md:py-20">
          <h2
            data-statement
            className="max-w-6xl text-pretty text-[clamp(2.1rem,5vw,4.5rem)] leading-[1.06]"
          >
            {GAP.split(" ").map((w, i) => (
              <span key={i} data-word>
                {w}{" "}
              </span>
            ))}
          </h2>
        </section>

        <Reveal as="section" className="shell py-16 md:py-24">
          <h2 className="reveal max-w-3xl text-balance text-4xl leading-[1.02] md:text-6xl">
            Six things Leafora does for a campus.
          </h2>
          <dl className="mt-12 grid gap-x-10 gap-y-9 sm:grid-cols-2 lg:grid-cols-3">
            {objectives.map(([t, d]) => (
              <div key={t} className="reveal border-t border-foreground/20 pt-5">
                <dt className="text-xl font-semibold tracking-tight">{t}</dt>
                <dd className="mt-2 max-w-xs leading-relaxed text-muted-foreground">{d}</dd>
              </div>
            ))}
          </dl>
        </Reveal>

        <Reveal as="section" className="shell py-16 md:py-24">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <h2 className="reveal text-4xl leading-[1.02] md:text-6xl">
              Photograph a tree,
              <br />
              get a care plan.
            </h2>
            <div className="reveal">
              <CtaInk to="/capture">Start a capture</CtaInk>
            </div>
          </div>
          <ol className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {steps.map(([t, d], i) => (
              <li
                key={t}
                className="reveal flex min-h-56 flex-col justify-between rounded-lg bg-secondary p-6"
              >
                <span className="font-display text-5xl italic leading-none text-copper">
                  {i + 1}
                </span>
                <div>
                  <h3 className="text-3xl leading-none">{t}</h3>
                  <p className="mt-2 leading-relaxed text-muted-foreground">{d}</p>
                </div>
              </li>
            ))}
          </ol>
        </Reveal>

        <Reveal
          as="section"
          className="shell grid items-center gap-10 py-16 md:grid-cols-12 md:py-24"
        >
          <div className="md:col-span-5">
            <h2 className="reveal text-4xl leading-[1.02] md:text-5xl">
              One scan becomes a campus carbon record.
            </h2>
            <p className="reveal mt-5 leading-relaxed text-muted-foreground">
              Carbon is about 47% of dry biomass; multiply by 3.67 for CO₂ equivalent. Every 100 kg
              of dry biomass holds <b className="text-foreground">47 kg C, or 172.5 kg CO₂e</b>.
            </p>
          </div>
          <div
            data-record
            className="reveal rounded-lg border bg-card p-7 shadow-lift md:col-span-7 md:p-10"
          >
            <div className="flex items-baseline justify-between gap-4">
              <h3 className="text-4xl">Neem</h3>
              <span className="text-sm text-muted-foreground">Example result, not a real tree</span>
            </div>
            <div className="mt-7 flex items-end gap-4">
              <span data-score className="font-display text-8xl leading-none tabular-nums">
                74
              </span>
              <span className="pb-3 text-muted-foreground">
                / 100 · <b className="text-foreground">Watch</b>
              </span>
            </div>
            <div className="mt-6 h-2 overflow-hidden rounded-full bg-muted" aria-hidden="true">
              <div data-score-bar className="h-full w-[74%] rounded-full bg-watch" />
            </div>
            <p className="mt-6">Early leaf spot. Repeat scans support early detection.</p>
            <p className="mt-1 text-muted-foreground">
              Suggested care: prune, then apply neem-oil spray after review.
            </p>
          </div>
        </Reveal>
      </div>
    </div>
  );
}
