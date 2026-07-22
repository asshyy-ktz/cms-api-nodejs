import { Module } from '@nestjs/common';
import { WebhookDispatcher } from 'src/common/webhooks/webhook-dispatcher';
import { UsersModule } from '../users/users.module';
import { WebhooksController } from './webhooks.controller';
import { WebhooksService } from './webhooks.service';
import { WebhooksProcessor } from './webhooks.processor';

@Module({
  imports: [UsersModule],
  controllers: [WebhooksController],
  providers: [
    WebhooksService,
    WebhooksProcessor,
    { provide: WebhookDispatcher, useExisting: WebhooksService },
  ],
  exports: [WebhooksService, WebhookDispatcher],
})
export class WebhooksModule {}
