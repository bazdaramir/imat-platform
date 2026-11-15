import { createApp } from './bootstrap';
import { env } from './config/env';

async function main(): Promise<void> {
  const cfg = env();
  const app = await createApp();
  await app.listen({ port: cfg.PORT, host: '0.0.0.0' });
  // eslint-disable-next-line no-console
  console.log(`IMAT API (${cfg.REGION}) listening on :${cfg.PORT}`);
}

main().catch((e) => {
  // eslint-disable-next-line no-console
  console.error(e);
  process.exit(1);
});
