import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ContentTypesService } from './content-types.service';
import { CreateContentTypeDto, UpdateContentTypeDto } from './dto/content-type.dto';
import { JwtAuthGuard } from '../users/guards/jwt-auth.guard';
import { RolesGuard } from '../users/guards/roles.guard';
import { Roles } from 'src/common/decorators/roles.decorator';
import { PERMISSIONS } from 'src/common/auth/permissions';

@ApiTags('content-types')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('content-types')
export class ContentTypesController {
  constructor(private readonly service: ContentTypesService) {}

  @Post()
  @Roles(PERMISSIONS.CONTENT_TYPE_MANAGE)
  create(@Body() dto: CreateContentTypeDto) {
    return this.service.create(dto);
  }

  @Get()
  findAll() {
    return this.service.findAll();
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.service.findOne(id);
  }

  @Put(':id')
  @Roles(PERMISSIONS.CONTENT_TYPE_MANAGE)
  update(@Param('id') id: string, @Body() dto: UpdateContentTypeDto) {
    return this.service.update(id, dto);
  }

  @Delete(':id')
  @Roles(PERMISSIONS.CONTENT_TYPE_MANAGE)
  remove(@Param('id') id: string) {
    return this.service.remove(id);
  }
}
