CREATE TABLE "ProspectGmailSource" (
  "prospectId" text PRIMARY KEY,
  "userId" text NOT NULL,
  "conversationId" text NOT NULL,
  "messageId" text NOT NULL,
  "line" "ProductLine" NOT NULL,
  CONSTRAINT "ProspectGmailSource_prospectId_fkey"
    FOREIGN KEY ("prospectId") REFERENCES "Prospect"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ProspectGmailSource_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "AuthUser"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "ProspectGmailSource_mailbox_thread_line_key"
  ON "ProspectGmailSource" ("userId", "conversationId", "line");

ALTER TABLE "ProspectGmailSource" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON "ProspectGmailSource" FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'aj_crm') THEN
    GRANT SELECT, INSERT, DELETE ON "ProspectGmailSource" TO aj_crm;
    CREATE POLICY prospect_gmail_backend ON "ProspectGmailSource" FOR ALL TO aj_crm USING (true) WITH CHECK (true);
  END IF;
END
$$;
