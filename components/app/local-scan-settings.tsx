"use client";

import { useState } from "react";

/** Zone et temps de travail des prochains scans France Travail (lib/scan/local-search.ts). */
export function LocalScanSettings({ initial, radii, homeLabel }: {
  initial: { radiusKm: number | null; partTime: boolean };
  radii: readonly number[];
  /** Ville de référence du filtre par distance ; sans elle, pas de recherche locale. */
  homeLabel: string | null;
}) {
  const [value, setValue] = useState(initial);
  const [error, setError] = useState(false);

  async function save(next: typeof value) {
    const previous = value;
    setValue(next);
    setError(false);
    try {
      const res = await fetch("/api/settings/local-search", {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(next),
      });
      if (!res.ok) throw new Error();
    } catch {
      setValue(previous);
      setError(true);
    }
  }

  return (
    <div role="group" aria-label="Prochains scans France Travail" className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-small text-textSecondary">
      <span className="font-semibold">Prochains scans France Travail</span>
      <select
        value={homeLabel && value.radiusKm !== null ? String(value.radiusKm) : ""}
        disabled={!homeLabel}
        title={homeLabel ? undefined : "Définissez d'abord votre ville"}
        onChange={(e) => save({ ...value, radiusKm: e.target.value ? Number(e.target.value) : null })}
        aria-label="Zone des prochains scans France Travail"
        className="h-9 max-w-full rounded-md border border-border bg-bg px-3 text-small text-text focus:border-accent focus:outline-none disabled:opacity-50"
      >
        <option value="">Toute la France</option>
        {radii.map((r) => <option key={r} value={r}>{r} km autour de {homeLabel ?? "votre ville"}</option>)}
      </select>
      <label className="inline-flex h-9 items-center gap-2">
        <input type="checkbox" checked={value.partTime} onChange={(e) => save({ ...value, partTime: e.target.checked })} className="h-4 w-4 accent-accent" />
        Temps partiel seulement
      </label>
      {error && <span role="alert" className="text-danger">Réglage non enregistré, réessayez.</span>}
    </div>
  );
}
