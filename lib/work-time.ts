/**
 * Rythme d'une offre, lu dans son texte : temps partiel et travail le week-end.
 * Ce n'est qu'un repérage de mots : une annonce qui n'en parle pas n'est pas signalée.
 */

function strip(s: string | null | undefined): string {
  return (s ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[\u2010-\u2015]/g, "-");
}

/** Le temps de travail annoncé par la source l'emporte ; sinon, le titre et la description. */
export function isPartTime(o: { contract_type: string | null; title: string; description_text: string }): boolean {
  const contract = strip(o.contract_type);
  if (/temps partiel|part[_\s-]?time/.test(contract)) return true;
  if (/temps plein|full[_\s-]?time/.test(contract)) return false;
  const text = `${strip(o.title)}\n${strip(o.description_text)}`;
  // « 24h/semaine », « 15 heures par semaine » : moins de 35 h.
  return /\btemps partiel\b|\bmi-temps\b|\bpart-time\b/.test(text)
    || /(?<![\d,.])(?:[4-9]|[12]\d|3[0-4])\s?h(?:eures?)?\s?(?:\/\s?|par\s)(?:semaine|sem\b|hebdo)/.test(text);
}

const WEEKEND = "(?:week-? ?ends?|samedis?|dimanches?)";
const NOT_WORKED = [
  new RegExp(`\\b(?:pas|sans|aucun|hors|repos|ferme[es]*)\\b[^.\\n]{0,30}\\b${WEEKEND}(?:\\s(?:et|ou)\\s${WEEKEND})?`, "g"),
  new RegExp(`\\b${WEEKEND}(?:\\s(?:et|ou)\\s(?:le\\s)?${WEEKEND})?\\s(?:libres?|off|chomes?|non travailles?|de repos|en repos|ferme[es]*)\\b`, "g"),
];

/** L'annonce parle d'un travail le week-end (« week-ends libres » ou « repos le dimanche » ne comptent pas). */
export function mentionsWeekend(o: { title: string; description_text: string }): boolean {
  let text = `${strip(o.title)}\n${strip(o.description_text)}`;
  for (const re of NOT_WORKED) text = text.replace(re, " ");
  return new RegExp(`\\b${WEEKEND}\\b`).test(text);
}
