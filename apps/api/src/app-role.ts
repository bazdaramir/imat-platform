import { PrismaClient } from '@prisma/client';

/**
 * Least privilege for the running application (security review, Nov 2026).
 *
 * Runs in the one-shot `migrate` container with the OWNER connection, right after `prisma migrate deploy`.
 * It creates (or updates the password of) the login role the API and worker use — `imat_app` — and gives it
 * data access only: SELECT/INSERT/UPDATE/DELETE on the tables, sequences, nothing else. No DDL, no superuser,
 * no access to the migration history. Re-running it is safe (it is idempotent) and picks up new tables.
 */
const ROLE = process.env.APP_DB_USER || 'imat_app';
const PASSWORD = process.env.APP_DB_PASSWORD ?? '';

async function main(): Promise<void> {
  if (!PASSWORD) {
    console.log(
      'APP_DB_PASSWORD is not set: the application keeps using the owner role (development).',
    );
    return;
  }
  // The password is written into SQL, so it must not be able to break out of the literal.
  if (!/^[A-Za-z0-9+/=_.-]{24,200}$/.test(PASSWORD))
    throw new Error(
      'APP_DB_PASSWORD must be 24+ characters of A–Z a–z 0–9 + / = _ . - (openssl rand -base64 32).',
    );
  if (!/^[a-z_][a-z0-9_]{1,40}$/.test(ROLE))
    throw new Error('APP_DB_USER is not a plain role name.');

  const prisma = new PrismaClient();
  try {
    const [{ db, owner }] = await prisma.$queryRawUnsafe<{ db: string; owner: string }[]>(
      'SELECT current_database() AS db, current_user AS owner',
    );
    const q = (s: string) => prisma.$executeRawUnsafe(s);
    await q(`DO $$ BEGIN
      IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = '${ROLE}') THEN
        CREATE ROLE "${ROLE}" LOGIN PASSWORD '${PASSWORD}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
      ELSE
        ALTER ROLE "${ROLE}" LOGIN PASSWORD '${PASSWORD}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
      END IF;
    END $$`);
    await q(`GRANT CONNECT ON DATABASE "${db}" TO "${ROLE}"`);
    await q(`GRANT USAGE ON SCHEMA public TO "${ROLE}"`);
    await q(`REVOKE CREATE ON SCHEMA public FROM "${ROLE}"`);
    await q(`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO "${ROLE}"`);
    await q(`GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO "${ROLE}"`);
    await q(
      `ALTER DEFAULT PRIVILEGES FOR ROLE "${owner}" IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO "${ROLE}"`,
    );
    await q(
      `ALTER DEFAULT PRIVILEGES FOR ROLE "${owner}" IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO "${ROLE}"`,
    );
    // The migration history belongs to the owner only.
    await q(`REVOKE ALL ON TABLE "_prisma_migrations" FROM "${ROLE}"`);
    console.log(`Application role "${ROLE}" is ready (data access only).`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
