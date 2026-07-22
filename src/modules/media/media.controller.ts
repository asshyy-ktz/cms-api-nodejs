import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UploadedFile,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor, FilesInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { Express } from 'express';
import { MediaService } from './media.service';
import { CreateFolderDto, ListMediaDto, UpdateMediaDto } from './dto/media.dto';
import { JwtAuthGuard } from 'src/modules/users/guards/jwt-auth.guard';
import { RolesGuard } from 'src/modules/users/guards/roles.guard';
import { Roles } from 'src/common/decorators/roles.decorator';
import { PERMISSIONS } from 'src/common/auth/permissions';

@ApiTags('media')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('media')
export class MediaController {
  constructor(private readonly media: MediaService) {}

  @Post('upload')
  @Roles(PERMISSIONS.MEDIA_MANAGE)
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file'))
  upload(
    @UploadedFile() file: Express.Multer.File,
    @Body('altText') altText?: string,
    @Body('folderId') folderId?: string,
  ) {
    return this.media.upload(file, altText, folderId);
  }

  @Post('upload/bulk')
  @Roles(PERMISSIONS.MEDIA_MANAGE)
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FilesInterceptor('files', 20))
  uploadBulk(
    @UploadedFiles() files: Express.Multer.File[],
    @Body('altText') altText?: string,
    @Body('folderId') folderId?: string,
  ) {
    return this.media.uploadMany(files, altText, folderId);
  }

  // Folder routes are declared before the ":id" routes to avoid param capture.
  @Post('folders')
  @Roles(PERMISSIONS.MEDIA_MANAGE)
  createFolder(@Body() dto: CreateFolderDto) {
    return this.media.createFolder(dto);
  }

  @Get('folders')
  listFolders() {
    return this.media.listFolders();
  }

  @Get()
  list(@Query() query: ListMediaDto) {
    return this.media.list(query);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.media.findOne(id);
  }

  @Patch(':id')
  @Roles(PERMISSIONS.MEDIA_MANAGE)
  update(@Param('id') id: string, @Body() dto: UpdateMediaDto) {
    return this.media.update(id, dto);
  }

  @Delete(':id')
  @Roles(PERMISSIONS.MEDIA_MANAGE)
  remove(@Param('id') id: string) {
    return this.media.remove(id);
  }
}
