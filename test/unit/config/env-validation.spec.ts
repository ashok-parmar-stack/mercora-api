import { ConfigService } from '@nestjs/config';
import { INestApplication } from '@nestjs/common';
import configuration from '../../../src/config/configuration';
import { validateEnv, isPlaceholderSecret } from '../../../src/config/env.validation';
import { configureApp } from '../../../src/bootstrap/configure-app';
import { MailerService } from '../../../src/modules/email/services/mailer.service';
import { StorageService } from '../../../src/modules/storage/storage.service';

describe('Environment & Security Configuration (Phase 1)', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  const validProdEnv: Record<string, unknown> = {
    NODE_ENV: 'production',
    PORT: '5001',
    DB_TYPE: 'postgres',
    DATABASE_URL: 'postgresql://user:pass@db.example.com:5432/mercora?sslmode=require',
    DB_SYNCHRONIZE: 'false',
    JWT_ACCESS_SECRET: 'prod_access_secret_9a8f7e6d5c4b3a2918273645',
    JWT_REFRESH_SECRET: 'prod_refresh_secret_1f2e3d4c5b6a798877665544',
    FRONTEND_URL: 'https://app.mercora.example.com',
    CORS_ORIGIN: 'https://app.mercora.example.com,https://admin.mercora.example.com',
    MAIL_DEV_MODE: 'false',
    SWAGGER_ENABLED: 'false',
  };

  describe('validateEnv', () => {
    it('allows minimal development and test environments', () => {
      expect(() => validateEnv({ NODE_ENV: 'development', PORT: '5001' })).not.toThrow();
      expect(() => validateEnv({ NODE_ENV: 'test' })).not.toThrow();
    });

    it('rejects invalid NODE_ENV, PORT, and DB_TYPE values', () => {
      expect(() => validateEnv({ NODE_ENV: 'qa' })).toThrow(/NODE_ENV/);
      expect(() => validateEnv({ PORT: '99999' })).toThrow(/PORT/);
      expect(() => validateEnv({ DB_TYPE: 'mysql' })).toThrow(/DB_TYPE/);
    });

    it('accepts a strictly configured production environment', () => {
      expect(() => validateEnv({ ...validProdEnv })).not.toThrow();
    });

    it('rejects wildcard CORS, DB_SYNCHRONIZE=true, sqlite, MAIL_DEV_MODE=true, and placeholder/matching secrets in production', () => {
      expect(() =>
        validateEnv({ ...validProdEnv, CORS_ORIGIN: '*' }),
      ).toThrow(/CORS_ORIGIN/);

      expect(() =>
        validateEnv({ ...validProdEnv, CORS_ORIGIN: '' }),
      ).toThrow(/CORS_ORIGIN/);

      expect(() =>
        validateEnv({ ...validProdEnv, DB_SYNCHRONIZE: 'true' }),
      ).toThrow(/DB_SYNCHRONIZE/);

      expect(() =>
        validateEnv({ ...validProdEnv, DB_TYPE: 'sqlite' }),
      ).toThrow(/sqlite/);

      expect(() =>
        validateEnv({ ...validProdEnv, MAIL_DEV_MODE: 'true' }),
      ).toThrow(/MAIL_DEV_MODE/);

      expect(() =>
        validateEnv({ ...validProdEnv, JWT_ACCESS_SECRET: 'change-me-use-at-least-32-random-characters' }),
      ).toThrow(/JWT_ACCESS_SECRET/);

      expect(() =>
        validateEnv({
          ...validProdEnv,
          JWT_REFRESH_SECRET: validProdEnv.JWT_ACCESS_SECRET,
        }),
      ).toThrow(/distinct/);

      expect(() =>
        validateEnv({ ...validProdEnv, FRONTEND_URL: 'not-a-url' }),
      ).toThrow(/FRONTEND_URL/);
    });

    it('detects common placeholder secrets', () => {
      expect(isPlaceholderSecret('change-me-secret')).toBe(true);
      expect(isPlaceholderSecret('mercora_dev_jwt_secret')).toBe(true);
      expect(isPlaceholderSecret('replace_with_real_secret')).toBe(true);
      expect(isPlaceholderSecret('9f8e7d6c5b4a39281726354455667788')).toBe(false);
    });
  });

  describe('configuration() production defaults', () => {
    it('disables swagger, synchronize, mail.devMode, and localhost frontend fallback in production', () => {
      process.env.NODE_ENV = 'production';
      process.env.JWT_ACCESS_SECRET = 'prod_access_secret_9a8f7e6d5c4b3a2918273645';
      process.env.JWT_REFRESH_SECRET = 'prod_refresh_secret_1f2e3d4c5b6a798877665544';
      delete process.env.SWAGGER_ENABLED;
      delete process.env.MAIL_DEV_MODE;
      delete process.env.FRONTEND_URL;
      process.env.DB_SYNCHRONIZE = 'true';

      const cfg = configuration();
      expect(cfg.port).toBe(5001);
      expect(cfg.database.synchronize).toBe(false);
      expect(cfg.swagger.enabled).toBe(false);
      expect(cfg.mail.devMode).toBe(false);
      expect(cfg.auth.frontendUrl).toBe('');
    });
  });

  describe('configureApp() CORS safety', () => {
    it('throws in production when corsOrigin is wildcard "*"', () => {
      const fakeExpress = {
        disable: jest.fn(),
        set: jest.fn(),
        use: jest.fn(),
      };
      const fakeApp = {
        getHttpAdapter: () => ({ getInstance: () => fakeExpress }),
        get: (token: unknown) => {
          if (token === ConfigService) {
            return {
              get: (key: string) => {
                if (key === 'nodeEnv') return 'production';
                if (key === 'corsOrigin') return '*';
                if (key === 'swagger.enabled') return false;
                return undefined;
              },
            };
          }
          return undefined;
        },
        useGlobalPipes: jest.fn(),
        setGlobalPrefix: jest.fn(),
        enableCors: jest.fn(),
      } as unknown as INestApplication;

      expect(() => configureApp(fakeApp)).toThrow(/CORS_ORIGIN/);
      expect(fakeExpress.set).toHaveBeenCalledWith('trust proxy', 1);
    });
  });

  describe('MailerService & StorageService hardening', () => {
    it('does not log dev email preview links in production', async () => {
      const configMock = {
        get: (key: string) => {
          if (key === 'mail') {
            return {
              host: 'smtp.ethereal.email',
              port: 587,
              user: '',
              pass: '',
              from: 'Mercora <no-reply@mercora.com>',
              secure: false,
              devMode: true,
            };
          }
          if (key === 'nodeEnv') return 'production';
          return undefined;
        },
      } as unknown as ConfigService;

      const mailer = new MailerService(configMock);
      const previewSpy = jest.spyOn(mailer as unknown as { logDevEmailPreview: () => void }, 'logDevEmailPreview');

      await mailer.sendMail('user@example.com', 'Reset', '<a href="https://app.example.com?token=abc">Reset</a>');
      expect(previewSpy).not.toHaveBeenCalled();
    });

    it('reads nested storage config and uses random hex object keys', () => {
      const configMock = {
        get: (key: string) => {
          if (key === 'storage') {
            return {
              bucketName: 'mercora-prod-assets',
              endpointUrl: 'https://storage.example.com',
              region: 'us-east-2',
              accessKeyId: '',
              secretAccessKey: '',
              forcePathStyle: true,
            };
          }
          return undefined;
        },
      } as unknown as ConfigService;

      const storage = new StorageService(configMock);
      storage.onModuleInit();

      expect(storage.buildPublicUrl('logos/acme.png')).toBe(
        'https://storage.example.com/mercora-prod-assets/logos/acme.png',
      );
      expect(storage.generateKey('logos', 'acme.png')).toMatch(/^logos\/\d+-[0-9a-f]{12}\.png$/);
    });
  });
});
