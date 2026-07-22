import { randomUUID } from 'crypto';
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import sharp from 'sharp';
import { PrismaService } from 'src/common/prisma/prisma.service';
import { MinioService } from 'src/common/storage/minio.service';
import { WebhookDispatcher } from 'src/common/webhooks/webhook-dispatcher';
import { CONTENT_EVENTS } from 'src/common/events/content-events';
import { paginate } from 'src/common/dto/pagination.dto';
import { CreateFolderDto, ListMediaDto } from './dto/media.dto';

const IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
  'image/svg+xml',
];

const ALLOWED_MIME_TYPES = [
  ...IMAGE_MIME_TYPES,
  'video/mp4',
  'video/webm',
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
];

const THUMBNAIL_SIZES = [150, 300, 600] as const;
const DEFAULT_THUMBNAIL_SIZE = 300;

interface ThumbnailResult {
  size: number;
  objectName: string;
  url: string;
}

@Injectable()
export class MediaService {
  private readonly logger = new Logger(MediaService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly minio: MinioService,
    private readonly dispatcher: WebhookDispatcher,
  ) {}

  private isImage(mimeType: string): boolean {
    return IMAGE_MIME_TYPES.includes(mimeType);
  }

  private sanitizeName(name: string): string {
    return (name || 'file')
      .trim()
      .replace(/[^a-zA-Z0-9._-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .toLowerCase();
  }

  async upload(
    file: Express.Multer.File,
    altText?: string,
    folderId?: string,
  ) {
    if (!file) {
      throw new BadRequestException('No file provided');
    }
    if (!ALLOWED_MIME_TYPES.includes(file.mimetype)) {
      throw new BadRequestException(`Unsupported file type: ${file.mimetype}`);
    }

    const objectName = `${randomUUID()}-${this.sanitizeName(file.originalname)}`;
    const url = await this.minio.putObject(objectName, file.buffer, file.mimetype);

    const metadata: Record<string, any> = { objectName };
    let thumbnailUrl: string | null = null;

    // Generate thumbnails + dimensions for raster images (svg excluded).
    if (this.isImage(file.mimetype) && file.mimetype !== 'image/svg+xml') {
      try {
        const meta = await sharp(file.buffer).metadata();
        metadata.width = meta.width ?? null;
        metadata.height = meta.height ?? null;

        const thumbnails: ThumbnailResult[] = [];
        for (const size of THUMBNAIL_SIZES) {
          const buffer = await sharp(file.buffer)
            .resize(size, size, { fit: 'inside' })
            .toBuffer();
          const thumbObjectName = `thumbnails/${size}/${objectName}`;
          const thumbUrl = await this.minio.putObject(
            thumbObjectName,
            buffer,
            file.mimetype,
          );
          thumbnails.push({ size, objectName: thumbObjectName, url: thumbUrl });
        }

        metadata.thumbnails = thumbnails.reduce<Record<string, string>>(
          (acc, t) => {
            acc[String(t.size)] = t.url;
            return acc;
          },
          {},
        );
        metadata.thumbnailObjects = thumbnails.map((t) => t.objectName);

        const preferred = thumbnails.find((t) => t.size === DEFAULT_THUMBNAIL_SIZE);
        thumbnailUrl = preferred ? preferred.url : null;
      } catch (err) {
        this.logger.warn(
          `Thumbnail generation failed for ${objectName}: ${(err as Error).message}`,
        );
      }
    }

    const media = await this.prisma.media.create({
      data: {
        filename: file.originalname,
        mimeType: file.mimetype,
        size: file.size,
        url,
        thumbnailUrl,
        altText: altText ?? null,
        folderId: folderId ?? null,
        metadata,
      },
    });

    // A webhook failure must never fail the upload.
    try {
      await this.dispatcher.dispatch(CONTENT_EVENTS.MEDIA_UPLOADED, {
        id: media.id,
        filename: media.filename,
        mimeType: media.mimeType,
        size: media.size,
        url: media.url,
        folderId: media.folderId,
      });
    } catch (err) {
      this.logger.warn(
        `Webhook dispatch failed for media ${media.id}: ${(err as Error).message}`,
      );
    }

    return media;
  }

  async uploadMany(
    files: Express.Multer.File[],
    altText?: string,
    folderId?: string,
  ) {
    if (!files || files.length === 0) {
      throw new BadRequestException('No files provided');
    }
    return Promise.all(files.map((file) => this.upload(file, altText, folderId)));
  }

  async list(query: ListMediaDto) {
    const where: Record<string, any> = {};
    if (query.folderId) {
      where.folderId = query.folderId;
    }
    if (query.search) {
      where.filename = { contains: query.search, mode: 'insensitive' };
    }

    const [data, total] = await Promise.all([
      this.prisma.media.findMany({
        where,
        skip: query.skip,
        take: query.limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.media.count({ where }),
    ]);

    return paginate(data, total, query.page, query.limit);
  }

  async findOne(id: string) {
    const media = await this.prisma.media.findUnique({ where: { id } });
    if (!media) {
      throw new NotFoundException(`Media ${id} not found`);
    }
    return media;
  }

  async update(id: string, data: { altText?: string; folderId?: string }) {
    await this.findOne(id);
    return this.prisma.media.update({
      where: { id },
      data: {
        ...(data.altText !== undefined ? { altText: data.altText } : {}),
        ...(data.folderId !== undefined ? { folderId: data.folderId } : {}),
      },
    });
  }

  async remove(id: string) {
    const media = await this.findOne(id);
    const metadata = (media.metadata as Record<string, any>) ?? {};

    const objectNames: string[] = [];
    if (typeof metadata.objectName === 'string') {
      objectNames.push(metadata.objectName);
    }
    if (Array.isArray(metadata.thumbnailObjects)) {
      for (const obj of metadata.thumbnailObjects) {
        if (typeof obj === 'string') {
          objectNames.push(obj);
        }
      }
    }

    await Promise.all(
      objectNames.map((obj) =>
        this.minio.removeObject(obj).catch((err) => {
          this.logger.warn(
            `Failed to remove object ${obj}: ${(err as Error).message}`,
          );
        }),
      ),
    );

    await this.prisma.media.delete({ where: { id } });
    return { id };
  }

  async createFolder(dto: CreateFolderDto) {
    return this.prisma.mediaFolder.create({
      data: {
        name: dto.name,
        parentId: dto.parentId ?? null,
      },
    });
  }

  async listFolders() {
    return this.prisma.mediaFolder.findMany({
      orderBy: { createdAt: 'desc' },
    });
  }
}
