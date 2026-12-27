CREATE TABLE "GmailReplyAttempt" (
    "userId" TEXT NOT NULL REFERENCES "AuthUser"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "requestId" TEXT NOT NULL,
    "result" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY ("userId", "requestId"),
    CONSTRAINT "GmailReplyAttempt_result_check" CHECK ("result" IN ('sent', 'thread_unconfirmed'))
);
CREATE INDEX "GmailReplyAttempt_createdAt_idx" ON "GmailReplyAttempt"("createdAt");
ALTER TABLE "GmailReplyAttempt" ENABLE ROW LEVEL SECURITY;
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'aj_crm') THEN
        GRANT SELECT, INSERT, UPDATE, DELETE ON "GmailReplyAttempt" TO aj_crm;
        CREATE POLICY "gmail_reply_backend" ON "GmailReplyAttempt"
            FOR ALL TO aj_crm USING (true) WITH CHECK (true);
    END IF;
END
$$;
