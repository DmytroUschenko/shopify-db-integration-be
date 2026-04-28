import {
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  Logger,
  Post,
  RawBodyRequest,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Request } from 'express';
import { ShopifyHmacGuard } from '../auth/guards/shopify-hmac.guard';
import { WebhooksService } from './webhooks.service';

@Controller('webhooks')
@UseGuards(ShopifyHmacGuard)
export class WebhooksController {
  private readonly logger = new Logger(WebhooksController.name);

  constructor(private readonly webhooksService: WebhooksService) {}

  @Post('orders')
  @HttpCode(HttpStatus.OK)
  async handleOrders(
    @Req() req: RawBodyRequest<Request> & { shopDomain?: string },
    @Headers('x-shopify-topic') topic: string,
    @Headers('x-shopify-webhook-id') shopifyWebhookId: string,
  ): Promise<{ received: boolean }> {
    const payload = req.body as Record<string, unknown>;
    const shopDomain = req.shopDomain ?? '';
    const shopifyId = payload['id'] ? BigInt(String(payload['id'])) : null;

    await this.webhooksService.saveEvent(shopDomain, topic ?? 'orders/create', payload, shopifyWebhookId, shopifyId);
    return { received: true };
  }

  @Post('customers')
  @HttpCode(HttpStatus.OK)
  async handleCustomers(
    @Req() req: RawBodyRequest<Request> & { shopDomain?: string },
    @Headers('x-shopify-topic') topic: string,
    @Headers('x-shopify-webhook-id') shopifyWebhookId: string,
  ): Promise<{ received: boolean }> {
    const payload = req.body as Record<string, unknown>;
    const shopDomain = req.shopDomain ?? '';
    const shopifyId = payload['id'] ? BigInt(String(payload['id'])) : null;

    await this.webhooksService.saveEvent(shopDomain, topic ?? 'customers/create', payload, shopifyWebhookId, shopifyId);
    return { received: true };
  }

  @Post('app/uninstalled')
  @HttpCode(HttpStatus.OK)
  async handleAppUninstalled(
    @Req() req: RawBodyRequest<Request> & { shopDomain?: string },
    @Headers('x-shopify-topic') topic: string,
    @Headers('x-shopify-webhook-id') shopifyWebhookId: string,
  ): Promise<{ received: boolean }> {
    const payload = req.body as Record<string, unknown>;
    const shopDomain = req.shopDomain ?? '';
    const shopifyId = payload['id'] ? BigInt(String(payload['id'])) : null;

    await this.webhooksService.saveEvent(shopDomain, topic ?? 'app/uninstalled', payload, shopifyWebhookId, shopifyId);

    // Also deactivate the shop
    try {
      await this.webhooksService.handleAppUninstalled(shopDomain);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.error(`Failed to deactivate shop ${shopDomain}: ${message}`);
      // Still return 200 per spec
    }

    return { received: true };
  }
}
