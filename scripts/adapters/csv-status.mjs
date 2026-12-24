// For small hills whose public page loads its status from plain lists: one status per lift, in a fixed order.
//   lifts: { url, names: [...] }     runs: { url, every: 2 }  (status, grooming, status, grooming)     notice: url of a one-line message
import { report, UA } from "../lib.mjs";
const STATUS = (s) => (/hold|delay/i.test(s) ? "On hold" : /^open/i.test(s) ? "Open" : "Closed");
const split = (t) => String(t ?? "").trim().split(/[,\r\n]+/).map((s) => s.replace(/^"|"$/g, "").trim());
export function parse({ lifts, runs, notice, changed }, cfg) {
  const s = split(lifts), every = cfg.runs?.every || 1, r = runs == null ? null : split(runs).filter((_, i) => i % every === 0);
  if (s.length !== cfg.lifts.names.length || s.some((x) => !/^(open|closed|(on )?hold|delayed)/i.test(x))) throw new Error("The lift list changed shape");
  const text = String(notice ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  return report({
    updatedText: changed ? `Status last changed ${changed}` : null, alert: text && text.length < 400 ? text : null,
    areas: [{ id: "all", name: "All lifts", lifts: cfg.lifts.names.map((name, i) => ({ name, status: STATUS(s[i]), hours: null, note: null })) }],
    trailsOpen: r && r.filter((x) => /^open/i.test(x)).length, trailsTotal: r && r.length,
  });
}
async function text(url) {
  const r = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return { body: await r.text(), at: r.headers.get("last-modified") };
}
export async function run(cfg) {
  const [a, b, c] = await Promise.all([text(cfg.lifts.url), cfg.runs ? text(cfg.runs.url).catch(() => null) : null, cfg.notice ? text(cfg.notice).catch(() => null) : null]);
  const when = a.at && !Number.isNaN(Date.parse(a.at)) ? new Date(a.at).toLocaleString("en-US", { timeZone: "America/Los_Angeles", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : null;
  return parse({ lifts: a.body, runs: b?.body, notice: c?.body, changed: when }, cfg);
}
