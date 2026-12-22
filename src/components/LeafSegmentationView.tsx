import type { LeafAnalysis } from "@/lib/leaf-ai";

const COLOURS = [
  ["green", "Green", "bg-healthy"],
  ["yellow", "Yellow", "bg-watch"],
  ["brown", "Brown", "bg-copper"],
  ["dark", "Dark", "bg-ink"],
  ["pale", "Pale", "bg-muted-foreground/40"],
] as const;

/** Leaf shape and colour, measured from the photo's own pixels. */
export function LeafSegmentationView({ analysis }: { analysis: LeafAnalysis }) {
  const { leafShape: shape, leafColour: colour } = analysis;
  return (
    <div className="space-y-5 rounded-md border bg-card p-5">
      <div>
        <span className="eyebrow text-primary">Measured from your photo</span>
        <h4 className="text-lg font-medium">Leaf shape and colour</h4>
      </div>

      {shape ? (
        <dl className="text-xs">
          {[
            ["Length to width", `${shape.aspectRatio.toFixed(2)} : 1`],
            ["Outline", shape.outline],
            ["Fills its outline", `${Math.round(shape.solidity * 100)}%`],
          ].map(([label, value]) => (
            <div key={label} className="flex items-center justify-between border-b py-1.5">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="font-medium">{value}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="text-xs text-muted-foreground">
          Shape needs one whole leaf on a plain background. Species recognition still works without
          it.
        </p>
      )}

      <div className="space-y-2 text-xs">
        <p className="text-muted-foreground">
          Colour across {shape ? "the leaf" : "the whole photo"}
        </p>
        {COLOURS.map(([key, label, bar]) => (
          <div key={key} className="flex items-center gap-3">
            <span className="w-14">{label}</span>
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
              <div className={`h-full ${bar}`} style={{ width: `${colour[key] * 100}%` }} />
            </div>
            <span className="w-9 text-right font-mono">{Math.round(colour[key] * 100)}%</span>
          </div>
        ))}
      </div>
    </div>
  );
}
