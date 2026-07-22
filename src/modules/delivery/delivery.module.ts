import { Module } from '@nestjs/common';
import { DeliveryService } from './delivery.service';
import { DeliveryController } from './delivery.controller';
import { ContentModule } from '../content/content.module';
import { SearchModule } from '../search/search.module';
import { LocalizationModule } from '../localization/localization.module';
import { ApiKeysModule } from '../api-keys/api-keys.module';

@Module({
  imports: [ContentModule, SearchModule, LocalizationModule, ApiKeysModule],
  controllers: [DeliveryController],
  providers: [DeliveryService],
})
export class DeliveryModule {}
