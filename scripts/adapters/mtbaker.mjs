// Mt. Baker Ski Area's snow report page. Lifts are the day's plan, not live status.
import { fetchText, stripHtml, paragraphs, num, report } from "../lib.mjs";

const cell = (html, cls) => {
  const m = new RegExp(`class="[^"]*\\b${cls}\\b[^"]*"[^>]*>([\\s\\S]*?)</(?:span|p|div)>`).exec(html);
  return m ? stripHtml(m[1]) : null;
};
export function parse(html) {
  const lifts = [];
  for (const [row] of html.matchAll(/<tr>[\s\S]*?<\/tr>/g)) {
    const st = /status-icon status-(\w+)/.exec(row)?.[1];
    if (!st || !/lift-status/.test(row)) continue;
    const id = stripHtml(/class="(?:chair|tow)-num"[^>]*>([\s\S]*?)<\/span>/.exec(row)?.[1] || "");
    if (!id) continue; // the Feature Zone row is not a lift
    const hours = stripHtml(/class="lifts-lifts_\w+_hours"[^>]*>([\s\S]*?)<\/span>/.exec(row)?.[1] || "");
    const tow = /tow-num/.test(row);
    lifts.push({
      name: tow ? `${id === "HM" ? "Heather Meadows" : id === "WS" ? "White Salmon" : id} handle tow` : `Chair ${id}`,
      status: st === "open" ? "Scheduled" : st === "hold" ? "On hold" : "Closed",
      hours: /\d/.test(hours) ? hours.replace(/\s*-\s*/, "–").replace(/ ?am/gi, " AM").replace(/ ?pm/gi, " PM") : null,
      note: null,
    });
  }
  if (!lifts.length) throw new Error("No lift rows found on the snow report page");
  const h24 = num(cell(html, "conditions-stat_snow_24"));
  const h48 = num(cell(html, "conditions-stat_snow_48"));
  const date = cell(html, "conditions-reportdate") || cell(html, "conditions-update_ops_show_date");
  const time = /last updated[\s\S]{0,200}?(\d{1,2}:\d{2}\s*[ap]m)/i.exec(stripHtml(html))?.[1]?.toUpperCase();
  const sum = html.indexOf("conditions-conditions_summary");
  const body = sum > 0 ? html.slice(html.indexOf(">", sum) + 1, html.indexOf("Anticipated Operations", sum)) : "";
  return report({
    mode: "plan",
    planDate: date, asOf: date,
    updatedText: date ? `Snow report ${date}${time ? ", " + time : ""}` : null,
    conditions: [cell(html, "conditions-conditions_weather"), cell(html, "conditions-conditions_slopes")].filter(Boolean).join(" · ") || null,
    areas: [{ id: "all", name: "All lifts", lifts }],
    snow: [
      { name: "Heather Meadows", h24, h48, base: num(cell(html, "conditions-stat_base_hm")) },
      { name: "Pan Dome", h24, h48, base: num(cell(html, "conditions-stat_base_pan")) },
    ],
    note: paragraphs(body).slice(0, 8),
  });
}
export const run = async (cfg) => parse(await fetchText(cfg.url));
