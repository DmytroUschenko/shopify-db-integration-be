import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { WebhooksService } from './webhooks.service';
import { WebhookEvent, WebhookEntity, WebhookAction, WebhookStatus } from './webhook-event.entity';
import { ShopsService } from '../shops/shops.service';

type MockRepository = jest.Mocked<Pick<Repository<WebhookEvent>, 'findOne' | 'create' | 'save'>>;

function makeMockRepo(): MockRepository {
  return {
    findOne: jest.fn(),
    create: jest.fn(),
    save: jest.fn(),
  };
}

function mockEvent(overrides: Partial<WebhookEvent> = {}): WebhookEvent {
  return {
    id: 'uuid-1',
    shopDomain: 'test.myshopify.com',
    topic: 'orders/create',
    payload: {},
    shopifyWebhookId: 'whid-1',
    shopifyId: null,
    entity: WebhookEntity.ORDER,
    action: WebhookAction.CREATE,
    status: WebhookStatus.NEW,
    log: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  } as WebhookEvent;
}

describe('WebhooksService', () => {
  let service: WebhooksService;
  let repo: MockRepository;
  let shopsService: jest.Mocked<Pick<ShopsService, 'deactivate'>>;

  beforeEach(async () => {
    repo = makeMockRepo();
    shopsService = { deactivate: jest.fn().mockResolvedValue(undefined) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        WebhooksService,
        {
          provide: getRepositoryToken(WebhookEvent),
          useValue: repo,
        },
        {
          provide: ShopsService,
          useValue: shopsService,
        },
      ],
    }).compile();

    service = module.get(WebhooksService);
  });

  afterEach(() => jest.clearAllMocks());

  describe('saveEvent', () => {
    it('should create and save an event with status NEW', async () => {
      const saved = mockEvent();

      repo.findOne.mockResolvedValue(null);
      repo.create.mockReturnValue(saved);
      repo.save.mockResolvedValue(saved);

      const result = await service.saveEvent('test.myshopify.com', 'orders/create', {}, 'whid-1', null);

      expect(repo.findOne).toHaveBeenCalledWith({ where: { shopifyWebhookId: 'whid-1' } });
      expect(repo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          shopDomain: 'test.myshopify.com',
          topic: 'orders/create',
          shopifyWebhookId: 'whid-1',
          status: WebhookStatus.NEW,
          entity: WebhookEntity.ORDER,
          action: WebhookAction.CREATE,
        }),
      );
      expect(repo.save).toHaveBeenCalledWith(saved);
      expect(result).toBe(saved);
    });

    it('should return existing event and skip save on duplicate shopifyWebhookId', async () => {
      const existing = mockEvent();

      repo.findOne.mockResolvedValue(existing);

      const result = await service.saveEvent('test.myshopify.com', 'orders/create', {}, 'whid-1', null);

      expect(repo.create).not.toHaveBeenCalled();
      expect(repo.save).not.toHaveBeenCalled();
      expect(result).toBe(existing);
    });

    it('should save event with fallback entity/action for unknown topic', async () => {
      const saved = mockEvent({ topic: 'products/create' });

      repo.findOne.mockResolvedValue(null);
      repo.create.mockReturnValue(saved);
      repo.save.mockResolvedValue(saved);

      const result = await service.saveEvent('test.myshopify.com', 'products/create', {}, 'whid-2', null);

      expect(repo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          topic: 'products/create',
          entity: WebhookEntity.ORDER,  // fallback
          action: WebhookAction.CREATE, // fallback
          status: WebhookStatus.NEW,
        }),
      );
      expect(result).toBe(saved);
    });

    it('should return null and not throw when repository save throws', async () => {
      repo.findOne.mockResolvedValue(null);
      repo.create.mockReturnValue(mockEvent());
      repo.save.mockRejectedValue(new Error('DB error'));

      const result = await service.saveEvent('test.myshopify.com', 'orders/create', {}, 'whid-3', null);

      expect(result).toBeNull();
    });

    it('should return null and not throw when repository findOne throws', async () => {
      repo.findOne.mockRejectedValue(new Error('DB connection error'));

      const result = await service.saveEvent('test.myshopify.com', 'orders/create', {}, 'whid-4', null);

      expect(result).toBeNull();
    });
  });

  describe('handleAppUninstalled', () => {
    it('should call ShopsService.deactivate with correct shopDomain', async () => {
      await service.handleAppUninstalled('test.myshopify.com');

      expect(shopsService.deactivate).toHaveBeenCalledWith('test.myshopify.com');
    });
  });
});
