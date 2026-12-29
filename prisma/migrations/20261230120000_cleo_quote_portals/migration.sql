ALTER TABLE "CrewAccount" ADD COLUMN "portalUrl" text, ADD COLUMN "portalLine" "ProductLine",
  ALTER COLUMN "sealed" DROP NOT NULL;

CREATE TABLE "CleoQuoteAttempt" (
  "id" uuid PRIMARY KEY,
  "prospectId" text NOT NULL,
  "userId" text NOT NULL,
  "accountId" text NOT NULL,
  "insurerName" text NOT NULL,
  "portalLabel" text NOT NULL,
  "portalHost" text NOT NULL,
  "hadCredentials" boolean NOT NULL,
  "createdAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CleoQuoteAttempt_prospectId_fkey" FOREIGN KEY ("prospectId") REFERENCES "Prospect"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "CleoQuoteAttempt_userId_fkey" FOREIGN KEY ("userId") REFERENCES "AuthUser"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "CleoQuoteAttempt_prospectId_createdAt_idx" ON "CleoQuoteAttempt" ("prospectId","createdAt");
CREATE TABLE "CleoQuoteFile" (
  "id" uuid PRIMARY KEY,
  "attemptId" uuid NOT NULL,
  "name" text NOT NULL,
  "storageKey" text NOT NULL UNIQUE,
  "digest" text NOT NULL,
  "createdAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CleoQuoteFile_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "CleoQuoteAttempt"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "CleoQuoteFile_attemptId_digest_key" ON "CleoQuoteFile" ("attemptId","digest");

ALTER TABLE "CleoQuoteAttempt" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CleoQuoteFile" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON "CleoQuoteAttempt","CleoQuoteFile" FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'aj_crm') THEN
    GRANT SELECT, INSERT, UPDATE ON "CleoQuoteAttempt" TO aj_crm;
    GRANT SELECT, INSERT ON "CleoQuoteFile" TO aj_crm;
    CREATE POLICY cleo_attempt_backend ON "CleoQuoteAttempt" FOR ALL TO aj_crm USING (true) WITH CHECK (true);
    CREATE POLICY cleo_file_backend ON "CleoQuoteFile" FOR ALL TO aj_crm USING (true) WITH CHECK (true);
  END IF;
END
$$;
