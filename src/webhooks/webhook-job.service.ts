import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { WebhookEvent, WebhookStatus } from './webhook-event.entity';
import { WebhookProcessorInterface } from './processors/webhook-processor.interface';

@Injectable()
export class WebhookJobService {
  private readonly logger = new Logger(WebhookJobService.name);
  private readonly processors: WebhookProcessorInterface[] = [];

  constructor(
    @InjectRepository(WebhookEvent)
    private readonly repo: Repository<WebhookEvent>,
  ) {}

  registerProcessor(processor: WebhookProcessorInterface): void {
    this.processors.push(processor);
  }

  @Cron(CronExpression.EVERY_30_SECONDS)
  async processNewEvents(): Promise<void> {
    const events = await this.repo.find({ where: { status: WebhookStatus.NEW } });

    for (const event of events) {
      const processor = this.processors.find((p) =>
        p.supports(event.entity, event.action),
      );

      if (!processor) {
        this.logger.warn(
          `No processor found for entity="${event.entity}" action="${event.action}" (event id: ${event.id})`,
        );
        continue; // leave as 'new', per spec
      }

      await this.repo.update(event.id, { status: WebhookStatus.PROCESSING });

      try {
        await processor.process(event);
        await this.repo.update(event.id, { status: WebhookStatus.FINISHED });
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        this.logger.error(
          `Processor failed for event ${event.id}: ${message}`,
        );
        await this.repo.update(event.id, {
          status: WebhookStatus.FAILED,
          log: message,
        });
      }
    }
  }
}
