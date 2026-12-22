import { useState } from "react";

interface LeafHeatmapProps {
  imageSrc?: string | undefined;
  /** Rows of 0–1 values covering the centre square of the photo. */
  heat: number[][];
  caption: string;
}

/** Where the model looked: how much its verdict weakened when each part of the photo was hidden. */
export function LeafHeatmap({ imageSrc, heat, caption }: LeafHeatmapProps) {
  const [visible, setVisible] = useState(true);
  const cells = heat.flat();
  const columns = heat[0]?.length ?? 1;

  return (
    <figure className="overflow-hidden rounded-md border bg-card">
      <div className="relative aspect-square w-full overflow-hidden bg-muted">
        {imageSrc ? (
          <img src={imageSrc} alt="Analysed leaf" className="h-full w-full object-cover" />
        ) : (
          <p className="grid h-full place-items-center p-6 text-center text-xs text-muted-foreground">
            The leaf photo for this scan wasn't uploaded.
          </p>
        )}
        {visible && (
          <div
            data-testid="leaf-heat"
            aria-hidden
            className="pointer-events-none absolute inset-0 grid blur-lg"
            style={{ gridTemplateColumns: `repeat(${columns}, 1fr)` }}
          >
            {cells.map((v, i) => (
              <span
                key={i}
                style={{
                  backgroundColor: `hsl(${Math.round(55 - v * 50)} 95% 52%)`,
                  opacity: v < 0.12 ? 0 : v * 0.62,
                }}
              />
            ))}
          </div>
        )}
      </div>
      <figcaption className="flex items-center justify-between gap-3 border-t px-3 py-2 text-xs">
        <span className="text-muted-foreground">{caption}</span>
        <button
          type="button"
          aria-pressed={visible}
          onClick={() => setVisible(!visible)}
          className="shrink-0 rounded-xs border px-2 py-1 font-medium hover:bg-muted"
        >
          {visible ? "Hide heatmap" : "Show heatmap"}
        </button>
      </figcaption>
    </figure>
  );
}
