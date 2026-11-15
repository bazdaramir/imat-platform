import { createApp } from './bootstrap';
import { env } from './config/env';

async function main(): Promise<void> {
  const cfg = env();
  const app = await createApp();
  await app.listen({ port: cfg.PORT, host: '0.0.0.0' });
  console.log(`IMAT API (${cfg.REGION}) listening on :${cfg.PORT}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
