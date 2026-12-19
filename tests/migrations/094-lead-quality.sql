-- Add the lead quality answers to leaddata (2026-12-19).
--
-- ** APPLIED 2026-12-19. ** BEGIN, ALTER TABLE (16 × ADD COLUMN), COMMIT.
--
-- The new India form (main-app-nextjs /in/api/startProject) asks what decides
-- whether a lead is worth listing. The allowed values are in solar-app,
-- packages/validation/src/leadTests.ts.
-- All columns are nullable; no backfill. Old leads and leads from other forms
-- keep NULL in passed_tests.
--
-- Apply this BEFORE deploying any app that has the new schema.ts. Drizzle names
-- every column in an INSERT, so a new app on the old table cannot save a lead.

BEGIN;

ALTER TABLE leaddata
  -- Answers
  ADD COLUMN property_type      text,          -- 'home', 'flat' (own system, in a society), 'society', 'business', 'pump'
  ADD COLUMN ownership          text,          -- 'owner', 'committee', 'neither'
  ADD COLUMN has_roof_permission boolean,      -- flats only
  ADD COLUMN monthly_bill       integer,       -- rupees; not asked for pumps
  ADD COLUMN system_kw          numeric(8,1),  -- not asked for pumps
  ADD COLUMN pump_hp            text,          -- '1' to '10', or 'not_sure'
  ADD COLUMN water_source       text,          -- e.g. 'borewell'
  ADD COLUMN borewell_depth_ft  integer,
  ADD COLUMN farm_has_grid      boolean,
  ADD COLUMN install_when       text,          -- 'within_1_month', '1_to_3_months', 'later', 'not_sure'
  -- Location. Admin only: never show it to installers.
  ADD COLUMN latitude           double precision,
  ADD COLUMN longitude          double precision,
  ADD COLUMN site_address       text,
  -- Progress
  ADD COLUMN quote_requested_at timestamptz,
  ADD COLUMN email_confirmed_at timestamptz,
  ADD COLUMN passed_tests       boolean;       -- NULL until the tests have run

COMMIT;
