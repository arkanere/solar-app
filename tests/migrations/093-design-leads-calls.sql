-- Add call tracking and three new form answers to design_leads (2026-12-18).
--
-- ** APPLIED 2026-12-18. ** BEGIN, ALTER TABLE (5 × ADD COLUMN, 1 CHECK replaced), COMMIT.
--
-- The team qualifies design leads on a phone call, so /design-leads gets call
-- notes, a call-back date and a "No answer" stage. The new Meta Instant Form
-- asks what the person is looking for, who makes their designs today, and when
-- to call; business-app's /api/metaLeadWebhook writes those three.
-- All new columns are nullable; no backfill.

BEGIN;

ALTER TABLE design_leads
  ADD COLUMN looking_for      text,  -- e.g. 'A design team for my projects'
  ADD COLUMN current_designer text,  -- who makes their designs today, e.g. 'Own team'
  ADD COLUMN best_call_time   text,  -- e.g. 'Morning'
  ADD COLUMN call_notes       text,
  ADD COLUMN call_back_on     date,  -- a calendar day in India
  DROP CONSTRAINT design_leads_stage_check,
  ADD CONSTRAINT design_leads_stage_check
    CHECK (stage IN ('no_answer', 'qualified', 'converted', 'not_a_fit'));

COMMIT;
