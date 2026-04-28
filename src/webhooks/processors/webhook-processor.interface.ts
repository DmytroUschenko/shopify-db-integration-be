import { WebhookEvent } from '../webhook-event.entity';

export interface WebhookProcessorInterface {
  /**
   * Returns true if this processor handles the given entity/action pair.
   */
  supports(entity: string, action: string): boolean;

  /**
   * Process the webhook event. Should throw on unrecoverable failure.
   */
  process(event: WebhookEvent): Promise<void>;
}

// Injection token for the array of processors
export const WEBHOOK_PROCESSORS = 'WEBHOOK_PROCESSORS';
