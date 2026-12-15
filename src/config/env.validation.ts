const VALID_NODE_ENVS = ['development', 'staging', 'test', 'production'] as const;
const VALID_DB_TYPES = ['postgres', 'sqlite'] as const;
const VALID_STORAGE_DRIVERS = ['s3', 'local'] as const;

const PLACEHOLDER_SECRET_PATTERNS = [
  /^change[-_]?me/i,
  /^replace[-_]?with/i,
  /^your[-_]/i,
  /^mercora[-_]dev[-_]/i,
  /^example/i,
];

function readStr(config: Record<string, unknown>, key: string): string {
  const val = config[key];
  return typeof val === 'string' ? val.trim() : val !== undefined && val !== null ? String(val).trim() : '';
}

function validatePort(value: string, name: string, errors: string[]): void {
  if (!value) return;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
    errors.push(`${name} must be an integer between 1 and 65535 (received "${value}").`);
  }
}

function validatePositiveInt(value: string, name: string, errors: string[]): void {
  if (!value) return;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) {
    errors.push(`${name} must be a positive integer (received "${value}").`);
  }
}

function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function isPlaceholderSecret(secret: string): boolean {
  const trimmed = secret.trim();
  if (!trimmed) return true;
  return PLACEHOLDER_SECRET_PATTERNS.some((pattern) => pattern.test(trimmed));
}

export function validateEnv(config: Record<string, unknown>): Record<string, unknown> {
  const errors: string[] = [];

  const nodeEnv = readStr(config, 'NODE_ENV') || 'development';
  if (!(VALID_NODE_ENVS as readonly string[]).includes(nodeEnv)) {
    errors.push(
      `NODE_ENV must be one of ${VALID_NODE_ENVS.join(', ')} (received "${nodeEnv}").`,
    );
  }

  validatePort(readStr(config, 'PORT'), 'PORT', errors);
  validatePort(readStr(config, 'DB_PORT'), 'DB_PORT', errors);
  validatePort(readStr(config, 'SMTP_PORT'), 'SMTP_PORT', errors);
  validatePositiveInt(
    readStr(config, 'SESSION_INACTIVITY_HOURS'),
    'SESSION_INACTIVITY_HOURS',
    errors,
  );

  const dbType = readStr(config, 'DB_TYPE') || 'postgres';
  if (!(VALID_DB_TYPES as readonly string[]).includes(dbType.toLowerCase())) {
    errors.push(`DB_TYPE must be "postgres" or "sqlite" (received "${dbType}").`);
  }

  const storageDriver = readStr(config, 'STORAGE_DRIVER') || 's3';
  if (!(VALID_STORAGE_DRIVERS as readonly string[]).includes(storageDriver.toLowerCase())) {
    errors.push(`STORAGE_DRIVER must be "s3" or "local" (received "${storageDriver}").`);
  }

  const isProdOrStaging = nodeEnv === 'production' || nodeEnv === 'staging';
  if (isProdOrStaging) {
    if (dbType.toLowerCase() === 'sqlite') {
      errors.push(`DB_TYPE="sqlite" is not allowed in ${nodeEnv}; configure PostgreSQL.`);
    }

    if (readStr(config, 'DB_SYNCHRONIZE').toLowerCase() === 'true') {
      errors.push(`DB_SYNCHRONIZE=true is forbidden in ${nodeEnv}; use migrations instead.`);
    }

    const dbUrl = readStr(config, 'DATABASE_URL');
    const dbHost = readStr(config, 'DB_HOST');
    const dbUser = readStr(config, 'DB_USER') || readStr(config, 'DB_USERNAME');
    const dbName = readStr(config, 'DB_NAME') || readStr(config, 'DB_DATABASE');
    if (!dbUrl && !(dbHost && dbUser && dbName)) {
      errors.push(
        `Database configuration is required in ${nodeEnv}: set DATABASE_URL or DB_HOST + DB_USER + DB_NAME.`,
      );
    }

    const accessSecret = readStr(config, 'JWT_ACCESS_SECRET');
    const refreshSecret = readStr(config, 'JWT_REFRESH_SECRET');
    if (accessSecret.length < 16 || isPlaceholderSecret(accessSecret)) {
      errors.push(
        `JWT_ACCESS_SECRET must be a strong non-placeholder secret (>= 16 chars) in ${nodeEnv}.`,
      );
    }
    if (refreshSecret.length < 16 || isPlaceholderSecret(refreshSecret)) {
      errors.push(
        `JWT_REFRESH_SECRET must be a strong non-placeholder secret (>= 16 chars) in ${nodeEnv}.`,
      );
    }
    if (accessSecret && refreshSecret && accessSecret === refreshSecret) {
      errors.push(
        `JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be distinct in ${nodeEnv}.`,
      );
    }

    const frontendUrl = readStr(config, 'FRONTEND_URL');
    if (!frontendUrl || !isValidHttpUrl(frontendUrl)) {
      errors.push(
        `FRONTEND_URL must be a valid http(s) URL in ${nodeEnv} (received "${frontendUrl || '<empty>'}").`,
      );
    }

    const corsOrigin = readStr(config, 'CORS_ORIGIN');
    const corsList = corsOrigin
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (corsList.length === 0 || corsList.includes('*')) {
      errors.push(
        `CORS_ORIGIN must list explicit allowed origin URLs (never empty or "*") in ${nodeEnv}.`,
      );
    } else {
      const invalidOrigins = corsList.filter((origin) => !isValidHttpUrl(origin));
      if (invalidOrigins.length > 0) {
        errors.push(
          `CORS_ORIGIN contains invalid origin URL(s): ${invalidOrigins.join(', ')}.`,
        );
      }
    }

    if (nodeEnv === 'production' && readStr(config, 'MAIL_DEV_MODE').toLowerCase() === 'true') {
      errors.push('MAIL_DEV_MODE=true is not allowed in production (risk of token leakage in logs).');
    }
  }

  if (errors.length > 0) {
    throw new Error(`[Environment Validation Failed]\n- ${errors.join('\n- ')}`);
  }

  return config;
}
