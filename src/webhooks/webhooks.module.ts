import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { WebhookEvent } from './webhook-event.entity';
import { WebhooksService } from './webhooks.service';
import { WebhooksController } from './webhooks.controller';
import { WebhookJobService } from './webhook-job.service';
import { ShopsModule } from '../shops/shops.module';

@Module({
  imports: [TypeOrmModule.forFeature([WebhookEvent]), ShopsModule],
  providers: [WebhooksService, WebhookJobService],
  controllers: [WebhooksController],
  exports: [WebhooksService, WebhookJobService],
})
export class WebhooksModule {}
