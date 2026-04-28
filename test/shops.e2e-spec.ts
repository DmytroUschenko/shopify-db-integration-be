import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { ConfigModule } from '@nestjs/config';
import * as request from 'supertest';

import { ShopsController } from '../src/shops/shops.controller';
import { ShopsService } from '../src/shops/shops.service';
import { ShopifyHmacGuard } from '../src/auth/guards/shopify-hmac.guard';
import { signHmac, makeShopRegistrationHeaders } from './helpers/hmac.helper';

const TEST_SECRET = 'test-secret';

const FAKE_SHOP = {
  id: 'uuid-1',
  shopDomain: 'test.myshopify.com',
  accessToken: 'shpat_test',
  scope: 'read_orders',
  isActive: true,
  createdAt: new Date(),
  updatedAt: new Date(),
};

describe('POST /shops (e2e)', () => {
  let app: INestApplication;
  let mockShopsService: { registerShop: jest.Mock };

  beforeAll(async () => {
    process.env.SHOPIFY_API_SECRET = TEST_SECRET;

    mockShopsService = {
      registerShop: jest.fn().mockResolvedValue(FAKE_SHOP),
    };

    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ ignoreEnvFile: true, isGlobal: true }),
      ],
      controllers: [ShopsController],
      providers: [
        { provide: ShopsService, useValue: mockShopsService },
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
    mockShopsService.registerShop.mockReset();
    mockShopsService.registerShop.mockResolvedValue(FAKE_SHOP);
  });

  describe('happy path', () => {
    it('should register a shop and return { registered: true } with HTTP 200', async () => {
      const body = JSON.stringify({
        shopDomain: 'test.myshopify.com',
        accessToken: 'shpat_test',
        scope: 'read_orders',
      });

      await request(app.getHttpServer())
        .post('/shops')
        .set(makeShopRegistrationHeaders(body, TEST_SECRET))
        .send(body)
        .expect(200)
        .expect({ registered: true });

      expect(mockShopsService.registerShop).toHaveBeenCalledTimes(1);
      expect(mockShopsService.registerShop).toHaveBeenCalledWith(
        'test.myshopify.com',
        'shpat_test',
        'read_orders',
      );
    });
  });

  describe('authentication', () => {
    it('should return 401 when HMAC signature is invalid', async () => {
      const body = JSON.stringify({
        shopDomain: 'test.myshopify.com',
        accessToken: 'shpat_test',
        scope: 'read_orders',
      });

      await request(app.getHttpServer())
        .post('/shops')
        .set({
          'x-request-hmac': signHmac(body, 'wrong-secret'),
          'content-type': 'application/json',
        })
        .send(body)
        .expect(401);

      expect(mockShopsService.registerShop).not.toHaveBeenCalled();
    });

    it('should return 401 when HMAC header is missing', async () => {
      const body = JSON.stringify({
        shopDomain: 'test.myshopify.com',
        accessToken: 'shpat_test',
        scope: 'read_orders',
      });

      await request(app.getHttpServer())
        .post('/shops')
        .set('content-type', 'application/json')
        .send(body)
        .expect(401);

      expect(mockShopsService.registerShop).not.toHaveBeenCalled();
    });
  });

  describe('validation', () => {
    it('should return 400 when accessToken is missing', async () => {
      // shopDomain present → guard passes; missing accessToken → ValidationPipe rejects
      const body = JSON.stringify({
        shopDomain: 'test.myshopify.com',
        scope: 'read_orders',
      });

      await request(app.getHttpServer())
        .post('/shops')
        .set(makeShopRegistrationHeaders(body, TEST_SECRET))
        .send(body)
        .expect(400);

      expect(mockShopsService.registerShop).not.toHaveBeenCalled();
    });

    it('should return 401 when shopDomain is missing (guard rejects before ValidationPipe)', async () => {
      // The guard reads shopDomain from the body for shop registration.
      // Missing shopDomain causes the guard itself to throw 401.
      const body = JSON.stringify({
        accessToken: 'shpat_test',
        scope: 'read_orders',
      });

      await request(app.getHttpServer())
        .post('/shops')
        .set(makeShopRegistrationHeaders(body, TEST_SECRET))
        .send(body)
        .expect(401);

      expect(mockShopsService.registerShop).not.toHaveBeenCalled();
    });

    it('should return 400 when scope is missing', async () => {
      const body = JSON.stringify({
        shopDomain: 'test.myshopify.com',
        accessToken: 'shpat_test',
      });

      await request(app.getHttpServer())
        .post('/shops')
        .set(makeShopRegistrationHeaders(body, TEST_SECRET))
        .send(body)
        .expect(400);

      expect(mockShopsService.registerShop).not.toHaveBeenCalled();
    });

    it('should return 400 when unknown extra fields are included', async () => {
      const body = JSON.stringify({
        shopDomain: 'test.myshopify.com',
        accessToken: 'shpat_test',
        scope: 'read_orders',
        unknownField: 'should-be-rejected',
      });

      await request(app.getHttpServer())
        .post('/shops')
        .set(makeShopRegistrationHeaders(body, TEST_SECRET))
        .send(body)
        .expect(400);
    });
  });

  describe('idempotency', () => {
    it('should return 200 on re-registration of the same shop', async () => {
      const body = JSON.stringify({
        shopDomain: 'test.myshopify.com',
        accessToken: 'shpat_renewed',
        scope: 'read_orders,write_orders',
      });
      const headers = makeShopRegistrationHeaders(body, TEST_SECRET);

      await request(app.getHttpServer())
        .post('/shops')
        .set(headers)
        .send(body)
        .expect(200)
        .expect({ registered: true });

      await request(app.getHttpServer())
        .post('/shops')
        .set(headers)
        .send(body)
        .expect(200)
        .expect({ registered: true });

      expect(mockShopsService.registerShop).toHaveBeenCalledTimes(2);
      expect(mockShopsService.registerShop).toHaveBeenCalledWith(
        'test.myshopify.com',
        'shpat_renewed',
        'read_orders,write_orders',
      );
    });
  });
});
