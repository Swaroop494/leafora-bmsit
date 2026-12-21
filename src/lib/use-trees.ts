import { useCallback, useEffect, useState } from "react";
import { fetchTreesFromApi, loadTrees, saveTrees, type Tree } from "./trees";

export function useTrees() {
  const [trees, setTrees] = useState<Tree[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      const fresh = await fetchTreesFromApi();
      setTrees(fresh);
      setError(null);
    } catch {
      const cached = loadTrees();
      setTrees(cached);
      setError(cached.length === 0 ? "Could not load campus trees. Please try again." : null);
    }
  }, []);

  useEffect(() => {
    const cached = loadTrees();
    if (cached.length > 0) setTrees(cached);
    void reload();

    const sync = () => setTrees(loadTrees());
    window.addEventListener("leafora:update", sync);
    return () => window.removeEventListener("leafora:update", sync);
  }, [reload]);

  const update = useCallback((fn: (t: Tree[]) => Tree[]) => saveTrees(fn(loadTrees())), []);
  return { trees, error, update, reload };
}
