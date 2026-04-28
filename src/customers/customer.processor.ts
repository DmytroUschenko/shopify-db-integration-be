import { Injectable, Logger } from '@nestjs/common';
import { WebhookProcessorInterface } from '../webhooks/processors/webhook-processor.interface';
import { WebhookEvent } from '../webhooks/webhook-event.entity';

@Injectable()
export class CustomerProcessor implements WebhookProcessorInterface {
  private readonly logger = new Logger(CustomerProcessor.name);

  supports(entity: string, action: string): boolean {
    return (
      entity === 'customer' &&
      (action === 'create' || action === 'update')
    );
  }

  async process(event: WebhookEvent): Promise<void> {
    // Business logic TBD — stub for now
    this.logger.log(
      `Processing customer event: id=${event.id} shopifyId=${event.shopifyId} action=${event.action} shop=${event.shopDomain}`,
    );
    // Future: sync customer to external systems, update local customer records, etc.
  }
}
