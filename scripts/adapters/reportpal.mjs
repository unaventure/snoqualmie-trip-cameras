// Boyne "ReportPal" JSON (The Summit at Snoqualmie).
import { fetchJson, stripHtml, paragraphs, report } from "../lib.mjs";

export function parse(data, cfg) {
  const rw = data.currentConditions?.resortwide || {};
  const areas = (data.facilities?.areas?.area || [])
    .filter((a) => a.lifts?.lift?.length)
    .map((a) => ({
      id: cfg.areaIds?.[a.name] || a.name.toLowerCase().replace(/\s+/g, "-"),
      name: a.name,
      lifts: a.lifts.lift.map((l) => ({
        name: l.name || "Lift", status: l.status || "Closed",
        hours: l.openTime && l.closeTime ? `${l.openTime}–${l.closeTime}` : null,
        note: l.comment ? stripHtml(l.comment) : null,
      })),
    }));
  return report({
    updatedAt: data.liftsUpdated || data.updated || null,
    areas,
    liftsOpen: rw.numLiftsOpen ?? null, liftsOnHold: rw.numLiftsOnHold ?? 0, liftsTotal: rw.numLiftsTotal ?? null,
    trailsOpen: rw.numTrailsOpen ?? null, trailsTotal: rw.numTrailsTotal ?? null,
    snow: (data.currentConditions?.resortLocations?.location || []).map((l) => ({
      name: l.name, h24: l.snow24Hours?.inches ?? null, h48: l.snow48Hours?.inches ?? null,
      base: l.base?.inches ?? null, season: l.snowSeasonTotal?.inches ?? null,
    })),
    note: paragraphs(data.comments?.comment?.[0]?.text),
  });
}
export const run = async (cfg) => parse(await fetchJson(cfg.url), cfg);
