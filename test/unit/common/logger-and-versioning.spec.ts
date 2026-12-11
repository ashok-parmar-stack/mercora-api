import { Logger, VersioningType, VERSION_NEUTRAL } from '@nestjs/common';
import { MercoraLogger } from '../../../src/common/logger';
import { RequestContext } from '../../../src/common/context/request-context';
import { configureApp } from '../../../src/bootstrap/configure-app';

describe('MercoraLogger & Non-Breaking API Versioning', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('logs structured metadata with RequestContext requestId and redacts sensitive secrets', () => {
    const logSpy = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    const logger = new MercoraLogger('PaymentTelemetry');

    RequestContext.run({ requestId: 'req-trace-991' }, () => {
      logger.log('Checkout verified', {
        orderId: 'order_123',
        razorpayKeySecret: 'super-secret-value',
        password: 'plain-password',
      });
    });

    expect(logSpy).toHaveBeenCalledTimes(1);
    const printed = String(logSpy.mock.calls[0][0]);
    expect(printed).toContain('Checkout verified');
    expect(printed).toContain('req-trace-991');
    expect(printed).toContain('order_123');
    expect(printed).not.toContain('super-secret-value');
    expect(printed).not.toContain('plain-password');
  });

  it('sanitizes Error objects passed to logger.error', () => {
    const errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const logger = new MercoraLogger('ErrorBoundary');

    logger.error('Gateway failure', new Error('Razorpay timeout'), {
      token: 'secret-token-abc',
    });

    expect(errorSpy).toHaveBeenCalledTimes(1);
    const printed = String(errorSpy.mock.calls[0][0]);
    expect(printed).toContain('Gateway failure');
    expect(printed).toContain('Razorpay timeout');
    expect(printed).not.toContain('secret-token-abc');
  });

  it('enables non-breaking URI versioning (VERSION_NEUTRAL default) alongside /api prefix', () => {
    const mockApp: any = {
      getHttpAdapter: () => ({ getInstance: () => ({ disable: jest.fn() }) }),
      get: () => ({ get: () => '' }),
      use: jest.fn(),
      useGlobalPipes: jest.fn(),
      setGlobalPrefix: jest.fn(),
      enableVersioning: jest.fn(),
      enableCors: jest.fn(),
    };

    configureApp(mockApp);

    expect(mockApp.setGlobalPrefix).toHaveBeenCalledWith('api');
    expect(mockApp.enableVersioning).toHaveBeenCalledWith({
      type: VersioningType.URI,
      defaultVersion: VERSION_NEUTRAL,
    });
  });
});
