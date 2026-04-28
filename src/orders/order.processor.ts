import { Injectable, Logger } from '@nestjs/common';
import { WebhookProcessorInterface } from '../webhooks/processors/webhook-processor.interface';
import { WebhookEvent } from '../webhooks/webhook-event.entity';

@Injectable()
export class OrderProcessor implements WebhookProcessorInterface {
  private readonly logger = new Logger(OrderProcessor.name);

  supports(entity: string, action: string): boolean {
    return (
      entity === 'order' &&
      (action === 'create' || action === 'update')
    );
  }

  async process(event: WebhookEvent): Promise<void> {
    // Business logic TBD — stub for now
    this.logger.log(
      `Processing order event: id=${event.id} shopifyId=${event.shopifyId} action=${event.action} shop=${event.shopDomain}`,
    );
    // Future: sync order to external systems, update local order records, etc.
  }
}
