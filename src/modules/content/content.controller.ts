import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ContentService } from './content.service';
import { PublishingService } from './publishing.service';
import { VersioningService } from './versioning.service';
import {
  CreateContentDto,
  ListContentDto,
  RestoreVersionDto,
  ReviewTransitionDto,
  ScheduleDto,
  UpdateContentDto,
} from './dto/content.dto';
import { JwtAuthGuard } from '../users/guards/jwt-auth.guard';
import { RolesGuard } from '../users/guards/roles.guard';
import { Roles } from 'src/common/decorators/roles.decorator';
import { CurrentUser, AuthUser } from 'src/common/decorators/current-user.decorator';
import { PERMISSIONS } from 'src/common/auth/permissions';

@ApiTags('content')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('content/:contentType')
export class ContentController {
  constructor(
    private readonly content: ContentService,
    private readonly publishing: PublishingService,
    private readonly versioning: VersioningService,
  ) {}

  @Post()
  @Roles(PERMISSIONS.CONTENT_CREATE)
  create(
    @Param('contentType') type: string,
    @Body() dto: CreateContentDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.content.create(type, dto, user.id);
  }

  @Get()
  findAll(@Param('contentType') type: string, @Query() query: ListContentDto) {
    return this.content.findAll(type, query);
  }

  @Get(':id')
  findOne(@Param('contentType') type: string, @Param('id') id: string) {
    return this.content.findOne(type, id);
  }

  @Put(':id')
  @Roles(PERMISSIONS.CONTENT_UPDATE)
  update(
    @Param('contentType') type: string,
    @Param('id') id: string,
    @Body() dto: UpdateContentDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.content.update(type, id, dto, user.id);
  }

  @Delete(':id')
  @Roles(PERMISSIONS.CONTENT_DELETE)
  remove(@Param('contentType') type: string, @Param('id') id: string) {
    return this.content.remove(type, id);
  }

  // ---- Publishing workflow ----

  @Post(':id/submit')
  @Roles(PERMISSIONS.CONTENT_UPDATE)
  submit(@Param('contentType') type: string, @Param('id') id: string) {
    return this.publishing.submitForReview(type, id);
  }

  @Post(':id/reject')
  @Roles(PERMISSIONS.CONTENT_REVIEW)
  reject(
    @Param('contentType') type: string,
    @Param('id') id: string,
    @Body() dto: ReviewTransitionDto,
  ) {
    return this.publishing.reject(type, id, dto.change_message);
  }

  @Post(':id/publish')
  @Roles(PERMISSIONS.CONTENT_PUBLISH)
  publish(
    @Param('contentType') type: string,
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.publishing.publish(type, id, user.id);
  }

  @Post(':id/unpublish')
  @Roles(PERMISSIONS.CONTENT_PUBLISH)
  unpublish(@Param('contentType') type: string, @Param('id') id: string) {
    return this.publishing.unpublish(type, id);
  }

  @Post(':id/archive')
  @Roles(PERMISSIONS.CONTENT_PUBLISH)
  archive(@Param('contentType') type: string, @Param('id') id: string) {
    return this.publishing.archive(type, id);
  }

  @Post(':id/schedule')
  @Roles(PERMISSIONS.CONTENT_PUBLISH)
  schedule(
    @Param('contentType') type: string,
    @Param('id') id: string,
    @Body() dto: ScheduleDto,
  ) {
    return this.publishing.schedule(type, id, dto);
  }

  // ---- Versioning ----

  @Get(':id/versions')
  versions(@Param('contentType') type: string, @Param('id') id: string) {
    return this.versioning.list(id);
  }

  @Get(':id/versions/diff')
  diff(
    @Param('id') id: string,
    @Query('from', ParseIntPipe) from: number,
    @Query('to', ParseIntPipe) to: number,
  ) {
    return this.versioning.diff(id, from, to);
  }

  @Post(':id/versions/:v/restore')
  @Roles(PERMISSIONS.CONTENT_UPDATE)
  restore(
    @Param('id') id: string,
    @Param('v', ParseIntPipe) v: number,
    @Body() dto: RestoreVersionDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.versioning.restore(id, v, user.id, dto.change_message);
  }
}
