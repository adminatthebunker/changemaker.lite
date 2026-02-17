---
title: API Reference
description: REST API endpoints for authentication, campaigns, locations, media, and more.
icon: material/api
---

# API Reference

Changemaker Lite exposes two REST APIs — the main Express API (port 4000) and the Fastify Media API (port 4100).

!!! warning "Under Construction"
    The full API reference is being written. Check back soon.

## Main API (Express, port 4000)

### Authentication
- `POST /api/auth/register` — create account
- `POST /api/auth/login` — get access + refresh tokens
- `POST /api/auth/refresh` — rotate refresh token
- `POST /api/auth/logout` — invalidate refresh token
- `GET /api/auth/me` — current user profile

### Campaigns
- `GET /api/campaigns` — list campaigns (admin)
- `POST /api/campaigns` — create campaign
- `GET /api/public/campaigns` — list public campaigns
- `GET /api/public/campaigns/:id` — campaign details

### Locations
- `GET /api/locations` — list locations (admin)
- `POST /api/locations` — create location
- `GET /api/public/locations` — public map locations

### More Endpoints
Users, shifts, cuts, responses, email queue, pages, settings, and more — full reference coming soon.

## Media API (Fastify, port 4100)

- `GET /api/videos` — list videos
- `POST /api/upload` — upload video
- `GET /api/public/videos` — public gallery
- `POST /api/track/view` — record view event
