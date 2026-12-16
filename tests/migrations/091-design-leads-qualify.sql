-- Add qualifying answers to design_leads (2026-12-16).
--
-- ** APPLIED 2026-12-16. ** BEGIN, ALTER TABLE (4 × ADD COLUMN), COMMIT.
--
-- The /solar-design form moves to its own page, /solar-design/start, as a
-- two-step form. Step 1 asks four questions about the visitor's company so
-- the team can pick out EPCs worth calling; step 2 takes the contact details.
-- projects_per_month already exists and is reused. next_project_kwp is no
-- longer asked (typical_size replaces it) but is kept for older rows.
-- All new columns are nullable; no backfill.

BEGIN;

ALTER TABLE design_leads
  ADD COLUMN role               text,  -- e.g. 'Owner / Director'
  ADD COLUMN projects_last_year text,  -- projects commissioned in the last 12 months, e.g. '6 – 20'
  ADD COLUMN typical_size       text,  -- e.g. '50 – 250 kWp'
  ADD COLUMN website_or_gst     text;  -- optional, as typed

COMMIT;
