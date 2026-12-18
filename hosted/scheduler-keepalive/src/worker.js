// Keeps the Scheduler's database active when nobody uses the Scheduler.
//
// The Scheduler (https://scheduler-lottery.vercel.app, code at
// https://github.com/scheduler-lottery/scheduler) keeps its data in Supabase. Supabase's
// free plan pauses a project after a week without "sufficient user database activity",
// and a paused project stays down until its owner restores it by hand. The Scheduler's own
// daily job (Vercel Cron calling /cron/daily) is meant to keep it active; this Worker is a
// second, independent source of activity that does not depend on Vercel's cron.
//
// Every hour it opens the Scheduler's health page. That page runs "SELECT 1" and,
// like every page of the Scheduler, adds the request to the day's usage totals (a write),
// so each run is real database activity through the app. /healthz answers
// {"ok": true, ...} when the database responds.
//
// This Worker has no address of its own (workers_dev is off); it only runs on its
// schedule (wrangler.jsonc, "triggers").

const TARGETS = ["https://scheduler-lottery.vercel.app/healthz"];

export default {
  async scheduled(event, env, ctx) {
    for (const url of TARGETS) {
      let result;
      try {
        const res = await fetch(url, {
          headers: { "User-Agent": "cs-and-law-scheduler-keepalive", "Cache-Control": "no-cache" },
          signal: AbortSignal.timeout(30000),
        });
        result = String(res.status);
        await res.body?.cancel();
      } catch (e) {
        result = "error: " + String((e && e.message) || e);
      }
      console.log(url, result);
    }
  },
};
