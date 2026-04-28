import * as crypto from 'crypto';

export function signHmac(body: string | Buffer, secret: string): string {
  return crypto.createHmac('sha256', secret).update(body).digest('base64');
}

export function makeWebhookHeaders(
  body: string,
  secret: string,
  shopDomain: string,
  topic: string,
  webhookId: string,
): Record<string, string> {
  return {
    'x-shopify-hmac-sha256': signHmac(body, secret),
    'x-shopify-shop-domain': shopDomain,
    'x-shopify-topic': topic,
    'x-shopify-webhook-id': webhookId,
    'content-type': 'application/json',
  };
}

export function makeShopRegistrationHeaders(
  body: string,
  secret: string,
): Record<string, string> {
  return {
    'x-request-hmac': signHmac(body, secret),
    'content-type': 'application/json',
  };
}
