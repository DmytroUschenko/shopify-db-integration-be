import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { ConfigModule } from '@nestjs/config';
import * as request from 'supertest';

import { WebhooksController } from '../src/webhooks/webhooks.controller';
import { WebhooksService } from '../src/webhooks/webhooks.service';
import { ShopifyHmacGuard } from '../src/auth/guards/shopify-hmac.guard';
import {
  WebhookEntity,
  WebhookAction,
  WebhookStatus,
} from '../src/webhooks/webhook-event.entity';
import { makeWebhookHeaders, signHmac } from './helpers/hmac.helper';

const TEST_SECRET = 'test-secret';
const SHOP_DOMAIN = 'test.myshopify.com';

function fakeWebhookEvent(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: 'event-uuid-1',
    shopDomain: SHOP_DOMAIN,
    topic: 'orders/create',
    entity: WebhookEntity.ORDER,
    action: WebhookAction.CREATE,
    status: WebhookStatus.NEW,
    shopifyWebhookId: 'wh-id-1',
    shopifyId: null,
    payload: {},
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

describe('Webhooks endpoints (e2e)', () => {
  let app: INestApplication;
  let mockWebhooksService: {
    saveEvent: jest.Mock;
    handleAppUninstalled: jest.Mock;
  };

  beforeAll(async () => {
    process.env.SHOPIFY_API_SECRET = TEST_SECRET;

    mockWebhooksService = {
      saveEvent: jest.fn().mockResolvedValue(fakeWebhookEvent()),
      handleAppUninstalled: jest.fn().mockResolvedValue(undefined),
    };

    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ ignoreEnvFile: true, isGlobal: true }),
      ],
      controllers: [WebhooksController],
      providers: [
        { provide: WebhooksService, useValue: mockWebhooksService },
        ShopifyHmacGuard,
      ],
    }).compile();

    app = moduleRef.createNestApplication({ rawBody: true });
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }),
    );
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    mockWebhooksService.saveEvent.mockReset();
    mockWebhooksService.handleAppUninstalled.mockReset();
    mockWebhooksService.saveEvent.mockResolvedValue(fakeWebhookEvent());
    mockWebhooksService.handleAppUninstalled.mockResolvedValue(undefined);
  });

  // ---------------------------------------------------------------------------
  // POST /webhooks/orders
  // ---------------------------------------------------------------------------
  describe('POST /webhooks/orders', () => {
    it('should accept a valid HMAC-signed webhook and return { received: true } with HTTP 200', async () => {
      const body = JSON.stringify({ id: 12345, email: 'buyer@example.com' });
      const webhookId = 'order-wh-001';
      const headers = makeWebhookHeaders(body, TEST_SECRET, SHOP_DOMAIN, 'orders/create', webhookId);

      await request(app.getHttpServer())
        .post('/webhooks/orders')
        .set(headers)
        .send(body)
        .expect(200)
        .expect({ received: true });

      expect(mockWebhooksService.saveEvent).toHaveBeenCalledTimes(1);
      expect(mockWebhooksService.saveEvent).toHaveBeenCalledWith(
        SHOP_DOMAIN,
        'orders/create',
        expect.objectContaining({ id: 12345 }),
        webhookId,
        BigInt('12345'),
      );
    });

    it('should return 401 when HMAC signature is invalid', async () => {
      const body = JSON.stringify({ id: 12345 });
      const webhookId = 'order-wh-002';

      await request(app.getHttpServer())
        .post('/webhooks/orders')
        .set({
          'x-shopify-hmac-sha256': signHmac(body, 'wrong-secret'),
          'x-shopify-shop-domain': SHOP_DOMAIN,
          'x-shopify-topic': 'orders/create',
          'x-shopify-webhook-id': webhookId,
          'content-type': 'application/json',
        })
        .send(body)
        .expect(401);

      expect(mockWebhooksService.saveEvent).not.toHaveBeenCalled();
    });

    it('should return 401 when HMAC header is missing', async () => {
      const body = JSON.stringify({ id: 12345 });

      await request(app.getHttpServer())
        .post('/webhooks/orders')
        .set({
          'x-shopify-shop-domain': SHOP_DOMAIN,
          'x-shopify-topic': 'orders/create',
          'x-shopify-webhook-id': 'order-wh-003',
          'content-type': 'application/json',
        })
        .send(body)
        .expect(401);

      expect(mockWebhooksService.saveEvent).not.toHaveBeenCalled();
    });

    it('should return 401 when X-Shopify-Shop-Domain header is missing', async () => {
      const body = JSON.stringify({ id: 12345 });
      const webhookId = 'order-wh-004';

      await request(app.getHttpServer())
        .post('/webhooks/orders')
        .set({
          'x-shopify-hmac-sha256': signHmac(body, TEST_SECRET),
          'x-shopify-topic': 'orders/create',
          'x-shopify-webhook-id': webhookId,
          'content-type': 'application/json',
        })
        .send(body)
        .expect(401);
    });
  });

  // ---------------------------------------------------------------------------
  // POST /webhooks/customers
  // ---------------------------------------------------------------------------
  describe('POST /webhooks/customers', () => {
    it('should accept a valid HMAC-signed webhook and return { received: true } with HTTP 200', async () => {
      const body = JSON.stringify({ id: 67890, email: 'customer@example.com' });
      const webhookId = 'customer-wh-001';
      const headers = makeWebhookHeaders(body, TEST_SECRET, SHOP_DOMAIN, 'customers/create', webhookId);

      await request(app.getHttpServer())
        .post('/webhooks/customers')
        .set(headers)
        .send(body)
        .expect(200)
        .expect({ received: true });

      expect(mockWebhooksService.saveEvent).toHaveBeenCalledTimes(1);
      expect(mockWebhooksService.saveEvent).toHaveBeenCalledWith(
        SHOP_DOMAIN,
        'customers/create',
        expect.objectContaining({ id: 67890 }),
        webhookId,
        BigInt('67890'),
      );
    });

    it('should return 401 when HMAC signature is invalid', async () => {
      const body = JSON.stringify({ id: 67890 });
      const webhookId = 'customer-wh-002';

      await request(app.getHttpServer())
        .post('/webhooks/customers')
        .set({
          'x-shopify-hmac-sha256': signHmac(body, 'wrong-secret'),
          'x-shopify-shop-domain': SHOP_DOMAIN,
          'x-shopify-topic': 'customers/create',
          'x-shopify-webhook-id': webhookId,
          'content-type': 'application/json',
        })
        .send(body)
        .expect(401);

      expect(mockWebhooksService.saveEvent).not.toHaveBeenCalled();
    });
  });

  // ---------------------------------------------------------------------------
  // POST /webhooks/app/uninstalled
  // ---------------------------------------------------------------------------
  describe('POST /webhooks/app/uninstalled', () => {
    it('should return { received: true } with HTTP 200 and call handleAppUninstalled', async () => {
      const body = JSON.stringify({ id: 99999 });
      const webhookId = 'uninstall-wh-001';
      const headers = makeWebhookHeaders(body, TEST_SECRET, SHOP_DOMAIN, 'app/uninstalled', webhookId);

      await request(app.getHttpServer())
        .post('/webhooks/app/uninstalled')
        .set(headers)
        .send(body)
        .expect(200)
        .expect({ received: true });

      expect(mockWebhooksService.saveEvent).toHaveBeenCalledTimes(1);
      expect(mockWebhooksService.handleAppUninstalled).toHaveBeenCalledTimes(1);
      expect(mockWebhooksService.handleAppUninstalled).toHaveBeenCalledWith(SHOP_DOMAIN);
    });

    it('should still return 200 when handleAppUninstalled throws (controller swallows the error)', async () => {
      mockWebhooksService.handleAppUninstalled.mockRejectedValue(
        new Error('DB connection lost'),
      );

      const body = JSON.stringify({ id: 99999 });
      const webhookId = 'uninstall-wh-002';
      const headers = makeWebhookHeaders(body, TEST_SECRET, SHOP_DOMAIN, 'app/uninstalled', webhookId);

      // The controller has a try/catch around handleAppUninstalled and always returns 200
      await request(app.getHttpServer())
        .post('/webhooks/app/uninstalled')
        .set(headers)
        .send(body)
        .expect(200)
        .expect({ received: true });

      expect(mockWebhooksService.saveEvent).toHaveBeenCalledTimes(1);
      expect(mockWebhooksService.handleAppUninstalled).toHaveBeenCalledTimes(1);
    });

    it('should return 401 when HMAC signature is invalid', async () => {
      const body = JSON.stringify({ id: 99999 });
      const webhookId = 'uninstall-wh-003';

      await request(app.getHttpServer())
        .post('/webhooks/app/uninstalled')
        .set({
          'x-shopify-hmac-sha256': signHmac(body, 'wrong-secret'),
          'x-shopify-shop-domain': SHOP_DOMAIN,
          'x-shopify-topic': 'app/uninstalled',
          'x-shopify-webhook-id': webhookId,
          'content-type': 'application/json',
        })
        .send(body)
        .expect(401);

      expect(mockWebhooksService.saveEvent).not.toHaveBeenCalled();
      expect(mockWebhooksService.handleAppUninstalled).not.toHaveBeenCalled();
    });
  });

  // ---------------------------------------------------------------------------
  // Duplicate webhook deduplication (controller-level behaviour)
  // ---------------------------------------------------------------------------
  describe('duplicate webhook', () => {
    it('should return 200 on both the first and second delivery of the same webhook ID', async () => {
      // Deduplication logic lives inside WebhooksService.saveEvent.
      // The service (mocked here) handles the duplicate check internally —
      // on a duplicate it returns the existing event rather than inserting again.
      // The controller always returns 200 regardless, so both requests succeed.
      mockWebhooksService.saveEvent
        .mockResolvedValueOnce(fakeWebhookEvent({ shopifyWebhookId: 'dup-wh-001' }))
        .mockResolvedValueOnce(fakeWebhookEvent({ shopifyWebhookId: 'dup-wh-001' })); // returns existing

      const body = JSON.stringify({ id: 11111 });
      const webhookId = 'dup-wh-001';
      const headers = makeWebhookHeaders(body, TEST_SECRET, SHOP_DOMAIN, 'orders/create', webhookId);

      await request(app.getHttpServer())
        .post('/webhooks/orders')
        .set(headers)
        .send(body)
        .expect(200)
        .expect({ received: true });

      await request(app.getHttpServer())
        .post('/webhooks/orders')
        .set(headers)
        .send(body)
        .expect(200)
        .expect({ received: true });

      expect(mockWebhooksService.saveEvent).toHaveBeenCalledTimes(2);
    });
  });

  // ---------------------------------------------------------------------------
  // DB failure resilience
  // ---------------------------------------------------------------------------
  describe('DB failure resilience', () => {
    it('should return 200 even when saveEvent returns null (service swallowed the DB error internally)', async () => {
      // WebhooksService.saveEvent catches DB errors internally and returns null.
      // The controller does not have a try/catch around saveEvent, so this tests
      // the real-world path: the service recovers and returns null, the controller
      // still responds 200.
      mockWebhooksService.saveEvent.mockResolvedValue(null);

      const body = JSON.stringify({ id: 22222 });
      const webhookId = 'db-fail-wh-001';
      const headers = makeWebhookHeaders(body, TEST_SECRET, SHOP_DOMAIN, 'orders/create', webhookId);

      await request(app.getHttpServer())
        .post('/webhooks/orders')
        .set(headers)
        .send(body)
        .expect(200)
        .expect({ received: true });

      expect(mockWebhooksService.saveEvent).toHaveBeenCalledTimes(1);
    });

    it('should return 200 for customers endpoint when saveEvent returns null', async () => {
      mockWebhooksService.saveEvent.mockResolvedValue(null);

      const body = JSON.stringify({ id: 33333 });
      const webhookId = 'db-fail-wh-002';
      const headers = makeWebhookHeaders(body, TEST_SECRET, SHOP_DOMAIN, 'customers/updated', webhookId);

      await request(app.getHttpServer())
        .post('/webhooks/customers')
        .set(headers)
        .send(body)
        .expect(200)
        .expect({ received: true });
    });
  });
});
