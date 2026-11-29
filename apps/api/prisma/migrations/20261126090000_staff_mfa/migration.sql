-- Two-step sign-in (TOTP) for staff accounts.
ALTER TABLE "users" ADD COLUMN "totp_secret_enc" BYTEA;
ALTER TABLE "users" ADD COLUMN "totp_enabled_at" TIMESTAMPTZ(3);
ALTER TABLE "users" ADD COLUMN "totp_recovery_hashes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
