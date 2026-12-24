#!/usr/bin/env node
/** Sends a phone alert, through ntfy, when something changes at a mountain: road, power, lifts or 6"+ of new snow.
 *  data/alerts.json remembers what was last announced, so each change is sent once. No accounts or keys. */
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { changes, pacific, STALE_MIN } from "../logic.js";

const at = (p) => new URL(`../${p}`, import.meta.url);
const json = async (p, or) => { try { return JSON.parse(await readFile(at(p), "utf8")); } catch (e) { if (or !== undefined) return or; throw e; } };
const GAP = 30 * 60e3; // never two messages about one mountain inside half an hour

/** What to send now. Nights (10 PM to 5 AM) are quiet: a change waits for the morning, and goes out then if it still holds. */
export function plan({ mountains, live, state, now = new Date(), cfg }) {
  const next = { ...state }, send = [], { hh } = pacific(now), quiet = hh < 5 || hh >= 22;
  if (now - Date.parse(live?.generatedAt) > STALE_MIN * 60e3) return { next, send };
  for (const m of mountains) {
    const was = state[m.id], { now: is, events } = changes(m, was, live, now);
    if (!was) { next[m.id] = { ...is, sentAt: null }; continue; } // first look: learn, don't announce
    if (!events.length) { next[m.id] = { ...is, sentAt: was.sentAt }; continue; }
    if (quiet || (was.sentAt && now - Date.parse(was.sentAt) < GAP)) continue; // stays unannounced, so it goes out later if it still holds
    send.push({ id: m.id, is, body: { topic: `${cfg.prefix}-${m.id}`, title: m.resort, message: events.map((e) => e.text).join("\n"), tags: [events[0].tag], priority: events.some((e) => e.urgent) ? 4 : 3, click: `${cfg.site}?m=${m.id}` } });
  }
  return { next, send };
}
async function main() {
  const index = await json("mountains/index.json"), cfg = index.alerts;
  if (!cfg || process.env.GITHUB_REPOSITORY !== cfg.sender) return console.log("Alerts are sent only from the main repo.");
  const live = await json("data/live.json"), state = await json("data/alerts.json", {});
  const mountains = await Promise.all(index.order.map((id) => json(`mountains/${id}.json`)));
  const { next, send } = plan({ mountains, live, state, cfg });
  for (const { id, is, body } of send) {
    const r = await fetch(cfg.server, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(15000) }).catch((e) => ({ ok: false, status: e.message }));
    if (r.ok) next[id] = { ...is, sentAt: new Date().toISOString() }; // on failure the old state stays, so the next run tries again
    console.log(`${id}: ${r.ok ? "sent" : `not sent (${r.status})`}`);
  }
  await writeFile(at("data/alerts.json"), JSON.stringify(next, null, 1) + "\n");
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
