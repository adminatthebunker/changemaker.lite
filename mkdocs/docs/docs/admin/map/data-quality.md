---
title: Data Quality
description: Geocoding quality metrics, provider distribution, and confidence analysis.
icon: material/chart-box
tags:
  - guide
  - admin
  - map
  - analytics
---

# Data Quality

Monitor geocoding accuracy and coverage from `/app/map/data-quality`.


![Data Quality Dashboard](../../../assets/images/screenshots/admin/data-quality.png){ loading=lazy }

---

## Key Metrics

- **Geocoding success rate** — percentage of locations with valid coordinates
- **Provider distribution** — breakdown of which geocoding provider was used per location
- **Confidence scores** — distribution of geocoding confidence levels across the dataset
- **Missing data** — locations without coordinates, postal codes, or province assignments
- **Bulk re-geocode** — re-process failed or low-confidence locations with a different provider

---

## Admin Routes

- `/app/map/data-quality` — geocoding quality dashboard
