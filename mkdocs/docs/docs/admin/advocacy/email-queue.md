---
title: Email Queue
description: Monitor and manage the BullMQ advocacy email delivery queue.
icon: material/email-sync
tags:
  - guide
  - admin
  - influence
  - email
---

# Email Queue

Monitor outgoing advocacy emails processed through the BullMQ queue.


![Email Queue Monitor](../../../assets/images/screenshots/admin/email-queue.png){ loading=lazy }

---

## Key Features

- **Queue dashboard** — view pending, active, completed, and failed jobs at `/app/email-queue`
- **Job details** — inspect individual email jobs with recipient, subject, status, and timestamps
- **Retry failed jobs** — re-queue emails that failed due to SMTP errors or timeouts
- **Clear completed** — bulk-remove completed jobs to keep the queue clean
- **Stats** — total sent, delivery rate, and average processing time

---

## Admin Routes

- `/app/email-queue` — email queue monitoring and management
