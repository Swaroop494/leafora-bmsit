import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { fetchModelCard } from "@/lib/leaf-ai";
import { Reveal } from "@/components/Reveal";
import { PageHead } from "@/components/SiteNav";
import { CtaPrimary } from "@/components/ui/cta";
import { Brain, CheckCircle, Cpu } from "lucide-react";

export const Route = createFileRoute("/method")({
  head: () => ({
    meta: [
      { title: "Method, AI Architecture & Next Steps — Leafora" },
      {
        name: "description",
        content:
          "How Leafora recognises trees and leaf disease with BioCLIP, how accurate it is, and how carbon is estimated.",
      },
      { property: "og:title", content: "Method & AI — Leafora" },
      {
        property: "og:description",
        content: "How Leafora integrates computer vision, deep learning, and campus forestry.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: MethodPage,
});

const pct = (share: number | undefined) =>
  share === undefined ? "…" : `${Math.round(share * 100)}%`;

function MethodPage() {
  const { data: card } = useQuery({ queryKey: ["ml", "model"], queryFn: fetchModelCard });
  const steps = [
    {
      num: "01",
      title: "Openly licensed training photos",
      desc: "Research-grade iNaturalist photos of the ten campus species and twenty other Bengaluru trees, plus labelled healthy and diseased leaves of twelve Indian plants from Mendeley Data.",
    },
    {
      num: "02",
      title: "A pretrained biology model",
      desc: "BioCLIP, a vision model trained on ten million photos of living things, turns each leaf photo into 512 numbers. Its weights are pinned and checked before use.",
    },
    {
      num: "03",
      title: "Two small classifiers",
      desc: "One names the species or says it is none of the ten. The other judges whether the leaf looks diseased. Both were trained for Leafora on top of BioCLIP.",
    },
    {
      num: "04",
      title: "Heatmaps you can check",
      desc: "The model re-reads the photo with each of 25 patches hidden. Patches that change its answer most glow warmest.",
    },
    {
      num: "05",
      title: "Zone Pilot at BMSIT Campus",
      desc: "Deploying the web app across BMSIT zones (Main Block, Library Lawn, Hostel Road, Sports Field) to log initial geo-tagged tree records and ground-truth carbon values.",
    },
    {
      num: "06",
      title: "Field Validation & Iterative Refinement",
      desc: "Refining health scoring weights (Leaf 35%, Trunk 30%, Crown 25%, Site 10%) against certified arborist ground evaluations and expanding native species coverage.",
    },
  ];

  return (
    <div>
      <PageHead
        eyebrow="How the AI works"
        title="A vision model reads the leaf and shows its reasons."
        intro="A vision model reads the leaf. Bark, crown and the signs you tick complete the score. 0–100: Healthy · Watch · Stressed · Critical."
      />

      <div className="sheet">
        <Reveal className="shell space-y-20 md:space-y-28">
          {/* Architectural Pillars */}
          <section className="grid gap-8 md:grid-cols-2">
            <div className="reveal space-y-4 rounded-lg border bg-card p-7 md:p-9">
              <div className="flex items-center gap-3 text-primary">
                <Cpu className="h-6 w-6" />
                <span className="eyebrow">Species recognition</span>
              </div>
              <h3 className="text-3xl leading-tight">Naming the tree from its leaf</h3>
              <p className="leading-relaxed text-muted-foreground">
                Tested on photos by people whose pictures were never used in training.
              </p>
              <ul className="space-y-2.5 text-[0.9375rem] leading-relaxed text-muted-foreground">
                <li className="flex items-start gap-2">
                  <CheckCircle className="h-4 w-4 text-healthy shrink-0 mt-0.5" />
                  <span>
                    Right first time: <b>{pct(card?.species.top1)}</b>
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle className="h-4 w-4 text-healthy shrink-0 mt-0.5" />
                  <span>
                    Right species in the top three: <b>{pct(card?.species.top3)}</b>
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle className="h-4 w-4 text-healthy shrink-0 mt-0.5" />
                  <span>
                    Other trees correctly left unnamed:{" "}
                    <b>{pct(card?.species.otherTreesDeclined)}</b>
                  </span>
                </li>
              </ul>
            </div>

            <div className="reveal space-y-4 rounded-lg border bg-card p-7 md:p-9">
              <div className="flex items-center gap-3 text-primary">
                <Brain className="h-6 w-6" />
                <span className="eyebrow">Leaf health</span>
              </div>
              <h3 className="text-3xl leading-tight">Spotting a diseased leaf</h3>
              <p className="leading-relaxed text-muted-foreground">
                Each plant was tested by a model that had never seen that plant.
              </p>
              <ul className="space-y-2.5 text-[0.9375rem] leading-relaxed text-muted-foreground">
                <li className="flex items-start gap-2">
                  <CheckCircle className="h-4 w-4 text-healthy shrink-0 mt-0.5" />
                  <span>
                    Diseased leaves caught: <b>{pct(card?.leafHealth.diseasedFound)}</b>
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle className="h-4 w-4 text-healthy shrink-0 mt-0.5" />
                  <span>
                    Healthy leaves cleared: <b>{pct(card?.leafHealth.healthyCleared)}</b>
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle className="h-4 w-4 text-healthy shrink-0 mt-0.5" />
                  <span>
                    Outdoor photos flagged as diseased:{" "}
                    <b>{pct(card?.leafHealth.outdoorFlagged)}</b>
                  </span>
                </li>
              </ul>
            </div>
          </section>

          {/* 6-Step Implementation Roadmap */}
          <section className="space-y-8">
            <div>
              <h2 className="reveal text-4xl leading-[1.02] md:text-6xl">
                Six Phases from Pilot to Scale
              </h2>
            </div>

            <div className="grid gap-x-10 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
              {steps.map((s) => (
                <div key={s.num} className="reveal space-y-3 border-t border-foreground/20 pt-5">
                  <span className="font-display text-4xl italic leading-none text-copper">
                    {Number(s.num)}
                  </span>
                  <h3 className="text-2xl leading-tight">{s.title}</h3>
                  <p className="leading-relaxed text-muted-foreground">{s.desc}</p>
                </div>
              ))}
            </div>
          </section>

          {/* Implementation Stack & Technical Limits */}
          <section className="reveal grid gap-8 rounded-lg bg-secondary p-7 md:grid-cols-3 md:p-9">
            <div className="space-y-2">
              <span className="eyebrow text-foreground">Datasets & Benchmarks</span>
              <p className="leading-relaxed text-muted-foreground">
                iNaturalist photos (CC0 and CC BY) for species. “A Database of Leaf Images”,
                Mendeley Data hb74ynkjcn (CC BY 4.0), for leaf health.
              </p>
            </div>
            <div className="space-y-2">
              <span className="eyebrow text-foreground">Deployment Stack</span>
              <p className="leading-relaxed text-muted-foreground">
                TanStack Start on the front, FastAPI and PostGIS behind it, with the model running
                on the server through ONNX Runtime.
              </p>
            </div>
            <div className="space-y-2">
              <span className="eyebrow text-foreground">Scientific Scope & Limitations</span>
              <p className="leading-relaxed text-muted-foreground">
                The model judges healthy or diseased; the named condition is a suggestion from leaf
                colour. Bark and crown use colour rules, not a trained model. Structural hazard
                remediation and systemic treatments require certified arborist on-site validation.
              </p>
            </div>
          </section>

          {/* Future Horizons */}
          <section className="reveal space-y-6 rounded-lg bg-ink p-8 text-ink-foreground md:p-14">
            <div className="max-w-2xl space-y-3">
              <h3 className="text-4xl leading-[1.04] md:text-5xl">
                Autonomous Drones, Satellite NDVI & City-Wide Rollout
              </h3>
              <p className="leading-relaxed opacity-85">
                Next-generation phases envision autonomous multispectral drone canopy imaging,
                ground IoT soil moisture/sap-flow sensors, satellite normalized difference
                vegetation index (NDVI) tracking, and extending the Leafora platform to municipal
                Bangalore urban forest reserves.
              </p>
            </div>
            <div className="pt-2">
              <CtaPrimary to="/capture">Test the capture protocol</CtaPrimary>
            </div>
          </section>
        </Reveal>
      </div>
    </div>
  );
}
