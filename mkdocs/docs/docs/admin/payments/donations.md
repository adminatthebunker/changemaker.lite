---
title: Donations
description: Create branded donation pages with fundraising goals, suggested amounts, and tracking.
icon: material/hand-heart
status: new
tags:
  - guide
  - admin
  - payments
---

# Donations

Create custom branded donation landing pages with independent branding and goals.

---

## Donation Pages

From `/app/donation-pages`:

- **Custom branding** — each page has its own title, description, and cover image
- **Configurable amounts** — set suggested donation amounts per page
- **Thank-you messages** — customizable post-donation confirmation
- **Public slugs** — shareable URL at `/donate/:slug`
- **Goal tracking** — fundraising goals with progress indicators
- **Multiple campaigns** — run several pages simultaneously with independent tracking

---

## Donation Management

From `/app/donations`:

- View all donations with date, amount, donor info, and status
- Filter by donation page, date range, or amount
- Export to CSV for accounting and tax receipts

---

## Admin Routes

- `/app/donations` — donation management
- `/app/donation-pages` — donation page CRUD
