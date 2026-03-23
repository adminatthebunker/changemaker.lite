---
title: Canvassing
description: Canvass dashboard, walk sheets, session management, and contact export for door-to-door outreach.
icon: material/walk
tags:
  - guide
  - admin
  - map
  - canvassing
---

# Canvassing

Coordinate and monitor volunteer door-to-door outreach with the canvass dashboard, walk sheets, and contact export tools.


![Canvass Dashboard](../../../assets/images/screenshots/admin/canvassing.png){ loading=lazy }

---

## Canvass Dashboard

From `/app/map/canvass`:

- **Active sessions** — see which volunteers are currently canvassing and their real-time positions
- **Leaderboard** — volunteer rankings by visit count
- **Activity feed** — recent visit outcomes across all areas
- **Stats** — total sessions, visits recorded, and outcome breakdowns

---

## Walk Sheets & Exports

- **Walk sheet** — printable form at `/app/map/walk-sheet` with space for recording visit outcomes; includes up to 3 configurable QR codes
- **Cut export** — printable location report at `/app/map/cuts/:id/export` for a specific canvassing area

---

## Canvass Contact Export

Bridge canvassing data with advocacy campaigns:

- **Filter by outcome** — include specific visit outcomes (spoke with, left literature, come back later)
- **Support level range** — filter by recorded support level
- **Area selection** — limit export to specific areas
- **Campaign targeting** — export contacts as recipients for an advocacy campaign

---

## Admin Routes

- `/app/map/canvass` — canvass dashboard
- `/app/map/walk-sheet` — printable walk sheet
