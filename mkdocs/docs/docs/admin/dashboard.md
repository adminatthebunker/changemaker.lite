---
title: Dashboard
description: Admin dashboard with live stats, activity feed, upcoming shifts, and service health indicators.
icon: material/view-dashboard
tags:
  - guide
  - admin
---

# Dashboard

The admin dashboard (`/app`) provides a real-time overview of platform activity.


![Admin Dashboard](../../assets/images/screenshots/admin/dashboard.png){ loading=lazy }

---

## Dashboard Cards

- **Platform Stats** — active [campaigns](advocacy/campaigns.md), total emails sent, registered users, and [locations](map/locations.md)
- **Activity Feed** — recent events across all modules (signups, emails, visits, responses)
- **Upcoming Shifts** — next scheduled [volunteer shifts](map/shifts.md) with signup counts
- **Newsletter Stats** — [Listmonk](broadcast/newsletter.md) subscriber counts and recent campaign performance
- **Chat Activity** — Rocket.Chat channel activity and online users (when chat is enabled)
- **Service Health** — connectivity status for [integrated services](services/integrations.md) (Gitea, Gancio, Vaultwarden, etc.)

All cards auto-refresh and gracefully degrade when their associated module is disabled.
