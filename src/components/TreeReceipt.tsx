import * as Dialog from "@radix-ui/react-dialog";
import { QRCodeCanvas, QRCodeSVG } from "qrcode.react";
import { Download, Printer, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { downloadCanvas, drawTag } from "@/lib/tag-image";
import { estimateCarbon, speciesInfo, type Tree } from "@/lib/trees";
import { treeUrl } from "@/lib/tree-links";

interface TreeReceiptProps {
  tree: Tree;
  /** Which entry in the tree's history to print. Defaults to the latest. */
  scanId?: string | undefined;
  loggedBy?: string | undefined;
  onClose: () => void;
  /** Main action once the slip is printed. */
  primary: { label: string; onClick: () => void };
  secondary?: { label: string; onClick: () => void } | undefined;
}

/** Matches the `receipt-feed` animation in styles.css. */
const PRINT_MS = 3200;

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="shrink-0">{label}</dt>
      <dd className="text-right font-semibold">{value}</dd>
    </div>
  );
}

/**
 * A till-style slip that feeds out of a printer. The top is the receipt for this entry; the
 * bottom is the tree's QR tag, which tears off to be printed or downloaded and fixed to the tree.
 */
export function TreeReceipt({
  tree,
  scanId,
  loggedBy,
  onClose,
  primary,
  secondary,
}: TreeReceiptProps) {
  const [printed, setPrinted] = useState(false);
  const qrRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const timer = setTimeout(() => setPrinted(true), still ? 0 : PRINT_MS);
    return () => clearTimeout(timer);
  }, []);

  const found = tree.scans.findIndex((s) => s.id === scanId);
  const index = found >= 0 ? found : tree.scans.length - 1;
  const scan = tree.scans[index];
  if (!scan) return null;

  const species = speciesInfo(tree.species);
  const co2 = estimateCarbon(scan.girthCm, scan.heightM, species.woodDensity).co2Kg;
  const when = new Date(scan.date);
  const facts: [string, string][] = [
    ["CO₂ stored", `${Math.round(co2)} kg`],
    ["Girth / height", `${scan.girthCm} cm / ${scan.heightM} m`],
    ["Health", scan.category],
  ];

  async function handleDownload() {
    try {
      if (!qrRef.current) throw new Error("QR code not ready");
      await downloadCanvas(drawTag(tree, species, facts, qrRef.current), `${tree.id}-tag.png`);
    } catch {
      toast.error("Couldn't create the tag image. Try Print tag instead.");
    }
  }

  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="modal-veil fixed inset-0 z-50" />
        <Dialog.Content
          data-lenis-prevent
          aria-describedby={undefined}
          className="fixed inset-0 z-50 overflow-y-auto px-4 py-6 outline-none"
        >
          <div className="mx-auto w-full max-w-88">
            <Dialog.Title className="sr-only">Receipt for tree {tree.id}</Dialog.Title>

            <div className="relative z-10 rounded-md bg-ink px-5 pb-3 pt-4 text-ink-foreground shadow-2xl">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-2 font-semibold" role="status">
                  <span
                    className={`size-2 rounded-full bg-lime ${printed ? "" : "animate-pulse"}`}
                  />
                  {printed ? `${tree.id} is on the campus map` : "Printing your tree number…"}
                </span>
                <Dialog.Close aria-label="Close receipt" className="press rounded-full p-1">
                  <X className="size-4" />
                </Dialog.Close>
              </div>
              <div className="mt-3 h-2 rounded-full bg-black/60 shadow-inner" />
            </div>

            {/* The slip starts hidden above this edge, behind the printer. */}
            <div className="-mt-4 overflow-hidden px-3 pb-6">
              <div className="receipt-feed font-mono text-[0.75rem]">
                <article className="receipt-paper">
                  <header className="text-center">
                    <p className="text-base font-bold tracking-widest">LEAFORA</p>
                    <p>BMSIT&amp;M campus tree registry</p>
                    <p>
                      {when.toLocaleDateString()} {when.toLocaleTimeString()}
                    </p>
                  </header>

                  <hr />
                  <div className="text-center">
                    <p>TREE NUMBER</p>
                    <p data-testid="receipt-tree-id" className="text-4xl font-bold">
                      {tree.id}
                    </p>
                    <p>
                      Scan {index + 1} of {tree.scans.length}
                    </p>
                  </div>

                  <hr />
                  <dl className="space-y-1">
                    <Row label="Species" value={tree.species} />
                    <Row label="Zone" value={tree.zone} />
                    <Row
                      label="Position"
                      value={`${tree.lat.toFixed(5)}, ${tree.lng.toFixed(5)}`}
                    />
                    <Row label="Girth" value={`${scan.girthCm} cm`} />
                    <Row label="Height" value={`${scan.heightM} m`} />
                    {loggedBy && <Row label="Logged by" value={loggedBy} />}
                  </dl>

                  <hr />
                  <div className="flex items-baseline justify-between text-base font-bold">
                    <span>HEALTH</span>
                    <span>
                      {scan.score}/100 {scan.category}
                    </span>
                  </div>
                </article>

                <section
                  data-printable
                  data-torn={printed}
                  aria-label={`QR tag for ${tree.id}`}
                  className="receipt-tag text-center"
                >
                  <p className="font-bold">LEAFORA · BMSIT&amp;M</p>
                  <p className="text-2xl font-bold">{tree.id}</p>
                  <QRCodeSVG
                    value={treeUrl(tree.id)}
                    size={148}
                    level="H"
                    className="mx-auto my-2"
                  />
                  <p className="font-sans text-lg font-bold leading-tight">{tree.species}</p>
                  <p className="font-sans">
                    {species.kannadaName && <>{species.kannadaName} · </>}
                    <i>{species.scientific}</i>
                  </p>
                  <p className="font-sans">{tree.zone}</p>
                  <dl className="mt-3 grid grid-cols-3 gap-2 border-t border-dashed border-current pt-2 font-sans text-[0.6875rem]">
                    {facts.map(([label, value]) => (
                      <div key={label}>
                        <dt>{label}</dt>
                        <dd className="font-bold">{value}</dd>
                      </div>
                    ))}
                  </dl>
                  <p className="mt-2 font-sans text-[0.6875rem]">
                    Scan to see this tree's health, log care or adopt it
                  </p>
                </section>
              </div>
              <QRCodeCanvas
                ref={qrRef}
                value={treeUrl(tree.id)}
                size={640}
                level="H"
                className="hidden"
              />
            </div>

            <div
              className={`sticky bottom-0 z-10 flex flex-col gap-2 rounded-md bg-ink p-3 shadow-2xl transition-opacity duration-300 ${
                printed ? "" : "pointer-events-none opacity-0"
              }`}
              inert={!printed}
            >
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="press flex flex-1 items-center justify-center gap-2 rounded-full bg-white px-4 py-3 text-sm font-semibold text-ink"
                >
                  <Printer className="size-4" /> Print tag
                </button>
                <button
                  type="button"
                  onClick={() => void handleDownload()}
                  className="press flex flex-1 items-center justify-center gap-2 rounded-full bg-white px-4 py-3 text-sm font-semibold text-ink"
                >
                  <Download className="size-4" /> Download
                </button>
              </div>
              <div className="flex gap-2">
                {[primary, ...(secondary ? [secondary] : [])].map((action) => (
                  <button
                    key={action.label}
                    type="button"
                    onClick={action.onClick}
                    className="press glass flex-1 rounded-full px-4 py-2.5 text-sm font-semibold text-white"
                  >
                    {action.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
