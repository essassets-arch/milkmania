import { Injectable, LoggerService } from '@nestjs/common';
import { redactObject } from '../utils/redact.util';

@Injectable()
export class AppLoggerService implements LoggerService {
  private write(level: string, message: unknown, context?: string, meta?: unknown) {
    const payload: Record<string, unknown> = {
      timestamp: new Date().toISOString(),
      level,
      context: context ?? 'App',
      message: typeof message === 'string' ? message : redactObject(message),
    };
    if (meta !== undefined) {
      payload.meta = redactObject(meta);
    }
    const line = JSON.stringify(payload);
    if (level === 'error') {
      process.stderr.write(`${line}\n`);
    } else {
      process.stdout.write(`${line}\n`);
    }
  }

  log(message: unknown, context?: string) {
    this.write('info', message, context);
  }

  error(message: unknown, trace?: string, context?: string) {
    this.write('error', message, context, trace ? { trace } : undefined);
  }

  warn(message: unknown, context?: string) {
    this.write('warn', message, context);
  }

  debug(message: unknown, context?: string) {
    if (process.env.NODE_ENV !== 'production') {
      this.write('debug', message, context);
    }
  }

  verbose(message: unknown, context?: string) {
    if (process.env.NODE_ENV !== 'production') {
      this.write('verbose', message, context);
    }
  }

  logHttp(data: Record<string, unknown>) {
    this.write('info', 'http_request', 'HTTP', data);
  }
}
