/** Address encoded in a tree's QR code. Uses the site's own origin so any phone can open it. */
export function treeUrl(treeId: string): string {
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  return `${origin}/trees/${encodeURIComponent(treeId)}`;
}

/** Tree number from a scanned QR payload or typed text, or null if there isn't one. */
export function parseTreeId(raw: string): string | null {
  const match = /\bLF-(\d{1,8})\b/i.exec(raw);
  return match ? `LF-${match[1]!.padStart(4, "0")}` : null;
}
