import { ConfigService } from '@nestjs/config';

/**
 * Resolves the configured frontend base URL.
 * Fails fast in production if `FRONTEND_URL` is missing; falls back to local dev port in development/test.
 */
export function resolveFrontendUrl(configService: ConfigService): string {
  const configured = configService.get<string>('auth.frontendUrl')?.trim();
  if (configured) {
    return configured.replace(/\/+$/, '');
  }
  if (configService.get<string>('nodeEnv') === 'production') {
    throw new Error('[Config] FRONTEND_URL must be configured in production.');
  }
  return 'http://localhost:9000';
}
