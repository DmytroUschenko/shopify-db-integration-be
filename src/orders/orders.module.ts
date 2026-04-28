import { DynamicModule, Module } from '@nestjs/common';
import { ConfigRegistryService } from '../config-registry/config-registry.service';
import { OrderProcessor } from './order.processor';
import { ORDER_CONFIG_KEY, orderDefaultConfig, orderConfigMeta } from './order.config';
import { WebhooksModule } from '../webhooks/webhooks.module';
import { WebhookJobService } from '../webhooks/webhook-job.service';

@Module({})
export class OrdersModule {
  static register(): DynamicModule {
    return {
      module: OrdersModule,
      imports: [WebhooksModule],
      providers: [
        {
          provide: 'ORDER_CONFIG',
          useFactory: (registry: ConfigRegistryService) => {
            registry.register(ORDER_CONFIG_KEY, orderDefaultConfig, orderConfigMeta);
            return orderDefaultConfig;
          },
          inject: [ConfigRegistryService],
        },
        OrderProcessor,
        {
          provide: 'ORDER_PROCESSOR_REGISTRATION',
          useFactory: (jobService: WebhookJobService, processor: OrderProcessor) => {
            jobService.registerProcessor(processor);
          },
          inject: [WebhookJobService, OrderProcessor],
        },
      ],
      exports: ['ORDER_CONFIG'],
    };
  }
}
