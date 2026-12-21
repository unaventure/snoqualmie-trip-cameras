# Snoqualmie Trip Cameras & Pass Check

Enter your starting address for a 6 AM Snoqualmie Pass trip check: WSDOT traffic cameras in driving order, an interactive route + **Snoqualmie Mountain Trail Map**, live WSDOT pass restrictions, **live Summit lift status**, crashes/closures/WSP incidents, Puget Sound Energy power outages, NOAA summit weather, NWAC avalanche danger, I-90 chain-up zones, gas/EV stops, coffee stops, and ski/snowboard rentals.

**Live site:** https://unaventure.github.io/snoqualmie-trip-cameras/

## Features

- **Live Snoqualmie Pass Conditions & Travel Times:** Temperature, weather, road conditions, Eastbound & Westbound traction/chain requirements, and I-90 North Bend ↔ Ellensburg live vs average drive times.
- **Live Lifts Running Today & Snow Report:** Refreshed every 15 minutes from Summit at Snoqualmie's ReportPal feed — shows lifts open/total, 24-hour snowfall, base depth, daily mountain note, and per-lift status grouped by base area (Summit Central, Summit West, Alpental, Summit East).
- **Interactive Trip Map & Snoqualmie Mountain Trail Map (Leaflet):**
  - **Trip Route mode:** Driving route polyline, numbered clickable WSDOT camera pins (with live thumbnails), road alerts, PSE power outages, I-90 chain-up zones, verified ski rentals, plus toggleable OSM Overpass layers for Gas & EV chargers and Coffee & Breakfast stops.
  - **Mountain Trail Map mode:** OpenTopoMap + OpenSnowMap ski pistes and lifts overlay with 1-tap area jumps (All Summit, West, Central, Silver Fir, East/Hyak, Alpental) and direct link to Summit's official trail maps.
- **Live Trip Checks:**
  - **Crashes, Closures & Restrictions:** Real-time WSDOT ArcGIS `TravelInfoRoadAlerts` FeatureServer queried for your route (with `data/live.json` fallback).
  - **WSP / Highway Police:** Official WSDOT/WSP highway incidents plus 1-tap Waze Live Map link for crowdsourced speed-trap reports.
  - **PSE Power Outages:** Live Puget Sound Energy outages filtered within 2.5 miles of your route, with affected customer counts and 1-tap PSE Outage Map link.
- **NOAA Summit Weather & Active NWS Alerts:** Direct browser fetch from `api.weather.gov` for Snoqualmie Pass (3,022 ft).
- **NWAC Avalanche Danger & Rider Essentials:** Live NWAC Snoqualmie Pass danger rating (1–5) & travel advice, I-90 chain-up zone mileposts & WA traction rules cheat sheet, verified Eastside/North Bend/Summit ski rental shops, Summit paid parking rules, and WA Sno-Park permit info.
- **Evergreen Summit Webcams:** `summit-cameras.json` is the single source of truth using Summit at Snoqualmie's CamStreamer embed URLs.

## How Live Data Stays Fresh

A GitHub Actions workflow (`.github/workflows/update-live-data.yml`) runs `node scripts/fetch-live-data.mjs` every 15 minutes to refresh `data/live.json` from WSDOT, Summit at Snoqualmie, NWAC, and PSE. Cameras, road alerts, geocoding, routing, NOAA weather, and optional Gas/EV & Coffee map layers are fetched directly in the browser.

> **Note:** GitHub automatically pauses scheduled Actions workflows after 60 days of repository inactivity; click **Enable workflow** under the Actions tab (or run `workflow_dispatch`) to resume if paused.

## License

MIT — Copyright (c) 2026 unaventure
