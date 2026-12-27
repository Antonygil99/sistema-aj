CREATE TABLE "CrewProfile" (
  "userId" text NOT NULL REFERENCES "AuthUser"("id") ON DELETE CASCADE,
  "agent" text NOT NULL,
  "settings" jsonb NOT NULL,
  PRIMARY KEY ("userId", "agent")
);
CREATE TABLE "CrewAccount" (
  "id" text PRIMARY KEY,
  "userId" text NOT NULL REFERENCES "AuthUser"("id") ON DELETE CASCADE,
  "agent" text NOT NULL,
  "insurerId" text NOT NULL REFERENCES "Insurer"("id") ON DELETE CASCADE,
  "label" text NOT NULL,
  "sealed" text NOT NULL
);
CREATE INDEX "CrewAccount_userId_agent_idx" ON "CrewAccount" ("userId","agent");
CREATE TABLE "CrewBudget" (
  "id" text PRIMARY KEY,
  "used" integer NOT NULL DEFAULT 0 CHECK ("used" BETWEEN 0 AND 1000000)
);
INSERT INTO "CrewBudget" ("id") VALUES ('delivery-v1');
ALTER TABLE "CrewProfile" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CrewAccount" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CrewBudget" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON "CrewAccount", "CrewBudget", "CrewProfile" FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'aj_crm') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "CrewProfile", "CrewAccount" TO aj_crm;
    GRANT SELECT, UPDATE ON "CrewBudget" TO aj_crm;
    CREATE POLICY crew_profile_backend ON "CrewProfile" FOR ALL TO aj_crm USING (true) WITH CHECK (true);
    CREATE POLICY crew_account_backend ON "CrewAccount" FOR ALL TO aj_crm USING (true) WITH CHECK (true);
    CREATE POLICY crew_budget_backend ON "CrewBudget" FOR ALL TO aj_crm USING (true) WITH CHECK (true);
  END IF;
END
$$;
