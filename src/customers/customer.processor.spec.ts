import { CustomerProcessor } from './customer.processor';
import { WebhookEvent, WebhookEntity, WebhookAction, WebhookStatus } from '../webhooks/webhook-event.entity';

function makeEvent(overrides: Partial<WebhookEvent> = {}): WebhookEvent {
  return {
    id: 'uuid-1',
    shopDomain: 'test.myshopify.com',
    topic: 'customers/create',
    payload: {},
    shopifyWebhookId: 'whid-1',
    shopifyId: null,
    entity: WebhookEntity.CUSTOMER,
    action: WebhookAction.CREATE,
    status: WebhookStatus.NEW,
    log: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  } as WebhookEvent;
}

describe('CustomerProcessor', () => {
  let processor: CustomerProcessor;

  beforeEach(() => {
    processor = new CustomerProcessor();
  });

  afterEach(() => jest.clearAllMocks());

  describe('supports()', () => {
    it('should return true for entity=customer, action=create', () => {
      expect(processor.supports('customer', 'create')).toBe(true);
    });

    it('should return true for entity=customer, action=update', () => {
      expect(processor.supports('customer', 'update')).toBe(true);
    });

    it('should return false for entity=order, action=create', () => {
      expect(processor.supports('order', 'create')).toBe(false);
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
