import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/scrapers/dom", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/scrapers/dom")>()),
  sleep: () => Promise.resolve(),
}));

import { francetravailScraper, parseHtmlSearch } from "@/lib/scrapers/francetravail";
import type { ScrapeCriteria } from "@/lib/scrapers/base";
import { getDb } from "@/lib/db";
import { searchOffres, upsertOffreFromSource } from "@/lib/db/offres";
import { setDistanceHome } from "@/lib/distance/home";
import { getLocalSearch, localCriteria, setLocalSearch } from "@/lib/scan/local-search";
import { isPartTime, mentionsWeekend } from "@/lib/work-time";
import { ftDetailPageHtml, ftSearchPageForUrl } from "./fixtures-francetravail";

/** Recherche autour d'une ville, temps partiel et week-end. `fetch` est simulé. */

const card = (subtext: string, contrat: string) => `<ul><li data-id-offre="1"><h2>Serveur (H/F)</h2>
  <p class="subtext">${subtext}</p><p class="description">Service en salle.</p><p class="contrat visible-xs">${contrat}</p></li></ul>`;

afterEach(() => vi.unstubAllGlobals());

async function scan(criteria: Partial<ScrapeCriteria>, total = 60) {
  const urls: URL[] = [];
  vi.stubGlobal("fetch", vi.fn(async (input: string | URL) => {
    const url = new URL(String(input));
    urls.push(url);
    return new Response(url.pathname.endsWith("/recherche") ? ftSearchPageForUrl(String(url), total) : ftDetailPageHtml("x"));
  }));
  const offres = [];
  for await (const o of francetravailScraper.scrape({ sectors: ["bar"], countries: ["France"], ...criteria }, () => undefined)) offres.push(o);
  return { offres, search: urls.filter((u) => u.pathname.endsWith("/recherche")), details: urls.filter((u) => u.pathname.includes("/detail/")) };
}

describe("cartes France Travail", () => {
  it("entreprise absente : le département n'est pas pris pour l'entreprise", () => {
    expect(parseHtmlSearch(card("<span>34 - PEROLS</span>", "CDD &nbsp;-&nbsp;Temps plein"))[0])
      .toMatchObject({ company: "", city: "PEROLS", dep: "34", contract: "CDD - Temps plein" });
  });
  it("entreprise contenant un tiret", () => {
    expect(parseHtmlSearch(card("BAR - TABAC &nbsp;-&nbsp;<span>34 - SETE</span>", "CDI - Temps partiel"))[0])
      .toMatchObject({ company: "BAR - TABAC", city: "SETE", contract: "CDI - Temps partiel" });
  });
});

describe("scan autour d'une ville", () => {
  it("transmet commune, rayon et temps partiel", async () => {
    const { search } = await scan({ near: { commune: "34172", radiusKm: 30 }, partTime: true }, 5);
    expect(Object.fromEntries(search[0].searchParams)).toMatchObject({ lieux: "34172", rayon: "30", dureeHebdo: "2" });
  });
  it("sans réglage : requête d'origine", async () => {
    const { search } = await scan({}, 5);
    for (const key of ["lieux", "rayon", "dureeHebdo"]) expect(search[0].searchParams.has(key)).toBe(false);
  });
  it("lit la première page de chaque mot-clé avant les suivantes", async () => {
    const { search } = await scan({ sectors: ["bar", "vente"], maxOffres: 60 });
    expect(search.slice(0, 2).map((u) => u.searchParams.get("motsCles"))).toEqual(["bar", "vente"]);
  });
  it("cesse de lire les pages de détail quand trois de suite n'ont pas de description", async () => {
    const { offres, details } = await scan({}, 12);
    expect(offres).toHaveLength(12);
    expect(details).toHaveLength(3);
  });
});

describe("réglage de la recherche locale", () => {
  beforeEach(() => { setLocalSearch({}); setDistanceHome(null); });
  it("n'agit sur la zone qu'avec une ville choisie", () => {
    expect(localCriteria()).toEqual({});
    setLocalSearch({ radiusKm: 30, partTime: true });
    expect(localCriteria()).toEqual({ partTime: true });
    setDistanceHome("34172");
    expect(localCriteria()).toEqual({ near: { commune: "34172", radiusKm: 30 }, partTime: true });
  });
  it("ignore un rayon inconnu", () => {
    setLocalSearch({ radiusKm: 7, partTime: "oui" });
    expect(getLocalSearch()).toEqual({ radiusKm: null, partTime: false });
  });
});

describe("rythme de l'offre", () => {
  const offer = (description_text: string, contract_type: string | null = null) => ({ title: "Serveur", description_text, contract_type });
  it.each([
    ["Contrat de 24h/semaine", null, true], ["15 heures par semaine", null, true], ["Poste à mi-temps", null, true],
    ["35h/semaine", null, false], ["39 h par semaine", null, false], ["", "CDI - Temps partiel", true],
    ["Temps partiel possible", "CDI - Temps plein", false], ["Poste polyvalent", null, false],
  ])("temps partiel : « %s » (%s) → %s", (text, contract, expected) => expect(isPartTime(offer(text, contract))).toBe(expected));
  it.each([
    ["Travail le samedi et le dimanche", true], ["Poste week-end", true], ["Disponible les weekends", true],
    ["Week-ends libres", false], ["Pas de travail le week-end", false], ["Repos le dimanche", false],
    ["Fermé samedi et dimanche", false], ["Du lundi au vendredi", false], ["Repos le lundi. Service le samedi.", true],
  ])("week-end : « %s » → %s", (text, expected) => expect(mentionsWeekend(offer(text))).toBe(expected));

  it("filtres et comptes de la page Offres, lieu placé grâce au département", () => {
    getDb().exec("DELETE FROM offres");
    const base = { url: "https://example.org", company: "", country: "France", location: "PEROLS", salary: null, description_html: "", description_status: "ok" as const, posted_at: null, is_vie: false, raw_payload: { dep: "34" } };
    const a = upsertOffreFromSource("francetravail", { ...base, source_id: "a", title: "Serveur", contract_type: "CDI - Temps partiel", description_text: "Service le samedi." });
    upsertOffreFromSource("francetravail", { ...base, source_id: "b", title: "Serveur", contract_type: "CDI - Temps plein", description_text: "Service en semaine." });
    const r = searchOffres({ partTime: true, weekend: true });
    expect(r.offers.map((o) => o.id)).toEqual([a]);
    expect(r.offers[0]).toMatchObject({ part_time: true, weekend: true });
    expect(r.offers[0].geo_label).toContain("34");
    expect(r.facets).toMatchObject({ partTime: 1, weekend: 1, total: 2 });
  });
});
