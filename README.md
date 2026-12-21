# Snoqualmie Trip Cameras

Enter your starting address and see every WSDOT traffic camera along your drive to **The Summit at Snoqualmie** — plotted on an interactive map and sorted in driving order — along with live Snoqualmie Pass restrictions, NOAA summit weather, route crashes/closures/WSP incidents, nearby Puget Sound Energy power outages, and Summit webcams.

**Live site:** https://unaventure.github.io/snoqualmie-trip-cameras/

## Features

- **Interactive Trip Map (Leaflet + OpenStreetMap):** Plots your driving route, numbered clickable WSDOT camera pins (with live thumbnails), road alerts, and nearby power outages, with layer toggles and card-to-map linking.
- **Tight Route Camera Matching:** Matches WSDOT cameras within 0.35 miles of your actual route (with automatic fallback if fewer than 3 match) so off-route side roads don't clutter your drive. Includes a manual **Refresh cameras** button with cache-busting timestamps.
- **Live Snoqualmie Pass Conditions & Travel Times:** Temperature, weather, road conditions, Eastbound & Westbound traction/chain requirements, and I-90 North Bend ↔ Ellensburg live vs average travel times.
- **NOAA Summit Weather & Active NWS Alerts:** Direct browser fetch from `api.weather.gov` for Snoqualmie Pass (3,022 ft) including Winter Storm Warnings and Advisories.
- **Live Trip Checks:**
  - **Crashes & Collisions / Road Closures & Restrictions:** Real-time WSDOT ArcGIS `TravelInfoRoadAlerts` FeatureServer queried for your route (with `data/live.json` fallback).
  - **WSP / Highway Police:** Official WSDOT/WSP highway incidents plus 1-tap link to Waze Live Map for crowdsourced speed-trap reports.
  - **PSE Power Outages:** Live Puget Sound Energy outage pins filtered to within 2.5 miles of your route, showing affected customer counts and areas, plus a 1-tap link to PSE's full outage map.
- **Evergreen Summit Webcams:** `summit-cameras.json` is the single source of truth using Summit at Snoqualmie's CamStreamer embed URLs so streams stay live even when YouTube video IDs rotate.

## How Live Data Stays Fresh

A GitHub Actions workflow (`.github/workflows/update-live-data.yml`) runs `node scripts/fetch-live-data.mjs` every 15 minutes to refresh `data/live.json` from WSDOT and PSE (whose endpoints don't send CORS headers for direct browser calls). Cameras, road alerts, geocoding, routing, and NOAA weather are fetched directly in the browser.

> **Note:** GitHub automatically pauses scheduled Actions workflows after 60 days of repository inactivity; click **Enable workflow** under the Actions tab (or run `workflow_dispatch`) to resume if paused.

## Official Links

- [WSDOT Snoqualmie Pass Report](https://wsdot.com/travel/real-time/mountainpasses/snoqualmie)
- [WSDOT Real-Time Travel Map](https://wsdot.com/travel/real-time/map)
- [Summit at Snoqualmie Webcams](https://www.summitatsnoqualmie.com/webcams)
- [Puget Sound Energy Outage Map](https://www.pse.com/outage/outage-map)
- [Waze Live Map](https://www.waze.com/live-map/directions?to=ll.47.4204%2C-121.4138)

## License

MIT — Copyright (c) 2026 unaventure
