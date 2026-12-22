import { createFileRoute, Link } from "@tanstack/react-router";
import { QRCodeSVG } from "qrcode.react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { HealthBadge } from "@/components/HealthBadge";
import { PageHead } from "@/components/SiteNav";
import { LeafHeatmap } from "@/components/LeafHeatmap";
import { AdoptionModal } from "@/components/AdoptionModal";
import { EcosystemCalculatorModal } from "@/components/EcosystemCalculatorModal";
import { PhenologyModal } from "@/components/PhenologyModal";
import { TreeReceipt } from "@/components/TreeReceipt";
import { treeUrl } from "@/lib/tree-links";
import { useTrees } from "@/lib/use-trees";
import {
  addScanOnApi,
  addStewardshipOnApi,
  adoptTreeOnApi,
  releaseAdoptionOnApi,
  hazardIndex,
  latest,
  makeScan,
  speciesInfo,
  SYMPTOMS,
  type SymptomKey,
} from "@/lib/trees";
import { requireAuthBeforeLoad } from "@/lib/route-guards";
import { fetchMyActivity } from "@/lib/activity";
import { useAuth } from "@/lib/auth-context";
import { screenTreeHealth } from "@/lib/disease-detection";
import { calculateEcosystemBenefits } from "@/lib/ecosystem-calculator";
import {
  AlertTriangle,
  Award,
  Calendar,
  CloudRain,
  Eye,
  Heart,
  QrCode,
  ReceiptText,
  Sparkles,
  Trees,
  Wind,
} from "lucide-react";

export const Route = createFileRoute("/trees/$id")({
  beforeLoad: requireAuthBeforeLoad,
  head: ({ params }) => ({
    meta: [
      { title: `Tree ${params.id} — Leafora Health Record` },
      {
        name: "description",
        content:
          "Campus tree record: health timeline, disease screening, carbon bank, and QR identity.",
      },
      { property: "og:title", content: `Tree ${params.id} — Leafora` },
      { property: "og:description", content: "Campus tree health and carbon log." },
      { property: "og:type", content: "article" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: TreePage,
});

function TreePage() {
  const { id } = Route.useParams();
  const { trees } = useTrees();
  const queryClient = useQueryClient();
  const [rescanning, setRescanning] = useState(false);
  const { user } = useAuth();
  const myActivity = useQuery({ queryKey: ["me", "activity"], queryFn: fetchMyActivity });
  const [sym, setSym] = useState<SymptomKey[]>([]);
  const [rescanGirth, setRescanGirth] = useState("");
  const [rescanHeight, setRescanHeight] = useState("");

  // Modals state
  const [isAdoptionModalOpen, setIsAdoptionModalOpen] = useState(false);
  const [isEcoModalOpen, setIsEcoModalOpen] = useState(false);
  const [isPhenoModalOpen, setIsPhenoModalOpen] = useState(false);
  const [showHeatmap, setShowHeatmap] = useState(false);
  const [receiptScanId, setReceiptScanId] = useState<string | null>(null);

  if (!trees) return <PageHead eyebrow={id} title="Finding this tree…" />;
  const t = trees.find((x) => x.id === id);
  if (!t) {
    return (
      <PageHead
        eyebrow={id}
        title="No tree has this tag."
        intro="It isn't in the campus inventory. Check the tag, or find the tree on the map."
      >
        <Link to="/map" className="press rounded-full bg-white px-6 py-3 font-semibold text-ink">
          Return to Campus Map
        </Link>
      </PageHead>
    );
  }

  const s = latest(t);
  const sp = speciesInfo(t.species);
  const eco = calculateEcosystemBenefits(s.girthCm, s.heightM, sp.woodDensity);
  const prev = t.scans[t.scans.length - 2];
  const hIndex = hazardIndex(s);

  // Pathological disease screening for the latest scan
  const disease = screenTreeHealth(s.symptoms, s.detectedDiseaseId);
  // Quick rescans carry no photo, so show the most recent scan the model read.
  const read = [...t.scans].reverse().find((x) => x.analysis);

  const refreshMine = () => void queryClient.invalidateQueries({ queryKey: ["me", "activity"] });

  async function handleQuickRescan() {
    if (rescanning) return;
    const newG = Number(rescanGirth) > 0 ? Number(rescanGirth) : s.girthCm;
    const newH = Number(rescanHeight) > 0 ? Number(rescanHeight) : s.heightM;
    // Scored on today's signs only, so a treated tree can recover.
    const newScan = makeScan(newG, newH, sym, []);
    setRescanning(true);
    try {
      const updated = await addScanOnApi(id, newScan);
      refreshMine();
      setReceiptScanId(updated.scans[updated.scans.length - 1]?.id ?? null);
      // Inputs clear only once the scan is safely stored, so a failed save can be retried as-is.
      setSym([]);
      setRescanGirth("");
      setRescanHeight("");
    } catch {
      toast.error("Couldn't add this scan.", {
        description: "Your measurements are still filled in. Check your connection and try again.",
      });
    } finally {
      setRescanning(false);
    }
  }

  async function handleAdopt(stewardName: string) {
    try {
      await adoptTreeOnApi(id, stewardName);
      refreshMine();
      toast.success(`You're now the steward of ${t?.species ?? id}.`);
      return true;
    } catch {
      toast.error("Couldn't record the adoption. Someone else may already look after this tree.");
      return false;
    }
  }

  async function handleAddStewardshipLog(
    action: "watering" | "mulching" | "pruning" | "compost" | "observation",
    notes: string,
  ) {
    try {
      await addStewardshipOnApi(id, {
        date: new Date().toISOString().slice(0, 10),
        stewardName: t?.adoptedBy || "Student Steward",
        actionType: action,
        notes,
      });
      refreshMine();
      toast.success("Care entry logged.");
      return true;
    } catch {
      toast.error("Couldn't save that care entry. Please try again.");
      return false;
    }
  }

  const canRelease =
    user?.role === "admin" || (myActivity.data?.treesAdopted.includes(id) ?? false);

  async function handleRelease() {
    try {
      await releaseAdoptionOnApi(id);
      refreshMine();
      toast.success("Adoption released. Another student can now look after this tree.");
    } catch {
      toast.error("Couldn't release this adoption. Please try again.");
    }
  }

  return (
    <div>
      <PageHead
        eyebrow={`${t.id} · ${t.zone}`}
        title={t.species}
        intro={
          <>
            {sp.kannadaName && <span className="font-medium">{sp.kannadaName} · </span>}
            <i>{sp.scientific}</i> · {sp.native ? "Native" : "Non-native"}
          </>
        }
      >
        <button
          type="button"
          onClick={() => setIsAdoptionModalOpen(true)}
          className="press inline-flex items-center gap-2 rounded-full px-5 py-3 text-[0.9375rem] font-semibold bg-white text-ink hover:bg-white/90"
        >
          <Heart className="size-4 text-primary" />
          {t.adoptedBy ? "Stewardship log" : "Adopt this tree"}
        </button>
        <button
          type="button"
          onClick={() => setReceiptScanId(s.id)}
          className="press inline-flex items-center gap-2 rounded-full px-5 py-3 text-[0.9375rem] font-semibold glass hover:bg-white/20"
        >
          <ReceiptText className="size-4" />
          Print QR tag
        </button>
        <button
          type="button"
          onClick={() => setIsPhenoModalOpen(true)}
          className="press inline-flex items-center gap-2 rounded-full px-5 py-3 text-[0.9375rem] font-semibold glass hover:bg-white/20"
        >
          <Calendar className="size-4" />
          Phenology
        </button>
      </PageHead>

      <div className="sheet">
        <div className="shell">
          <nav
            aria-label="Breadcrumb"
            className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground"
          >
            <span>
              <Link to="/map" className="font-semibold text-primary hover:underline">
                Campus map
              </Link>{" "}
              / {t.zone} / <span className="text-foreground">{t.id}</span>
            </span>
            <span className="tabular-nums">
              {t.lat.toFixed(5)}°N, {t.lng.toFixed(5)}°E
            </span>
          </nav>

          {/* Hazard Risk Warning Tag */}
          {hIndex >= 50 && (
            <div className="mt-6 flex items-center gap-3 rounded-lg border border-critical/30 bg-critical/10 p-4 text-critical">
              <AlertTriangle className="h-6 w-6 shrink-0" />
              <div>
                <p className="font-bold text-sm">Hazard Risk Index: {hIndex} / 100</p>
                <p className="text-xs">Flagged for qualified arborist structural inspection.</p>
              </div>
            </div>
          )}

          {/* Health Drop Warning Alert */}
          {prev && s.score < prev.score - 5 && (
            <div
              role="alert"
              className="mt-6 flex items-center justify-between rounded-md bg-critical px-5 py-3.5 text-primary-foreground shadow-md"
            >
              <div className="flex items-center gap-3">
                <AlertTriangle className="h-5 w-5" />
                <span className="text-sm font-semibold">
                  Health Decline Alert: Tree score dropped from {prev.score} → {s.score} since
                  previous scan ({prev.date.slice(0, 10)}).
                </span>
              </div>
              <span className="rounded-xs bg-black/20 px-2 py-1 font-mono text-xs">
                Arborist Review Pending
              </span>
            </div>
          )}

          {/* Primary Grid Dashboard */}
          <div className="mt-10 grid gap-8 lg:grid-cols-12">
            {/* Left Column: Health, Pathology & Care Plan */}
            <div className="lg:col-span-4 space-y-6">
              <div className="rounded-lg border bg-card p-6 space-y-4">
                <div className="flex items-end justify-between border-b pb-4">
                  <div>
                    <span className="eyebrow text-muted-foreground">Health Score</span>
                    <div className="flex items-baseline gap-2 mt-1">
                      <span className="font-display text-7xl font-bold leading-none">
                        {s.score}
                      </span>
                      <span className="text-sm text-muted-foreground">/ 100</span>
                    </div>
                  </div>
                  <HealthBadge cat={s.category} />
                </div>

                {/* Pathological Disease Inference */}
                <div className="space-y-1">
                  <span className="eyebrow text-muted-foreground">Looks most like</span>
                  <p className="text-base font-bold text-foreground">
                    {disease.primaryDisease.commonName}
                  </p>
                  <p className="font-serif italic text-xs text-muted-foreground">
                    {disease.primaryDisease.pathogen}
                  </p>
                  <p className="text-xs text-muted-foreground pt-1">
                    {disease.primaryDisease.description}
                  </p>
                </div>

                {read?.analysis && (
                  <div className="space-y-3 pt-2">
                    <button
                      type="button"
                      aria-expanded={showHeatmap}
                      onClick={() => setShowHeatmap(!showHeatmap)}
                      className="flex w-full items-center justify-center gap-2 rounded-xs border bg-muted/30 px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted"
                    >
                      <Eye className="h-3.5 w-3.5 text-primary" />
                      {showHeatmap ? "Hide leaf heatmap" : "Show what the model looked at"}
                    </button>
                    {showHeatmap && (
                      <LeafHeatmap
                        imageSrc={read.photoUrls?.leafFront}
                        heat={read.analysis.healthHeat}
                        caption={`${Math.round(read.analysis.diseasedProbability * 100)}% likely diseased on ${read.date.slice(0, 10)}`}
                      />
                    )}
                  </div>
                )}

                {/* Organ Score Breakdown */}
                <div className="space-y-2 border-t pt-4 text-xs">
                  <span className="eyebrow text-muted-foreground">Organ Health Scoring</span>
                  <div className="flex items-center justify-between">
                    <span>Foliar Lamina (35%)</span>
                    <span className="font-mono font-semibold">{s.scores.leaf} / 100</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Trunk & Bark (30%)</span>
                    <span className="font-mono font-semibold">{s.scores.trunk} / 100</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Canopy Crown (25%)</span>
                    <span className="font-mono font-semibold">{s.scores.crown} / 100</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Root Collar / Site (10%)</span>
                    <span className="font-mono font-semibold">{s.scores.site} / 100</span>
                  </div>
                </div>

                {/* Actionable Care Plan */}
                <div className="border-t pt-4 space-y-2">
                  <span className="eyebrow text-muted-foreground">Targeted Action Plan</span>
                  <ul className="list-disc space-y-1.5 pl-4 text-xs">
                    {disease.carePlan.map((c, i) => (
                      <li
                        key={i}
                        className={
                          i === 0 && disease.arboristFlagNeeded ? "font-bold text-critical" : ""
                        }
                      >
                        {c}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>

            {/* Center Column: Ecosystem & Biomass Record */}
            <div className="lg:col-span-4 space-y-6">
              <div className="rounded-lg border bg-card p-6 space-y-5">
                <div className="flex items-center justify-between border-b pb-3">
                  <div>
                    <span className="eyebrow text-primary">Pantropical Allometry (Chave 2014)</span>
                    <h3 className="text-2xl">Campus Carbon Record</h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsEcoModalOpen(true)}
                    className="text-xs text-primary font-medium hover:underline"
                  >
                    Expand Eco-Model
                  </button>
                </div>

                <div>
                  <span className="eyebrow text-muted-foreground">Lifetime CO₂e Sequestered</span>
                  <p className="mt-1 font-display text-5xl font-bold text-foreground">
                    {eco.co2StoredKg.toLocaleString()}{" "}
                    <span className="text-xl font-normal text-muted-foreground">kg</span>
                  </p>
                  <p className="text-xs text-muted-foreground mt-1">
                    Equates to {(eco.co2StoredKg / 1000).toFixed(2)} metric tonnes of atmospheric
                    CO₂ locked.
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3 border-t pt-4 text-xs font-mono">
                  <div className="rounded-xs bg-background/50 p-3 border">
                    <span className="text-muted-foreground block text-[10px] uppercase">
                      Dry Biomass
                    </span>
                    <span className="text-lg font-bold text-foreground">
                      {eco.totalBiomassKg.toLocaleString()} kg
                    </span>
                    <span className="text-[10px] text-muted-foreground block">
                      Above + Root System
                    </span>
                  </div>
                  <div className="rounded-xs bg-background/50 p-3 border">
                    <span className="text-muted-foreground block text-[10px] uppercase">
                      Carbon Stock
                    </span>
                    <span className="text-lg font-bold text-healthy">
                      {eco.totalCarbonKg.toLocaleString()} kg C
                    </span>
                    <span className="text-[10px] text-muted-foreground block">
                      47% of dry biomass
                    </span>
                  </div>
                </div>

                {/* Ecosystem Services Cards */}
                <div className="space-y-2 border-t pt-4 text-xs">
                  <span className="eyebrow text-muted-foreground">Annual Environmental Yields</span>
                  <div className="flex items-center justify-between rounded-xs border bg-background/40 p-2.5">
                    <div className="flex items-center gap-2">
                      <Trees className="h-4 w-4 text-healthy" />
                      <span>Annual Oxygen Output:</span>
                    </div>
                    <span className="font-mono font-bold text-healthy">
                      {eco.annualOxygenKg} kg/yr ({eco.peopleOxygenSupported} people)
                    </span>
                  </div>

                  <div className="flex items-center justify-between rounded-xs border bg-background/40 p-2.5">
                    <div className="flex items-center gap-2">
                      <CloudRain className="h-4 w-4 text-copper" />
                      <span>Rainwater Interception:</span>
                    </div>
                    <span className="font-mono font-bold text-copper">
                      {eco.annualRainwaterInterceptedLiters.toLocaleString()} L/yr
                    </span>
                  </div>

                  <div className="flex items-center justify-between rounded-xs border bg-background/40 p-2.5">
                    <div className="flex items-center gap-2">
                      <Wind className="h-4 w-4 text-watch" />
                      <span>Particulate PM2.5 / PM10:</span>
                    </div>
                    <span className="font-mono font-bold text-foreground">
                      {eco.pm25FilteredGrams + eco.pm10FilteredGrams} g/yr
                    </span>
                  </div>
                </div>

                <p className="text-[11px] text-muted-foreground pt-1">
                  D = {eco.diameterCm} cm · H = {s.heightM} m · ρ = {sp.woodDensity} g/cm³ · Canopy
                  Area: {eco.canopyAreaSqM} m²
                </p>
              </div>
            </div>

            {/* Right Column: QR Identity, Stewardship & Timeline */}
            <div className="lg:col-span-4 space-y-6">
              {/* QR Identity Card */}
              <div className="rounded-lg border bg-card p-6 space-y-4">
                <div className="flex items-center justify-between border-b pb-3">
                  <div>
                    <span className="eyebrow text-primary">Physical Identity Placard</span>
                    <h3 className="text-2xl">QR Tag Identity</h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setReceiptScanId(s.id)}
                    className="text-xs text-primary font-medium hover:underline flex items-center gap-1"
                  >
                    <QrCode className="h-3.5 w-3.5" />
                    Print tag
                  </button>
                </div>

                <div className="flex items-center gap-4">
                  <div className="rounded-md border-2 border-stone-800 bg-white p-2 shrink-0">
                    <QRCodeSVG value={treeUrl(t.id)} size={96} />
                  </div>
                  <div className="space-y-1 text-xs">
                    <p className="font-mono font-bold text-sm text-foreground">{t.id}</p>
                    <p className="text-muted-foreground">
                      {t.species} ({sp.kannadaName})
                    </p>
                    <p className="text-stone-500">Fast lookup on campus map & scan history.</p>
                  </div>
                </div>

                {/* Adoption Stewardship Status */}
                <div className="border-t pt-4">
                  <span className="eyebrow text-muted-foreground">Community Adoption</span>
                  {t.adoptedBy ? (
                    <div className="mt-2 rounded-xs bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-500/30 p-3 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                          <Award className="h-4 w-4" />
                          Adopted by {t.adoptedBy}
                        </span>
                        {canRelease && (
                          <button
                            type="button"
                            onClick={() => void handleRelease()}
                            className="text-[10px] text-destructive underline"
                          >
                            Release
                          </button>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => setIsAdoptionModalOpen(true)}
                        className="w-full rounded-xs bg-emerald-800 text-white text-[11px] py-1.5 font-medium hover:bg-emerald-700"
                      >
                        View Adoption Certificate & Log Care
                      </button>
                    </div>
                  ) : (
                    <div className="mt-2 space-y-2">
                      <p className="text-xs text-muted-foreground">
                        This tree is looking for a student, faculty, or club guardian!
                      </p>
                      <button
                        type="button"
                        onClick={() => setIsAdoptionModalOpen(true)}
                        className="w-full rounded-sm bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary/90 flex items-center justify-center gap-2"
                      >
                        <Heart className="h-3.5 w-3.5 fill-current" />
                        Adopt This Campus Tree
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Historical Health Timeline */}
              <div className="rounded-lg border bg-card p-6 space-y-4">
                <span className="eyebrow text-muted-foreground">Health Timeline & Scans</span>
                <ol className="divide-y text-xs">
                  {t.scans.map((x) => (
                    <li key={x.id} className="flex items-center justify-between py-2.5">
                      <div>
                        <span className="font-mono text-foreground font-semibold">
                          {x.date.slice(0, 10)}
                        </span>
                        <p className="text-[11px] text-muted-foreground">
                          Girth: {x.girthCm}cm · Ht: {x.heightM}m{" "}
                          {x.symptoms.length > 0 ? `· (${x.symptoms.length} symptoms)` : ""}
                        </p>
                      </div>
                      <HealthBadge cat={x.category} score={x.score} />
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          </div>

          {/* Quick Rescan Section */}
          <section className="mt-8 rounded-lg border bg-card p-6 md:p-8">
            <h2 className="text-4xl">Log a Follow-Up Rescan</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Perform a routine screening check to update the health timeline and monitor disease
              regression or recovery.
            </p>

            <div className="mt-6 grid gap-6 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-muted-foreground">
                  Updated Girth (GBH in cm)
                </label>
                <input
                  value={rescanGirth}
                  onChange={(e) => setRescanGirth(e.target.value.replace(/[^\d.]/g, ""))}
                  placeholder={`Current: ${s.girthCm} cm`}
                  className="mt-1 w-full rounded-xs border bg-background px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-muted-foreground">
                  Updated Height (meters)
                </label>
                <input
                  value={rescanHeight}
                  onChange={(e) => setRescanHeight(e.target.value.replace(/[^\d.]/g, ""))}
                  placeholder={`Current: ${s.heightM} m`}
                  className="mt-1 w-full rounded-xs border bg-background px-3 py-2 text-sm font-mono"
                />
              </div>
            </div>

            <div className="mt-4">
              <span className="text-xs font-medium text-muted-foreground">
                Tick Active Physical Symptoms
              </span>
              <div className="mt-2 flex flex-wrap gap-2">
                {SYMPTOMS.map((x) => {
                  const on = sym.includes(x.key);
                  return (
                    <button
                      key={x.key}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setSym(on ? sym.filter((k) => k !== x.key) : [...sym, x.key])}
                      className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                        on ? "bg-ink text-ink-foreground border-ink" : "hover:border-foreground/60"
                      }`}
                    >
                      {x.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              onClick={() => void handleQuickRescan()}
              disabled={rescanning}
              aria-busy={rescanning}
              className="press mt-6 rounded-sm bg-ink px-6 py-2.5 text-sm font-semibold text-ink-foreground disabled:opacity-70 [@media(hover:hover)]:hover:bg-primary"
            >
              {rescanning ? "Saving scan…" : "Add Scan to Health Timeline"}
            </button>
          </section>
        </div>
      </div>

      {/* Feature Modals */}
      {receiptScanId && (
        <TreeReceipt
          tree={t}
          scanId={receiptScanId}
          onClose={() => setReceiptScanId(null)}
          primary={{ label: "Done", onClick: () => setReceiptScanId(null) }}
        />
      )}
      <AdoptionModal
        tree={t}
        isOpen={isAdoptionModalOpen}
        onClose={() => setIsAdoptionModalOpen(false)}
        onAdopt={handleAdopt}
        onAddStewardshipLog={handleAddStewardshipLog}
      />
      <EcosystemCalculatorModal
        isOpen={isEcoModalOpen}
        onClose={() => setIsEcoModalOpen(false)}
        initialSpecies={t.species}
        initialGirth={s.girthCm}
        initialHeight={s.heightM}
      />
      <PhenologyModal
        isOpen={isPhenoModalOpen}
        onClose={() => setIsPhenoModalOpen(false)}
        defaultTreeId={t.id}
        defaultSpecies={t.species}
      />
    </div>
  );
}
