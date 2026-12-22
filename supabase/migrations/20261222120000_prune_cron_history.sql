-- pg_cron records every run in cron.job_run_details and never deletes them.
-- push_reminders runs every minute, so by 2026-12-22 the table held 118,000
-- rows and 98 MB of a 113 MB database, growing about 1.2 MB a day.
--
-- Keep a week of history (enough to look into a failed run) and delete the
-- rest once a day. Plain SQL in the database: no Edge Function, no secrets.
select cron.schedule(
  'prune_cron_history',
  '30 1 * * *',
  $cmd$delete from cron.job_run_details where end_time < now() - interval '7 days'$cmd$
);
