// Vail Resorts pages embed lift, trail and snow data as JSON in the page source.
import { fetchText, assignedJson, num, report } from "../lib.mjs";

// Order comes from the status legend in the page itself.
const STATUS = ["Closed", "Open", "On hold", "Scheduled"];
const clock = (t) => {
  const m = /^(\d{1,2}):(\d{2})/.exec(t || "");
  return m ? `${((+m[1] + 11) % 12) + 1}:${m[2]} ${+m[1] >= 12 ? "PM" : "AM"}` : null;
};

export function parse(terrainHtml, snowHtml) {
  const t = assignedJson(terrainHtml, "FR.TerrainStatusFeed");
  const seen = new Set();
  const lifts = [...(t.Lifts || []), ...(t.GroomingAreas || []).flatMap((a) => a.Lifts || [])]
    .filter((l) => !seen.has(l.Id) && seen.add(l.Id))
    .map((l) => ({
      name: l.Name.trim(),
      status: typeof l.Status === "number" ? STATUS[l.Status] || "Unknown" : l.Status,
      hours: clock(l.OpenTime) && clock(l.CloseTime) ? `${clock(l.OpenTime)}–${clock(l.CloseTime)}` : null,
      note: l.WaitTimeInMinutes ? `${l.WaitTimeInMinutes} min wait` : null,
    }));
  const small = (l) => /carpet|tow/i.test(l.name);
  const areas = [
    { id: "chairs", name: "Chairlifts", lifts: lifts.filter((l) => !small(l)) },
    { id: "surface", name: "Carpets & tows", lifts: lifts.filter(small) },
  ].filter((a) => a.lifts.length);
  const trails = (t.GroomingAreas || []).flatMap((a) => a.Trails || []);
  let s = null;
  try { s = snowHtml && assignedJson(snowHtml, "FR.snowReportData"); } catch { /* snow is optional */ }
  const inches = (o) => num(o?.Inches);
  const feedMs = /Date\((\d+)\)/.exec(t.Date || "");
  return report({
    updatedAt: feedMs ? new Date(+feedMs[1]).toISOString() : null,
    updatedText: s?.LastUpdatedText ? s.LastUpdatedText.replace(/^Updated /, "Snow report ") : null,
    snowAsOf: s?.LastUpdatedText || null,
    conditions: s?.OverallSnowConditions || null,
    areas,
    trailsOpen: trails.length ? trails.filter((x) => x.IsOpen).length : null,
    trailsTotal: trails.length || null,
    snow: s ? [{ name: "Resort", h24: inches(s.TwentyFourHourSnowfall), h48: inches(s.FortyEightHourSnowfall), d7: inches(s.SevenDaySnowfall), base: inches(s.BaseDepth), season: inches(s.CurrentSeason) }] : [],
  });
}
export async function run(cfg) {
  const [a, b] = await Promise.all([fetchText(cfg.terrainUrl), fetchText(cfg.snowUrl).catch(() => null)]);
  const r = parse(a, b);
  if (cfg.snowName && r.snow[0]) r.snow[0].name = cfg.snowName;
  return r;
}
