# Snoqualmie Trip Cameras

The original. It now runs the same build as [Mountain Trip Cameras](https://github.com/unaventure/mountain-trip-cameras) and opens on Snoqualmie. Make changes there first, then copy them here.

The 6 AM check before you drive to the snow. Pick a mountain, enter your address, and get one plain call (**Go**, **Caution** or **No-go**) with every WSDOT camera on your drive in driving order.

**Live site:** https://unaventure.github.io/snoqualmie-trip-cameras/

| Mountain | Road | Direct link |
|---|---|---|
| The Summit at Snoqualmie | I-90 | `?m=snoqualmie` |
| Stevens Pass | US 2 | `?m=stevens` |
| Crystal Mountain | SR 410 | `?m=crystal` |
| Mt. Baker | SR 542 | `?m=baker` |
| White Pass Ski Area | US 12 | `?m=whitepass` |
| Mission Ridge Ski & Board Resort | US 97 | `?m=missionridge` |
| Leavenworth Ski Hill | US 2 | `?m=leavenworth` |
| Mt. Spokane Ski & Snowboard Park | SR 206 | `?m=spokane` |
| 49 Degrees North Mountain Resort | US 395 | `?m=fortynine` |
| Ski Bluewood | US 12 | `?m=bluewood` |
| Mount Washington Alpine Resort | BC 19 | `?m=mountwashington` |
| Loup Loup Ski Bowl | SR 20 | `?m=louploup` |
| Echo Valley Ski Area | SR 150 | `?m=echo` |

## What it shows

- All mountains side by side: today's call, new snow, road rules, lifts
- Lift, trail and snow report, avalanche danger, WSDOT road report, NOAA forecast and alerts
- Drive time, and a leave-by time worked back from when you want to arrive
- Ride along: your route's cameras as a slideshow, with stretches that have no camera marked
- Route and ski trail map with alerts, outages, chain-up areas, rentals, gas, EV and coffee

## How it works

Plain HTML, CSS and JavaScript. No build step, no keys, no accounts.

| File | Job |
|---|---|
| `mountains/<id>.json` | Everything specific to one mountain |
| `mountains/index.json` | Which mountains show, and in what order |
| `scripts/adapters/*.mjs` | One reader per kind of resort report |
| `scripts/fetch-live-data.mjs` | Refreshes `data/` on a GitHub Actions schedule |
| `logic.js` | The Go / Caution / No-go rules, drive time and leave-by. Tested. |
| `app.js`, `style.css` | The page |

## Add a mountain

1. Copy the closest file in `mountains/`, change the values, and add its id to `mountains/index.json`.
2. Pick a report adapter: `reportpal` (Boyne), `vail` (Vail), `mtbaker`, `page-text` for any resort that prints its report as plain text, `csv-status` for small hills with a plain status list, or `page-alert` for resorts with no open lift data.
3. Run `node --test`, then push. The data refreshes and the page picks it up.

## Rules it follows

- **Worst signal wins.** One closure or chain rule outranks any amount of good news.
- **Old data never looks current.** After 90 minutes the call becomes "Check first".
- **Missing stays missing.** No invented zeros.
- **Only public data.** Resorts that keep lift status behind a key get a link, not a workaround.

## Trips it gets right

- **Closed passes.** Route planners still send you over passes that shut for winter. The page checks WSDOT for Cayuse, Chinook and the North Cascades Highway and goes around (`closures` in `mountains/index.json`).
- **Ferries and the border.** For Mt. Washington it drives you to the terminal, adds the sailing and the wait, and says when border time isn't included.
- **B.C. clocks.** British Columbia no longer changes its clocks, so it's an hour ahead of Washington all winter. The page says so.

## What each source covers

| | New snow and base | Lifts | WSDOT pass report | Avalanche zone |
|---|---|---|---|---|
| Snoqualmie | Yes | Live | Snoqualmie | Yes |
| Stevens Pass | Yes | Live | Stevens | Yes |
| Crystal | No | Operations alert only | Crystal to Greenwater | Yes |
| Mt. Baker | Yes | Daily plan | Mt. Baker Highway | Yes |
| White Pass | Yes | Live | White Pass | Yes |
| Mission Ridge | Yes | Live | Blewett | Yes |
| Leavenworth | Yes | Open or closed, with hours | Stevens | Yes |
| Mt. Spokane | Yes | Trails open, no lift list | None | None |
| 49 Degrees North | Yes | The chairs that are running | None | None |
| Bluewood | Yes | None posted | None | None |
| Mt. Washington, B.C. | Yes | Live | DriveBC, resort road | Avalanche Canada |
| Loup Loup | Yes | Open or closed | Loup Loup | Yes |
| Echo Valley | None posted | Live | Blewett | Yes |

With no WSDOT pass report, a mountain can't show Go. A resort report dated before today is marked as old and never counted as today's snow.

Power outages are live for Puget Sound Energy. Other utilities are linked.

GitHub can delay scheduled updates, and pauses them after 60 days without repository activity (**Actions > Enable workflow** restarts them).

B.C. mountains use Open-Meteo's free forecast, which is for non-commercial use.

Unofficial. Not affiliated with WSDOT, DriveBC or any resort. Always check the [WSDOT report](https://wsdot.com/travel/real-time/mountainpasses) before driving.

## License

MIT. Leaflet is BSD-2-Clause and Barlow is OFL-1.1, with license files in `assets/`.
