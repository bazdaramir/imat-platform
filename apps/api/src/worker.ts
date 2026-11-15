import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';

/** Background worker process (BullMQ consumers). Same code base, no HTTP listener. */
async function main(): Promise<void> {
  process.env.RUN_WORKER = 'true';
  const { AppModule } = await import('./app.module');
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn', 'log'] });
  app.enableShutdownHooks();
  // eslint-disable-next-line no-console
  console.log('IMAT worker started');
}

main().catch((e) => {
  // eslint-disable-next-line no-console
  console.error(e);
  process.exit(1);
});
