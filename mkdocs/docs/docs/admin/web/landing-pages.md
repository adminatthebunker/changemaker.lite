---
title: Landing Pages
description: Build campaign microsites with a drag-and-drop GrapesJS visual editor.
icon: material/application-edit
tags:
  - guide
  - admin
  - content
  - landing-pages
---

# Landing Pages

Build campaign microsites with a drag-and-drop visual editor.


![Landing Pages](../../../assets/images/screenshots/admin/landing-pages.png){ loading=lazy }

---

## How It Works

1. Create a new page from the admin panel
2. Open the GrapesJS visual editor — drag blocks, edit text, adjust styles
3. Save and publish — the page goes live at `/p/:slug`
4. Optionally export to MkDocs for inclusion in the [documentation site](documentation.md)

---

## Admin Routes

- `/app/pages` — list and manage landing pages
- `/app/pages/:id/edit` — full-screen GrapesJS editor

## Public Routes

- `/p/:slug` — view a published landing page
