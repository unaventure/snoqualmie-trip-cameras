// For resorts that publish no open lift feed: show their operations alert, link out for the rest.
import { fetchText, stripHtml, report } from "../lib.mjs";

export function parse(html, cfg) {
  const re = new RegExp(`class="[^"]*\\b${cfg.selector}\\b[^"]*"[^>]*>([\\s\\S]*?)</h\\d>`);
  const text = stripHtml(re.exec(html)?.[1] || "").replace(/\s*See the .{0,60}for more info\.?$/i, "");
  return report({ mode: "alert", alert: text || null });
}
export const run = async (cfg) => parse(await fetchText(cfg.url), cfg);
