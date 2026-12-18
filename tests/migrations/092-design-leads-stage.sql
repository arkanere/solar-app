-- Add a sales stage to design_leads, and what has been sent to Meta (2026-12-18).
--
-- ** APPLIED 2026-12-18. ** BEGIN, ALTER TABLE (6 × ADD COLUMN, 1 CHECK), COMMIT.
--
-- An admin marks each lead Qualified, Converted or Not a fit on /design-leads.
-- For Meta Instant Form leads (source = 'fb_form') the admin app reports
-- "received", "qualified" and "converted" to Meta's Conversions API for CRM, so
-- the ads can be optimised for good leads. Meta has no "bad lead" event, so
-- not_a_fit is never sent.
--
-- The *_sent_at columns record what Meta has accepted. NULL means not sent.
-- All columns are nullable; no backfill.

BEGIN;

ALTER TABLE design_leads
  ADD COLUMN stage                  text
    CONSTRAINT design_leads_stage_check CHECK (stage IN ('qualified', 'converted', 'not_a_fit')),
  ADD COLUMN qualified_at           timestamptz,
  ADD COLUMN converted_at           timestamptz,
  ADD COLUMN meta_received_sent_at  timestamptz,
  ADD COLUMN meta_qualified_sent_at timestamptz,
  ADD COLUMN meta_converted_sent_at timestamptz;

COMMIT;
