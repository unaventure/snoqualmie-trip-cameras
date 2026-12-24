// Avalanche Canada's public forecast for one point, in the same shape as the NWAC zones.
import { fetchJson } from "../lib.mjs";
const COLOR = { 1: "#52ba4a", 2: "#fff300", 3: "#f7941e", 4: "#e32321", 5: "#231f20" };
const ADVICE = { 1: "Generally safe avalanche conditions.", 2: "Heightened avalanche conditions on specific terrain.", 3: "Dangerous avalanche conditions.", 4: "Very dangerous avalanche conditions. Travel in avalanche terrain not recommended.", 5: "Avoid all avalanche terrain." };
export function parse(j, zone, now = new Date()) {
  const r = j?.report, over = r?.validUntil && new Date(r.validUntil) < now;
  const levels = Object.values(r?.dangerRatings?.[0]?.ratings || {}).map((x) => /^([1-5])\s*-\s*(.+)/.exec(x?.rating?.display || "")).filter(Boolean).sort((a, b) => b[1] - a[1]);
  if (!r) throw new Error("No Avalanche Canada forecast here");
  if (over || !levels.length) return { zone, danger: null, level: null, color: "#94a3b8", advice: null, link: j.url || null, endDate: r.validUntil || null };
  const n = +levels[0][1];
  return { zone, danger: levels[0][2].toLowerCase(), level: n, color: COLOR[n], advice: ADVICE[n], link: j.url || null, endDate: r.validUntil || null };
}
export const run = async ({ zone, point: [lat, lon] }) => parse(await fetchJson(`https://api.avalanche.ca/forecasts/en/products/point?lat=${lat}&long=${lon}`), zone);
