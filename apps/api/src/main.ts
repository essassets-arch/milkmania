import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureApp } from './bootstrap';
import { validateEnv } from './common/config/env';
import { AppLoggerService } from './common/logger/app-logger.service';

async function bootstrap() {
  const env = validateEnv();
  const app = await NestFactory.create(AppModule, {
    bufferLogs: true,
    bodyParser: false,
  });
  const logger = app.get(AppLoggerService);
  app.useLogger(logger);

  configureApp(app);

  await app.listen(env.PORT, '0.0.0.0');
  logger.log(`Milk Mania API listening on port ${env.PORT}`, 'Bootstrap');
}

bootstrap().catch((err) => {
  process.stderr.write(`Fatal startup failure: ${(err as Error).stack || err}\n`);
  process.exit(1);
});
