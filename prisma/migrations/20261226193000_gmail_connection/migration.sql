CREATE TABLE "GmailConnection" (
    "userId" TEXT PRIMARY KEY REFERENCES "AuthUser"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "accountId" TEXT,
    "connectNonce" TEXT,
    "connectExpiresAt" TIMESTAMP(3),
    "connectedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL
);
ALTER TABLE "GmailConnection" ENABLE ROW LEVEL SECURITY;

-- In Supabase the CRM runs under a separate, non-owner server role.
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'aj_crm') THEN
        GRANT SELECT, INSERT, UPDATE, DELETE ON "GmailConnection" TO aj_crm;
        CREATE POLICY "gmail_crm_backend" ON "GmailConnection"
            FOR ALL TO aj_crm USING (true) WITH CHECK (true);
    END IF;
END
$$;
