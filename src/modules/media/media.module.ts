import { Module } from '@nestjs/common';
import { MediaService } from './media.service';
import { MediaController } from './media.controller';
import { UsersModule } from 'src/modules/users/users.module';
import { WebhooksModule } from 'src/modules/webhooks/webhooks.module';

@Module({
  imports: [UsersModule, WebhooksModule],
  controllers: [MediaController],
  providers: [MediaService],
  exports: [MediaService],
})
export class MediaModule {}
