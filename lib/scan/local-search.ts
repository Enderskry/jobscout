import "server-only";
import { getSetting, setSetting } from "@/lib/db";
import { getDistanceHome } from "@/lib/distance/home";
import type { ScrapeCriteria } from "@/lib/scrapers/base";

/**
 * Recherche locale : les scans France Travail se limitent aux offres situées autour de
 * la ville de référence (celle du filtre par distance), et au temps partiel si demandé.
 * Sans réglage, les scans restent ceux d'origine (toute la France).
 */
const SETTING = "scan_local";

export const SCAN_RADII = [10, 20, 30, 50, 100] as const;

export type LocalSearch = { radiusKm: number | null; partTime: boolean };

export function parseLocalSearch(raw: unknown): LocalSearch {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const radius = (SCAN_RADII as readonly number[]).find((r) => r === o.radiusKm) ?? null;
  return { radiusKm: radius, partTime: o.partTime === true };
}

export function getLocalSearch(): LocalSearch {
  try {
    return parseLocalSearch(JSON.parse(getSetting(SETTING) ?? "null"));
  } catch {
    return parseLocalSearch(null);
  }
}

export function setLocalSearch(raw: unknown): LocalSearch {
  const value = parseLocalSearch(raw);
  setSetting(SETTING, JSON.stringify(value));
  return value;
}

/** Paris, Lyon et Marseille : France Travail attend le code d'un arrondissement, pas celui de la commune entière. */
const FT_COMMUNE: Record<string, string> = { "75056": "75101", "69123": "69381", "13055": "13201" };

export function localCriteria(): Pick<ScrapeCriteria, "near" | "partTime"> {
  const { radiusKm, partTime } = getLocalSearch();
  const home = radiusKm === null ? null : getDistanceHome();
  return {
    ...(home && radiusKm !== null ? { near: { commune: FT_COMMUNE[home.code] ?? home.code, radiusKm } } : {}),
    ...(partTime ? { partTime } : {}),
  };
}
