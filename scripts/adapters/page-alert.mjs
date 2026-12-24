// For resorts that publish no open lift feed: show their operations alert, and take lift status from Liftie when it covers them.
//   liftie: the resort's id on liftie.info. Liftie asks for the credit that this returns.
import { fetchText, fetchJson, stripHtml, report } from "../lib.mjs";
const STATUS = { open: "Open", hold: "On hold", scheduled: "Scheduled", closed: "Closed" };

export function lifts(data, now = Date.now()) {
  const at = data?.timestamp?.lifts, list = Object.entries(data?.lifts?.status || {});
  if (!list.length || !at || now - at > 3 * 3600e3) return null; // old status is worse than none
  return { at: new Date(at).toISOString(), list: list.map(([name, s]) => ({ name, status: STATUS[s] || "Closed", hours: null, note: null })) };
}
export function parse(html, cfg, live = null) {
  const re = new RegExp(`class="[^"]*\\b${cfg.selector}\\b[^"]*"[^>]*>([\\s\\S]*?)</h\\d>`);
  const text = stripHtml(re.exec(html)?.[1] || "").replace(/\s*See the .{0,60}for more info\.?$/i, "");
  return report({ mode: "alert", alert: text || null, ...(live && { updatedAt: live.at, areas: [{ id: "all", name: "All lifts", lifts: live.list }], credit: { text: "Lift status provided by Liftie", url: "https://liftie.info/" } }) });
}
export const run = async (cfg) => {
  const [html, live] = await Promise.all([fetchText(cfg.url), cfg.liftie ? fetchJson(`https://liftie.info/api/resort/${cfg.liftie}`).then(lifts).catch(() => null) : null]);
  return parse(html, cfg, live);
};
