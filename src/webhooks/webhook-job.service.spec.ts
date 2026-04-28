import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { WebhookJobService } from './webhook-job.service';
import { WebhookEvent, WebhookEntity, WebhookAction, WebhookStatus } from './webhook-event.entity';
import { WebhookProcessorInterface } from './processors/webhook-processor.interface';

type MockRepository = jest.Mocked<Pick<Repository<WebhookEvent>, 'find' | 'update'>>;

function makeMockRepo(): MockRepository {
  return {
    find: jest.fn(),
    update: jest.fn(),
  };
}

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

function makeProcessor(supportsResult: boolean): jest.Mocked<WebhookProcessorInterface> {
  return {
    supports: jest.fn().mockReturnValue(supportsResult),
    process: jest.fn().mockResolvedValue(undefined),
  };
}

describe('WebhookJobService', () => {
  let service: WebhookJobService;
  let repo: MockRepository;
  let processors: jest.Mocked<WebhookProcessorInterface>[];

  async function buildModule(processorList: WebhookProcessorInterface[]): Promise<void> {
    processors = processorList as jest.Mocked<WebhookProcessorInterface>[];
    repo = makeMockRepo();
    (repo.update as jest.Mock).mockResolvedValue({});

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        WebhookJobService,
        {
          provide: getRepositoryToken(WebhookEvent),
          useValue: repo,
        },
      ],
    }).compile();

    service = module.get(WebhookJobService);
    processorList.forEach((p) => service.registerProcessor(p));
  }

  afterEach(() => jest.clearAllMocks());

  it('should do nothing when there are no new events', async () => {
    await buildModule([makeProcessor(false)]);
    repo.find.mockResolvedValue([]);

    await service.processNewEvents();

    expect(processors[0].process).not.toHaveBeenCalled();
    expect(repo.update).not.toHaveBeenCalled();
  });

  it('should update status to processing → finished when processor handles event', async () => {
    const processor = makeProcessor(true);
    await buildModule([processor]);

    const event = makeEvent({ id: 'uuid-order' });
    repo.find.mockResolvedValue([event]);

    await service.processNewEvents();

    expect(processor.supports).toHaveBeenCalledWith(event.entity, event.action);
    expect(repo.update).toHaveBeenNthCalledWith(1, event.id, { status: WebhookStatus.PROCESSING });
    expect(processor.process).toHaveBeenCalledWith(event);
    expect(repo.update).toHaveBeenNthCalledWith(2, event.id, { status: WebhookStatus.FINISHED });
  });

  it('should leave event as NEW and not call process() when no processor matches', async () => {
    const processor = makeProcessor(false);
    await buildModule([processor]);

    const event = makeEvent({ id: 'uuid-nomatch' });
    repo.find.mockResolvedValue([event]);

    await service.processNewEvents();

    expect(processor.process).not.toHaveBeenCalled();
    expect(repo.update).not.toHaveBeenCalled();
  });

  it('should update status to failed with error message when processor throws', async () => {
    const processor = makeProcessor(true);
    processor.process.mockRejectedValue(new Error('processing boom'));
    await buildModule([processor]);

    const event = makeEvent({ id: 'uuid-fail' });
    repo.find.mockResolvedValue([event]);

    await service.processNewEvents();

    expect(repo.update).toHaveBeenNthCalledWith(1, event.id, { status: WebhookStatus.PROCESSING });
    expect(repo.update).toHaveBeenNthCalledWith(2, event.id, { status: WebhookStatus.FAILED, log: 'processing boom' });
  });

  it('should process multiple events independently and update each status', async () => {
    const orderProcessor = makeProcessor(false);
    const customerProcessor = makeProcessor(false);

    // orderProcessor only matches ORDER events; customerProcessor only matches CUSTOMER events
    (orderProcessor.supports as jest.Mock).mockImplementation(
      (entity: string) => entity === WebhookEntity.ORDER,
    );
    (customerProcessor.supports as jest.Mock).mockImplementation(
      (entity: string) => entity === WebhookEntity.CUSTOMER,
    );

    await buildModule([orderProcessor, customerProcessor]);

    const orderEvent = makeEvent({ id: 'uuid-o', entity: WebhookEntity.ORDER, action: WebhookAction.CREATE });
    const customerEvent = makeEvent({ id: 'uuid-c', entity: WebhookEntity.CUSTOMER, action: WebhookAction.UPDATE });
    repo.find.mockResolvedValue([orderEvent, customerEvent]);

    await service.processNewEvents();

    expect(orderProcessor.process).toHaveBeenCalledWith(orderEvent);
    expect(customerProcessor.process).toHaveBeenCalledWith(customerEvent);

    // Each event gets PROCESSING then FINISHED
    expect(repo.update).toHaveBeenCalledWith(orderEvent.id, { status: WebhookStatus.PROCESSING });
    expect(repo.update).toHaveBeenCalledWith(orderEvent.id, { status: WebhookStatus.FINISHED });
    expect(repo.update).toHaveBeenCalledWith(customerEvent.id, { status: WebhookStatus.PROCESSING });
    expect(repo.update).toHaveBeenCalledWith(customerEvent.id, { status: WebhookStatus.FINISHED });
  });
});
