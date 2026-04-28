import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { WebhookEvent, WebhookEntity, WebhookAction, WebhookStatus } from './webhook-event.entity';
import { ShopsService } from '../shops/shops.service';

interface ParsedTopic {
  entity: WebhookEntity;
  action: WebhookAction;
}

@Injectable()
export class WebhooksService {
  private readonly logger = new Logger(WebhooksService.name);

  constructor(
    @InjectRepository(WebhookEvent)
    private readonly webhookEventRepository: Repository<WebhookEvent>,
    private readonly shopsService: ShopsService,
  ) {}

  private parseTopic(topic: string): ParsedTopic | null {
    const map: Record<string, ParsedTopic> = {
      'orders/create': { entity: WebhookEntity.ORDER, action: WebhookAction.CREATE },
      'orders/updated': { entity: WebhookEntity.ORDER, action: WebhookAction.UPDATE },
      'customers/create': { entity: WebhookEntity.CUSTOMER, action: WebhookAction.CREATE },
      'customers/updated': { entity: WebhookEntity.CUSTOMER, action: WebhookAction.UPDATE },
    };
    return map[topic] ?? null;
  }

  async saveEvent(
    shopDomain: string,
    topic: string,
    payload: Record<string, unknown>,
    shopifyWebhookId: string,
    shopifyId: bigint | null,
  ): Promise<WebhookEvent | null> {
    if (!shopifyWebhookId) {
      this.logger.warn(
        `Webhook event received without ID — discarding (shop: ${shopDomain}, topic: ${topic})`,
      );
      return null;
    }

    try {
      // Deduplication check
      const existing = await this.webhookEventRepository.findOne({
        where: { shopifyWebhookId },
      });
      if (existing) {
        this.logger.log(`Duplicate webhook received: ${shopifyWebhookId} — skipping`);
        return existing;
      }

      const parsed = this.parseTopic(topic);
      if (!parsed) {
        this.logger.warn(`Unknown webhook topic: ${topic} for shop ${shopDomain}`);
      }

      const event = this.webhookEventRepository.create({
        shopDomain,
        topic,
        payload,
        shopifyWebhookId,
        shopifyId,
        entity: parsed?.entity ?? WebhookEntity.ORDER, // fallback — logged as warning
        action: parsed?.action ?? WebhookAction.CREATE, // fallback — logged as warning
        status: WebhookStatus.NEW,
      });

      return await this.webhookEventRepository.save(event);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.error(`Failed to save webhook event for shop ${shopDomain}: ${message}`);
      return null; // per spec: return 200 even on DB failure
    }
  }

  async handleAppUninstalled(shopDomain: string): Promise<void> {
    await this.shopsService.deactivate(shopDomain);
  }
}
