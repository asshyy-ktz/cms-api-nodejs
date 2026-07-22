import { Module } from '@nestjs/common';
import { ContentService } from './content.service';
import { PublishingService } from './publishing.service';
import { VersioningService } from './versioning.service';
import { RelationsService } from './relations.service';
import { SchedulingProcessor } from './scheduling.processor';
import { ContentController } from './content.controller';
import { ContentTypesModule } from '../content-types/content-types.module';
import { UsersModule } from '../users/users.module';
import { WebhooksModule } from '../webhooks/webhooks.module';

@Module({
  imports: [ContentTypesModule, UsersModule, WebhooksModule],
  controllers: [ContentController],
  providers: [
    ContentService,
    PublishingService,
    VersioningService,
    RelationsService,
    SchedulingProcessor,
  ],
  exports: [ContentService, PublishingService, VersioningService, RelationsService],
})
export class ContentModule {}
