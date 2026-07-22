import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { ApiHeader, ApiTags } from '@nestjs/swagger';
import { DeliveryService } from './delivery.service';
import { ApiKeyGuard } from '../api-keys/guards/api-key.guard';
import { RequireApiPermission } from '../api-keys/decorators/require-api-permission.decorator';
import { DELIVERY_PERMISSIONS } from 'src/common/auth/permissions';
import {
  DeliveryEntryQueryDto,
  DeliveryListQueryDto,
  DeliverySearchQueryDto,
} from './dto/delivery-query.dto';

@ApiTags('delivery')
@ApiHeader({ name: 'X-API-Key', required: true, description: 'Delivery API key' })
@UseGuards(ApiKeyGuard)
@Controller('delivery')
export class DeliveryController {
  constructor(private readonly delivery: DeliveryService) {}

  // NOTE: 'search' is declared before ':contentType' so the static route wins.
  @Get('search')
  @RequireApiPermission(DELIVERY_PERMISSIONS.SEARCH)
  search(@Query() query: DeliverySearchQueryDto) {
    return this.delivery.searchContent(query);
  }

  @Get(':contentType')
  @RequireApiPermission(DELIVERY_PERMISSIONS.READ)
  list(@Param('contentType') type: string, @Query() query: DeliveryListQueryDto) {
    return this.delivery.list(type, query);
  }

  @Get(':contentType/:slug')
  @RequireApiPermission(DELIVERY_PERMISSIONS.READ)
  getBySlug(
    @Param('contentType') type: string,
    @Param('slug') slug: string,
    @Query() query: DeliveryEntryQueryDto,
  ) {
    return this.delivery.getBySlug(type, slug, query);
  }
}
