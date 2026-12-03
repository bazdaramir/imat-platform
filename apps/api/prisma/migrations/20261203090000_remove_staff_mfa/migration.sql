-- Staff two-step sign-in removed at the client's request (Dec 2026): its secrets and recovery codes are deleted.
ALTER TABLE "users" DROP COLUMN IF EXISTS "totp_secret_enc",
  DROP COLUMN IF EXISTS "totp_enabled_at",
  DROP COLUMN IF EXISTS "totp_recovery_hashes";
