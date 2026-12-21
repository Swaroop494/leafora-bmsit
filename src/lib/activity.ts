import { apiFetch } from "./auth";

export interface MyActivity {
  usn: {
    college: string;
    batchYear: number;
    branchCode: string;
    branchName: string;
    roll: number;
  } | null;
  treesLogged: string[];
  treesAdopted: string[];
  treesScanned: string[];
  scanCount: number;
  careCount: number;
  recent: { kind: "scan" | "care"; treeId: string; date: string; detail: string }[];
}

export async function fetchMyActivity(): Promise<MyActivity> {
  const res = await apiFetch("/me/activity");
  if (!res.ok) throw new Error(`Couldn't load your activity (${res.status})`);
  return (await res.json()) as MyActivity;
}

/** Days after which a tree's last scan counts as stale and worth a revisit. */
export const RESCAN_AFTER_DAYS = 30;

export function daysSince(iso: string, now = Date.now()): number {
  return Math.floor((now - new Date(iso).getTime()) / 86_400_000);
}
