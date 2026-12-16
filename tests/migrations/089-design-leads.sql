-- Add design_leads (2026-11-23).
--
-- ** APPLIED 2026-11-23. ** BEGIN, CREATE TABLE, CREATE INDEX ×2, COMMIT.
--
-- One row per "Claim introductory price" form submit on the business app's
-- public /solar-design landing page (POST /api/submitDesignLead). The page
-- also opens WhatsApp with the same details; this table is the record that
-- survives if the visitor never presses send. No backfill.

BEGIN;

CREATE TABLE design_leads (
  id                 serial PRIMARY KEY,
  name               text        NOT NULL,
  company            text        NOT NULL,
  phone              text        NOT NULL,  -- as typed, digits only
  state              text        NOT NULL,
  next_project_kwp   numeric(10,2),         -- optional
  projects_per_month text,                  -- optional, e.g. '3 – 5'
  wants_sample       boolean     NOT NULL DEFAULT false,
  source             text,                  -- fb | wa | search | null (from ?src / utm_source)
  url_params         text,                  -- full query string of the landing URL
  referrer           text,
  user_agent         text,
  created_at         timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX design_leads_created_at_idx ON design_leads (created_at DESC);
CREATE INDEX design_leads_phone_idx ON design_leads (phone);

COMMIT;
