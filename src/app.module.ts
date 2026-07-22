import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { BullModule } from '@nestjs/bullmq';
import { APP_FILTER } from '@nestjs/core';

import configuration from './config/configuration';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';

// Global infrastructure
import { PrismaModule } from './common/prisma/prisma.module';
import { RedisModule } from './common/redis/redis.module';
import { ElasticsearchModule } from './common/search/elasticsearch.module';
import { MinioModule } from './common/storage/minio.module';
import { ContentCommonModule } from './common/content/content-common.module';
import { QueueModule } from './common/queue/queue.module';

// Feature modules
import { UsersModule } from './modules/users/users.module';
import { ApiKeysModule } from './modules/api-keys/api-keys.module';
import { ContentTypesModule } from './modules/content-types/content-types.module';
import { ContentModule } from './modules/content/content.module';
import { MediaModule } from './modules/media/media.module';
import { LocalizationModule } from './modules/localization/localization.module';
import { SearchModule } from './modules/search/search.module';
import { WebhooksModule } from './modules/webhooks/webhooks.module';
import { DeliveryModule } from './modules/delivery/delivery.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, load: [configuration] }),
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        connection: {
          host: config.get<string>('redis.host'),
          port: config.get<number>('redis.port'),
        },
      }),
    }),

    // Global infrastructure
    PrismaModule,
    RedisModule,
    ElasticsearchModule,
    MinioModule,
    ContentCommonModule,
    QueueModule,

    // Features
    UsersModule,
    ApiKeysModule,
    ContentTypesModule,
    ContentModule,
    MediaModule,
    LocalizationModule,
    SearchModule,
    WebhooksModule,
    DeliveryModule,
  ],
  providers: [{ provide: APP_FILTER, useClass: AllExceptionsFilter }],
})
export class AppModule {}
