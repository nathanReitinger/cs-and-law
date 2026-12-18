# Scheduler keep-alive

A Cloudflare Worker with no address of its own. Every hour it opens the
[Scheduler](https://scheduler-lottery.vercel.app)'s health page,
https://scheduler-lottery.vercel.app/healthz.

**Why.** The Scheduler, the app that made the schedule for the course's student presentations
(see the site's Admin page), runs on Vercel and keeps its data in Supabase. Supabase's free plan
pauses a project after a week without enough database activity, and a paused project stays down
until its owner restores it in the Supabase dashboard. The Scheduler's own daily job (Vercel Cron
calling `/cron/daily`) is meant to keep the database active. This Worker adds activity that does not
depend on that job: each visit to `/healthz` runs `SELECT 1` and records the request in the
Scheduler's usage totals, which is a write.

Supabase documents dashboard visits and API requests as activity, but does not say whether queries
from an app's own database connection count, or how many are enough ("projects with too few user
queries" are the ones paused). People have reported pauses despite a query every few days, so this
Worker runs every hour: 24 visits and about 48 queries a day, each visit writing to a real table.
That makes a pause unlikely, not impossible. If one happens, Supabase emails the project's owner
roughly a week before, and the owner can restore the project from the Supabase dashboard for up
to a year afterwards. A paid Supabase plan never pauses.

**Cost.** 24 runs a day. Each is one Worker request (on the Cloudflare account's free allowance of
100,000 a day) and one request to the Scheduler on Vercel. Workers Free allows 5 Cron Triggers per
account; this uses one.

**Deploy.**

```bash
cd hosted/scheduler-keepalive
npx wrangler deploy
```

**Check.** The Scheduler's health page should say `"ok": true`. To run the Worker once by hand,
use `npx wrangler dev --test-scheduled` and open `http://localhost:8787/__scheduled`.
