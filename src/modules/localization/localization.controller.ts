import { Body, Controller, Delete, Get, Param, Post, Put, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { LocalizationService } from './localization.service';
import { CreateLocaleDto, UpdateLocaleDto } from './dto/locale.dto';
import { JwtAuthGuard } from '../users/guards/jwt-auth.guard';
import { RolesGuard } from '../users/guards/roles.guard';
import { Roles } from 'src/common/decorators/roles.decorator';
import { PERMISSIONS } from 'src/common/auth/permissions';

@ApiTags('locales')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('locales')
export class LocalizationController {
  constructor(private readonly localization: LocalizationService) {}

  @Get()
  list() {
    return this.localization.list();
  }

  @Post()
  @Roles(PERMISSIONS.LOCALE_MANAGE)
  create(@Body() dto: CreateLocaleDto) {
    return this.localization.create(dto);
  }

  @Put(':code')
  @Roles(PERMISSIONS.LOCALE_MANAGE)
  update(@Param('code') code: string, @Body() dto: UpdateLocaleDto) {
    return this.localization.update(code, dto);
  }

  @Delete(':code')
  @Roles(PERMISSIONS.LOCALE_MANAGE)
  remove(@Param('code') code: string) {
    return this.localization.remove(code);
  }
}
