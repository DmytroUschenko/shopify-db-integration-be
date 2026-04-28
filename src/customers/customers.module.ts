import { Module } from '@nestjs/common';
import { CustomerProcessor } from './customer.processor';
import { WebhooksModule } from '../webhooks/webhooks.module';
import { WebhookJobService } from '../webhooks/webhook-job.service';

@Module({
  imports: [WebhooksModule],
  providers: [
    CustomerProcessor,
    {
      provide: 'CUSTOMER_PROCESSOR_REGISTRATION',
      useFactory: (jobService: WebhookJobService, processor: CustomerProcessor) => {
        jobService.registerProcessor(processor);
      },
      inject: [WebhookJobService, CustomerProcessor],
    },
  ],
})
export class CustomersModule {}
