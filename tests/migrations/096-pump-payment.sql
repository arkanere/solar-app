-- Add how a solar pump customer will pay to leaddata (2026-12-20).
--
-- ** APPLIED 2026-12-20. ** BEGIN, ALTER TABLE, COMMIT.
--
-- The India form (main-app-nextjs /in/api/requestQuotes) asks it for pumps. It
-- does not decide whether the lead passes: it tells us which installers fit.
-- The allowed values are in solar-app, packages/validation/src/leadTests.ts.
-- Nullable; no backfill.
--
-- The form now also asks for a photo of the water source. It needs no column:
-- it is stored in the bill_* columns, which a pump lead did not use.
--
-- Apply this BEFORE deploying any app that has the new schema.ts. Drizzle names
-- every column in an INSERT, so a new app on the old table cannot save a lead.

BEGIN;

ALTER TABLE leaddata
  ADD COLUMN pump_payment text;  -- 'full_cost', 'subsidy_applied', 'subsidy_not_applied'

COMMIT;
