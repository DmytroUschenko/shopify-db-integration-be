import { OrderProcessor } from './order.processor';
import { WebhookEvent, WebhookEntity, WebhookAction, WebhookStatus } from '../webhooks/webhook-event.entity';

function makeEvent(overrides: Partial<WebhookEvent> = {}): WebhookEvent {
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

describe('OrderProcessor', () => {
  let processor: OrderProcessor;

  beforeEach(() => {
    processor = new OrderProcessor();
  });

  afterEach(() => jest.clearAllMocks());

  describe('supports()', () => {
    it('should return true for entity=order, action=create', () => {
      expect(processor.supports('order', 'create')).toBe(true);
    });

    it('should return true for entity=order, action=update', () => {
      expect(processor.supports('order', 'update')).toBe(true);
    });

    it('should return false for entity=customer, action=create', () => {
      expect(processor.supports('customer', 'create')).toBe(false);
    });

    it('should return false for unknown entity/action', () => {
      expect(processor.supports('product', 'delete')).toBe(false);
    });
  });

  describe('process()', () => {
    it('should resolve without error', async () => {
      const event = makeEvent();
      await expect(processor.process(event)).resolves.toBeUndefined();
    });
  });
});
