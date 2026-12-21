import { createFileRoute } from "@tanstack/react-router";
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
          "Explainable AI engine architecture: TreeID leaf curvature identification, Plant-Health-Monitoring disease classification, MobileNetV3 transfer learning, and Chave allometric carbon models.",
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

function MethodPage() {
  const steps = [
    {
      num: "01",
      title: "Survey & Dataset Assembly",
      desc: "Collecting multi-angle campus tree imagery (leaves, bark, crowns) combined with benchmark datasets: PlantVillage for foliar pathologies, Leafsnap for leaf boundaries, and local Bangalore urban forestry records.",
    },
    {
      num: "02",
      title: "Preprocessing & Leaf Segmentation",
      desc: "Color-based background segmentation (TreeID pipeline) to isolate clean leaf silhouettes from outdoor mobile noise. Contrast normalization, histogram equalization, and bounding contour extraction.",
    },
    {
      num: "03",
      title: "Model Training & Transfer Learning",
      desc: "Fine-tuning lightweight MobileNetV3 and EfficientNet backbones with transfer learning. Fusing multi-scale Histograms of Curvature over Scale (HoCS) descriptors with deep CNN spatial feature maps.",
    },
    {
      num: "04",
      title: "Explainable AI Engine (Grad-CAM)",
      desc: "Generating Gradient-weighted Class Activation Mappings (Grad-CAM) to project neural attention heatmaps onto leaf images, highlighting exact lesion foci for transparent arborist review.",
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
        title="An explainable AI engine scores tree health."
        intro="Transfer learning (MobileNetV3 / EfficientNet) fused with TreeID leaf curvature analysis and Plant-Health-Monitoring disease classification. Score 0–100: Healthy · Watch · Stressed · Critical."
      />

      <div className="sheet">
        <Reveal className="shell space-y-20 md:space-y-28">
          {/* Architectural Pillars */}
          <section className="grid gap-8 md:grid-cols-2">
            {/* Pillar 1: TreeID */}
            <div className="reveal space-y-4 rounded-lg border bg-card p-7 md:p-9">
              <div className="flex items-center gap-3 text-primary">
                <Cpu className="h-6 w-6" />
                <span className="eyebrow">TreeID Architecture (Manu Chopra)</span>
              </div>
              <h3 className="text-3xl leading-tight">Leaf Identification by Shape & Curvature</h3>
              <p className="leading-relaxed text-muted-foreground">
                Based on Stanford CS231n research by Manu Chopra, TreeID solves real-world mobile
                capture noise (shadows, varying illumination, motion blur) through color
                segmentation and boundary contour descriptors:
              </p>
              <ul className="space-y-2.5 text-[0.9375rem] leading-relaxed text-muted-foreground">
                <li className="flex items-start gap-2">
                  <CheckCircle className="h-4 w-4 text-healthy shrink-0 mt-0.5" />
                  <span>
                    <b>Color Segmentation:</b> Isolates the green leaf lamina from background
                    interference.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle className="h-4 w-4 text-healthy shrink-0 mt-0.5" />
                  <span>
                    <b>Histograms of Curvature over Scale (HoCS):</b> Captures multi-scale margin
                    traits (serrated vs smooth vs lobed).
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle className="h-4 w-4 text-healthy shrink-0 mt-0.5" />
                  <span>
                    <b>ConvNet Embedding:</b> Compact (conv-relu-pool)x2 + affine pipeline yields
                    robust top-3 species candidates with confidence scores.
                  </span>
                </li>
              </ul>
            </div>

            {/* Pillar 2: Plant-Health-Monitoring */}
            <div className="reveal space-y-4 rounded-lg border bg-card p-7 md:p-9">
              <div className="flex items-center gap-3 text-primary">
                <Brain className="h-6 w-6" />
                <span className="eyebrow">Plant-Health-Monitoring (CodeByPinar)</span>
              </div>
              <h3 className="text-3xl leading-tight">Pathological Disease Screening & Grad-CAM</h3>
              <p className="leading-relaxed text-muted-foreground">
                Based on deep learning pipelines by Pınar Topuz (CodeByPinar), this module automates
                foliar and trunk disease classification using benchmark models trained on
                PlantVillage and agricultural datasets:
              </p>
              <ul className="space-y-2.5 text-[0.9375rem] leading-relaxed text-muted-foreground">
                <li className="flex items-start gap-2">
                  <CheckCircle className="h-4 w-4 text-healthy shrink-0 mt-0.5" />
                  <span>
                    <b>Multi-Class Pathologies:</b> Classifies Early Leaf Spot, Powdery Mildew,
                    Bacterial Blight, Rust, Anthracnose, Gummosis, and Borers.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle className="h-4 w-4 text-healthy shrink-0 mt-0.5" />
                  <span>
                    <b>Grad-CAM Explainability:</b> Computes gradients of the target class to
                    visualize exactly which pixels triggered the diagnostic prediction.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle className="h-4 w-4 text-healthy shrink-0 mt-0.5" />
                  <span>
                    <b>Actionable Care Guidance:</b> Pairs each condition with organic biological
                    remedies (Neem oil, potassium bicarbonate) and arborist escalations.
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
                PlantVillage (54,000+ pathological images), iNaturalist / PlantNet, Leafsnap
                boundary collection, and BMSIT local field survey dataset.
              </p>
            </div>
            <div className="space-y-2">
              <span className="eyebrow text-foreground">Deployment Stack</span>
              <p className="leading-relaxed text-muted-foreground">
                Vite 8, TanStack Router/Start, Tailwind CSS v4, PWA Service Worker caching, and
                client-side Web Audio MediaRecorder.
              </p>
            </div>
            <div className="space-y-2">
              <span className="eyebrow text-foreground">Scientific Scope & Limitations</span>
              <p className="leading-relaxed text-muted-foreground">
                Screening tool for early detection; structural hazard remediation and systemic
                treatments require certified arborist on-site validation.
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
