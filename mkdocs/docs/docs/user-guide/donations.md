---
title: Donations
description: Support the cause with one-time donations on branded pages with goals and suggested amounts.
icon: material/hand-heart
status: new
tags:
  - guide
  - user
  - payments
---

# Donations

Make one-time contributions on branded donation pages.

---

## How It Works

1. Browse donation pages at `/donate`
2. Choose a campaign to support
3. Select a suggested amount or enter a custom amount
4. Complete payment securely through Stripe
5. Receive a confirmation with a thank-you message

---

## Donation Pages

Each donation page has:

- **Custom branding** — unique title, description, and cover image
- **Suggested amounts** — pre-set donation tiers for quick selection
- **Goal tracking** — progress bar showing how close the campaign is to its fundraising goal
- **Anonymous giving** — option to donate without displaying your name

---

## Public Routes

- `/donate` — browse donation pages
- `/donate/:slug` — donate on a specific campaign page

---

## For Admins

Donation pages are configured in [Admin → Payments → Donations](../admin/payments/donations.md), including goals, suggested amounts, and thank-you messages.
