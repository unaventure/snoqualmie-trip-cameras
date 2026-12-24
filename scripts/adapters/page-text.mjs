// Reads snow, trails and lifts from a resort page's plain text. Everything resort-specific is in the mountain file:
//   pages:  { main: "https://...", snow: { from: "main", link: "regex with one group" } }
//   values: { h24: ["main", "24 Hours \\| (\\d+)"], h48, d7, base, summit, season, trailsOpen, trailsTotal, conditions, asOf }
//           hours + open: for places that post "Open, 9am-4pm" in place of lifts
//   lifts:  { page, after, before, row: "(name) \\| (status)" }   or   { page, list: "Chairs Operating \\| (.*?) \\|" }
//   note:   { page, after, before }
//   unit:   "cm" when the resort reports in centimetres. Shown in inches, with the original beside it.
// A pattern that stops matching gives null, never zero.
import { fetchText, decode, num, report } from "../lib.mjs";

/** Page source to one line of visible text, with " | " wherever a tag was. */
export const flatten = (html) => decode(String(html).replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, " ").replace(/<!--[\s\S]*?-->/g, "").replace(/<[^>]+>/g, "\n"))
  .split("\n").map((s) => s.replace(/\s+/g, " ").trim()).filter(Boolean).join(" | ");

const between = (text, a, b) => {
  const start = a ? new RegExp(a, "i").exec(text) : { index: 0, 0: "" };
  if (!start) return null;
  const rest = text.slice(start.index + start[0].length), end = b && new RegExp(b, "i").exec(rest);
  return b && !end ? null : end ? rest.slice(0, end.index) : rest;
};
/** "10:29:18, 2026-12-24" reads better as "Dec 24, 10:29 AM". Anything else is shown as the resort wrote it. */
const tidy = (t) => { const m = /^(\d{1,2}):(\d{2}):\d{2}, \d{4}-(\d{2})-(\d{2})$/.exec(t || ""); return m ? `${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][m[3] - 1]} ${+m[4]}, ${((+m[1] + 11) % 12) + 1}:${m[2]} ${+m[1] >= 12 ? "PM" : "AM"}` : t; };
const STATUS = (s) => (/hold|delay/i.test(s) ? "On hold" : /^(open|running)/i.test(s) ? "Open" : /sched/i.test(s) ? "Scheduled" : "Closed");

export function parse(html, cfg) {
  const text = Object.fromEntries(Object.entries(html).map(([k, v]) => [k, v == null ? "" : flatten(v)]));
  const get = (k) => { const v = cfg.values?.[k]; return v ? new RegExp(v[1], "i").exec(text[v[0]])?.[1]?.trim() || null : null; };
  const n = (k) => num(get(k));
  const L = cfg.lifts, part = L && between(text[L.page], L.after, L.before);
  let lifts = [], listed = null;
  if (L?.list) {
    listed = new RegExp(L.list, "i").exec(text[L.page])?.[1] ?? null;
    if (listed != null) lifts = listed.split(/\s*,\s*/).filter((s) => s && !/^none$/i.test(s)).map((name) => ({ name, status: "Open", hours: null, note: null }));
  } else if (part) lifts = [...part.matchAll(new RegExp(L.row, "gi"))].map((m) => ({ name: m[1].replace(/[*\s]+$/, "").trim(), status: STATUS(m[2]), hours: null, note: null })).filter((l, i, all) => all.findIndex((x) => x.name === l.name) === i); // some pages list a lift under two areas
  const cm = cfg.unit === "cm", depth = (k) => { const v = n(k); return v == null || !cm ? v : Math.round((v / 2.54) * 10) / 10; };
  const snow = { name: cfg.name || "Resort", h24: depth("h24"), h48: depth("h48"), d7: depth("d7"), base: depth("base"), season: depth("season") }, summit = depth("summit");
  const body = cfg.note && between(text[cfg.note.page], cfg.note.after, cfg.note.before);
  const out = report({
    asOf: get("asOf"), updatedText: get("asOf") && `Resort report ${tidy(get("asOf"))}`, conditions: get("conditions"),
    trailsOpen: n("trailsOpen"), trailsTotal: n("trailsTotal"),
    areas: lifts.length ? [{ id: "all", name: "All lifts", lifts }] : [],
    snow: [snow, ...(summit != null ? [{ name: "Summit", h24: snow.h24, base: summit }] : [])],
    note: body ? body.replace(/ \| /g, "\n").split(/\n(?=[A-Z0-9])/).map((s) => s.replace(/\n/g, " ").trim()).filter((s) => s.length > 2).slice(0, 8) : [],
  });
  if (cm) out.metric = { h24: n("h24"), base: n("base") };
  if (get("open")) out.posted = { status: STATUS(get("open")), hours: get("hours") };
  // A page that only lists what's running can't say how many lifts there are.
  if (L?.list) { out.liftsTotal = null; out.liftsOpen = listed == null ? null : lifts.length; }
  if (out.liftsOpen == null && out.trailsOpen == null && snow.h24 == null && snow.base == null && !out.posted) throw new Error("Nothing readable on the page: its layout may have changed");
  return out;
}
export async function run(cfg) {
  const html = {};
  for (const [k, p] of Object.entries(cfg.pages)) {
    if (typeof p === "string") { html[k] = await fetchText(p); continue; }
    const found = new RegExp(p.link, "i").exec(html[p.from])?.[1], base = cfg.pages[p.from];
    const url = found && new URL(decode(found), base);
    html[k] = url && url.host === new URL(base).host ? await fetchText(url.href) : null; // same site only
  }
  return parse(html, cfg);
}
