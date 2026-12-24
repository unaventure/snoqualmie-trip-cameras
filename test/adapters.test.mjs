import test from "node:test";
import assert from "node:assert/strict";
import { parse as vail } from "../scripts/adapters/vail.mjs";
import { parse as baker } from "../scripts/adapters/mtbaker.mjs";
import { parse as alert } from "../scripts/adapters/page-alert.mjs";
import { parse as pal } from "../scripts/adapters/reportpal.mjs";
import { classify } from "../scripts/fetch-live-data.mjs";

// Shapes below were copied from the live pages on Dec 24, 2026.
test("vail: numeric status, duplicate lifts, snow", () => {
  const lift = (Id, Name, Status) => ({ Id, Name, Status, OpenTime: "09:00", CloseTime: "16:00" });
  const t = { Date: "/Date(1798140996032)/", GroomingAreas: [{ Name: "Cowboy", Lifts: [lift(3, "Rope Tow 1", 0)], Trails: [{ IsOpen: true, Name: "a; b }" }, { IsOpen: false }] }], Lifts: [lift(1, "Brooks Express", 1), lift(2, "Kehr's", 2), lift(1, "Brooks Express", 1)] };
  const s = { OverallSnowConditions: "Early Season", TwentyFourHourSnowfall: { Inches: "4" }, FortyEightHourSnowfall: { Inches: "4" }, BaseDepth: { Inches: "71" }, LastUpdatedText: "Updated December 24, 2026 at 4:44 AM PST" };
  const r = vail(`<script>\n FR.TerrainStatusFeed = ${JSON.stringify(t)};</script>`, `x FR.snowReportData = ${JSON.stringify(s)};`);
  assert.deepEqual([r.liftsOpen, r.liftsOnHold, r.liftsTotal, r.trailsOpen, r.trailsTotal], [1, 1, 3, 1, 2]);
  assert.equal(r.areas[0].lifts[0].hours, "9:00 AM–4:00 PM");
  assert.deepEqual([r.snow[0].h24, r.snow[0].base], [4, 71]);
  assert.equal(vail(`FR.TerrainStatusFeed = ${JSON.stringify(t)}`, null).snow.length, 0);
});
test("mt baker: plan with hours, tows, feature zone skipped", () => {
  const row = (n, st, key, h, cls = "chair") => `<tr> <th> <span class="${cls}-num">${n}</span> </th> <td class="lift-status status"><span class="status-icon status-${st}"><i class="fas"><span class="sr-only">${st}</span></i></span></td> <td class="hours"><span class="lifts-lifts_${key}_hours">${h}</span></td></tr>`;
  const html = `<p class="conditions-reportdate">December 24, 2026</p><p>LAST UPDATED <span>8:29 am</span></p>
  <span class="conditions-stat_snow_24 unit-i">16<span class="units">″</span></span><span class="conditions-stat_snow_48 unit-i">16</span>
  <span class="conditions-stat_base_hm unit-i">72</span><span class="conditions-stat_base_pan unit-i">99</span>
  <p class="conditions-conditions_weather">Snowing heavily</p><p class="conditions-conditions_slopes">Powder</p>
  <div class="conditions-conditions_summary"><p>Merry Christmas Eve!</p></div><p>Anticipated Operations For</p>
  <table>${row(1, "open", 1, "9:00 am - 2:45 pm")}${row("WS", "closed", "towWS", "-", "tow")}<tr><th>FEATURE ZONE</th><td class="lift-status status"><span class="status-icon status-closed"></span></td></tr></table>`;
  const r = baker(html);
  assert.equal(r.mode, "plan"); assert.equal(r.planDate, "December 24, 2026");
  assert.deepEqual([r.liftsOpen, r.liftsTotal], [1, 2]);
  assert.equal(r.areas[0].lifts[0].hours, "9:00 AM–2:45 PM"); assert.equal(r.areas[0].lifts[1].hours, null);
  assert.deepEqual([r.snow[0].h24, r.snow[0].base, r.snow[1].base], [16, 72, 99]);
  assert.match(r.updatedText, /8:29 AM/); assert.deepEqual(r.note, ["Merry Christmas Eve!"]);
  assert.throws(() => baker("<html>maintenance</html>"));
});
test("page alert: text only, never invents lift counts", () => {
  const r = alert('<h3 class="alert-content"><span>Dec 24 9:30 AM OPS ALERT: Gondola is on wind hold. See the <a href="x">Mountain Report</a> for more info.</span></h3>', { selector: "alert-content" });
  assert.equal(r.alert, "Dec 24 9:30 AM OPS ALERT: Gondola is on wind hold."); assert.equal(r.liftsTotal, null);
  assert.equal(alert("<html></html>", { selector: "alert-content" }).alert, null);
});
test("reportpal", () => {
  const r = pal({ currentConditions: { resortwide: { numLiftsOpen: 1, numLiftsTotal: 2 } }, facilities: { areas: { area: [{ name: "Alpental", lifts: { lift: [{ name: "Armstrong", status: "Open" }, { name: "Edelweiss", status: "Closed" }] } }] } } }, { areaIds: { Alpental: "alpental" } });
  assert.deepEqual([r.areas[0].id, r.areas[0].liftsOpen, r.liftsTotal], ["alpental", 1, 2]);
});
test("alerts: 'pass' or 'service' alone is not a winter restriction", () => {
  assert.equal(classify({ HeadlineMessage: "Bridge office notice: service road work" }).isRestriction, false);
  assert.equal(classify({ HeadlineMessage: "Collision blocking the left lane" }).kind, "crash");
});

// Samples of what these resort pages said on Dec 24, 2026, read with each mountain's real settings.
import { readFile } from "node:fs/promises";
import { parse as page, flatten } from "../scripts/adapters/page-text.mjs";
import { idsFromPage } from "../scripts/fetch-live-data.mjs";
import { isToday, newSnow, liftState } from "../logic.js";
const cells = (s) => s.split(" | ").map((x) => `<td>${x.replace(/&/g, "&amp;").replace(/"/g, "&quot;")}</td>`).join("\n");
const cfg = async (id) => JSON.parse(await readFile(new URL(`../mountains/${id}.json`, import.meta.url), "utf8")).report;
const noon = new Date("2026-12-24T20:00:00Z"), tomorrow = new Date("2026-12-25T20:00:00Z");
const nums = (r) => [r.snow[0].h24, r.snow[0].base, r.snow[1]?.base ?? null, r.liftsOpen, r.liftsTotal, r.trailsOpen];
const SAMPLES = {
  whitepass: [{ snow: 'Mountain Conditions Notes: | Merry Christmas Eve! | It\'s snowing up top. | Snow Report | Updated Thursday 12/24, 9:00 am | by White Pass Ski Area | New Snow 12 Hours | 6″ | New Snow 24 Hours | 6″ | Base Depth | 54-100 | Forecast', lifts: "Lifts | Status | Length | Ride/Time Minutes | Vertical | Great White Express | OPEN | 5,250’ | 5:26 | 1,500’ | Couloir Express | ON HOLD | 4,200’ | 4:26 | 990’ | 4 The Birds (Chair 4)* | ON HOLD | 2,804’ | 6:30 | 720’ | Rope Tow | OPEN | 400' | :45 | 70' | 4 The Birds (Chair 4)* open Friday - Monday & Holidays" }, [6, 54, 100, 2, 4, null]],
  missionridge: [{ main: '24 hr snow | 4" | Trails open | 48 | /55 | Conditions | Overnight Snow | 4" | 3" | 2.5" | 24 hr snow | 4" | 3" | 2.5" | 48 hr snow | 4" | 3" | 2.5" | Base Depth | 35" | 31" | 20" | We are | Lift & Trail Status | Last updated: 10:29:18, 2026-12-24 | Lift | Status | Chair 1 | Open | Chair 2 | Open | 100 LAPS Rope Tow | Closed | Ottoban Carpet | Open | O | = Open | X | = Closed' }, [4, 20, 35, 3, 4, 48]],
  leavenworth: [{ main: 'Snowfall | Overnight | 3.00" | 24 HRS | 3.00" | 7 Day | 16.00" | Base | 6.00" | Reported at: | 6:34AM 12/24/2026 | 3" of fresh snow', home: "What's open Thursday, 12/24 | Alpine skiing & snowboarding | 9am–4pm | Open | Ski Hill Lodge | 9am–4pm | Open" }, [3, 6, null, null, null, null]],
  spokane: [{ main: "Thursday, December 24, 2026. 5am | Christmas is here! | We’re spinning lifts from 9am–4pm. | TODAY’S DETAILS | Conditions | Base Depth | 21\" | Summit Depth | 36\" | New Snow in Last 24 Hours | 1\" | New Snow in Last 48 Hours | 1\" | Surface Conditions | Packed Powder | Secondary Surface Conditions | Powder | Number of Trails Open | 23 | The Mountain" }, [1, 21, 36, null, null, 23]],
  fortynine: [{ main: 'Last updated: 12/24/26 at 10:26am | New Snow | Base | 12 Hours | 5" | 24 Hours | 5" | 48 Hours | 5" | 72 Hours | 5" | Snow Depth | 18" | Summit | 12 Hours | 6" | 24 Hours | 6" | 48 Hours | 6" | 72 Hours | 7" | Snow Depth | 33" | Surface Condition | Powder | Snowfall YTD (summit) | 60 | Chairs Operating | Northern Spirit High Speed Quad, Sunrise Quad, Gold Fever Conveyor | No. Trails Open | 55 | No. Trails Groomed | 19 | Special Notes | It is dumping! | Sign Up For The 49° Snow Report' }, [6, 18, 33, 3, null, 55]],
  bluewood: [{ main: "Base report | Base report | 24-hour snow | 0 in. | 48-hour snow | 2 in. | Snow depth | 32 in. | Summit report | Summit report | 24-hour snow | 0 in. | 48-hour snow | 2 in. | Snow depth | 40 in. | Primary surface | Machine groomed | Last updated | December 24, 2026 (5:13 a.m.) | CONDITION NOTES | + UPDATES. | Winter is treating us well! | GOOD TO KNOW." }, [0, 32, 40, null, null, null]],
};
for (const [id, [pages, want]] of Object.entries(SAMPLES)) test(`page-text: ${id}`, async () => {
  const c = await cfg(id), r = page(Object.fromEntries(Object.entries(pages).map(([k, v]) => [k, cells(v)])), c);
  assert.deepEqual(nums(r), want);
  assert.equal(isToday(r.asOf, noon), true, r.asOf);
  assert.equal(newSnow(r, noon), want[0]);
  assert.equal(newSnow(r, tomorrow), null, "yesterday's snow is not today's");
  assert.equal(liftState(r, tomorrow).kind, "old");
  assert.throws(() => page(Object.fromEntries(Object.keys(pages).map((k) => [k, "<p>Down for maintenance</p>"])), c));
});
test("page-text: lift words", async () => {
  const w = page({ snow: cells(SAMPLES.whitepass[0].snow), lifts: cells(SAMPLES.whitepass[0].lifts) }, await cfg("whitepass"));
  assert.deepEqual(w.areas[0].lifts.map((l) => [l.name, l.status])[2], ["4 The Birds (Chair 4)", "On hold"]);
  assert.equal(w.liftsOnHold, 2);
  const l = page({ main: cells(SAMPLES.leavenworth[0].main), home: cells(SAMPLES.leavenworth[0].home) }, await cfg("leavenworth"));
  assert.equal(liftState(l, noon).text, "Open 9am–4pm");
  assert.equal(flatten("<script>x</script><b>6&Prime;</b><i>a&nbsp;b</i>"), "6″ | a b");
});
test("stream ids are taken only when the count matches", () => {
  const h = '{"youtube_url":"https:\\/\\/www.youtube.com\\/watch?v=AAAAAAAAAAA"} <iframe src="https://www.youtube.com/embed/BBBBBBBBBBB?x=1">';
  assert.deepEqual(idsFromPage(h, [{ id: "a" }, { id: "b" }]), { a: "AAAAAAAAAAA", b: "BBBBBBBBBBB" });
  assert.deepEqual(idsFromPage(h, [{ id: "a" }]), {});
});

import { parse as csv } from "../scripts/adapters/csv-status.mjs";
import * as bc from "../scripts/sources/drivebc.mjs";
import { parse as avcan } from "../scripts/sources/avcan.mjs";
test("page-text: centimetres become inches, repeated lifts count once", async () => {
  const r = page({ main: cells("Safety | Daily Dispatch | Webcams | Readings update every 10-20 minutes. | Daily Dispatch | Roads are slippery, drive with caution. | Parking lots 1-4 are full. | 132 cm | base depth | 9 / 10 | lifts open | 66 / 97 | runs open | Updated December 24, 2026 1:17 pm | Snow Conditions | 132 | Base Depth (cm) | 40 | Overnight (cm) | 56 | 24 Hours (cm) | 59 | 48 Hours (cm) | Lifts & Trails Status | Lifts | Mid Carpet | Open | Upper Carpet | Open | Eagle Quad | Open | Training Carpet | Open | Tube Carpet | Open | Hawk 6 Pack | Open | Boomerang Quad | Closed | Sunrise Quad | Open | Whiskey Jack | Open | Lower Carpet | Open | Boomerang Quad | Closed | Trails | Easy Acres | Easy Street | Open") }, await cfg("mountwashington"));
  assert.deepEqual([r.snow[0].h24, r.snow[0].base, r.metric.h24, r.liftsOpen, r.liftsTotal, r.trailsOpen, r.trailsTotal], [22, 52, 56, 9, 10, 66, 97]);
  assert.equal(isToday(r.asOf, noon), true);
  assert.deepEqual(r.note, ["Roads are slippery, drive with caution.", "Parking lots 1-4 are full."]);
});
test("page-text: not open yet, with last season's stamp further down", async () => {
  const s = "Lower Mountain Camera | Closed for the season | Early Season Conditions. Think SNOW! (updated 12/24) | Weather | Snowfall | Overnight | Snowfall | 24-Hour | Snowfall | 48-Hour | Snowfall | 1″ | 1″ | 1″ | Base | Snow | Top | Snow | Season | Snowfall | 8″ | 3″ | 20″ | Status | Little Buck Mountain | GROOMED | Closed | NON-GROOMED | Closed | TUBE HILL | Closed | As of 12/26/25", c = await cfg("louploup");
  const r = page({ main: cells(s) }, c);
  assert.deepEqual([r.snow[0].h24, r.snow[0].base, r.snow[0].season, r.posted.status, r.asOf], [1, 8, 20, "Closed", "12/24"]);
  assert.equal(liftState(r, noon).kind, "none");
  assert.equal(page({ main: cells(s.replace("GROOMED | Closed | NON", "GROOMED | Open | NON")) }, c).posted.status, "Open");
  const old = page({ main: cells(s.replace(" (updated 12/24)", "")) }, c);
  assert.equal(liftState(old, new Date("2026-12-26T20:00:00Z")).kind, "old", "last year's 12/26 must not pass for today");
});
test("csv-status: fixed-order list, and a changed list is refused", async () => {
  const c = await cfg("echo"), runs = Array(8).fill("Closed,N/A").join(",");
  const r = csv({ lifts: "Open,Closed,Closed,Open,Closed", runs, notice: "Closed Dec. 24–25 for Christmas, reopening Dec. 26!", changed: "Dec 24, 6:59 AM" }, c);
  assert.deepEqual([r.liftsOpen, r.liftsTotal, r.trailsOpen, r.trailsTotal, r.areas[0].lifts[3].status], [2, 5, 0, 8, "Open"]);
  assert.match(r.alert, /reopening Dec. 26/);
  assert.throws(() => csv({ lifts: "Open,Closed" }, c));
  assert.throws(() => csv({ lifts: "<!doctype html>,a,b,c,d" }, c));
});
const EV = { id: "drivebc.ca/RIDE-1", headline: "ROAD_CONDITION", severity: "MINOR", updated: "2026-12-24T12:07:04-07:00", description: "Slushy sections, Slippery sections and Winter driving conditions between Alpine Road and Dove Creek Road. Last update: December 24th, 2026 at 12:07pm PCT. Next update: 4:00pm PCT.", roads: [{ name: "Mount Washington Rd", state: "ALL_LANES_OPEN" }], geography: { type: "LineString", coordinates: [[-125.3, 49.74], [-125.2, 49.7], [-125.1, 49.69]] } };
test("DriveBC: road report, clear day, closure, alerts", async () => {
  const m = JSON.parse(await readFile(new URL("../mountains/mountwashington.json", import.meta.url), "utf8"));
  const r = bc.roadReport([EV], m.pass, noon);
  assert.equal(r.roadCondition, "Slushy sections, Slippery sections and Winter driving conditions");
  assert.match(r.one.text, /Dove Creek Road\. Winter tires required/); assert.doesNotMatch(r.one.text, /update/i);
  assert.match(bc.roadReport([], m.pass, noon).one.text, /^No winter road conditions posted\. Winter tires/);
  assert.match(bc.roadReport([{ ...EV, roads: [{ name: "Mount Washington Rd", state: "CLOSED" }] }], m.pass, noon).one.text, /^Road closed/);
  const [a] = bc.alerts([EV]);
  assert.deepEqual([a.lat, a.lon, a.kind, a.isCrash], [49.7, -125.2, "restriction", false]);
});
test("Avalanche Canada: highest rating, and an expired forecast has none", () => {
  const x = (d) => ({ rating: { display: d } }), j = { url: "u", report: { validUntil: "2026-12-24T23:00:00Z", dangerRatings: [{ ratings: { alp: x("4 - High"), tln: x("4 - High"), btl: x("2 - Moderate") } }] } };
  assert.deepEqual([avcan(j, "Z", noon).level, avcan(j, "Z", noon).danger], [4, "high"]);
  assert.equal(avcan(j, "Z", new Date("2026-12-25T01:00:00Z")).level, null);
});
