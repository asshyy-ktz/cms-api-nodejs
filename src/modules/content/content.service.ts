import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { ContentEntry, ContentType, Prisma } from '@prisma/client';
import { PrismaService } from 'src/common/prisma/prisma.service';
import { RedisService } from 'src/common/redis/redis.service';
import { SchemaValidationService } from 'src/common/content/schema-validation.service';
import { toSlug } from 'src/common/content/slug.util';
import { FieldDefinition } from 'src/common/content/field-schema.types';
import { WebhookDispatcher } from 'src/common/webhooks/webhook-dispatcher';
import { CONTENT_EVENTS } from 'src/common/events/content-events';
import {
  QUEUE_INDEXING,
  JOB_INDEX_ENTRY,
  JOB_REMOVE_ENTRY,
} from 'src/common/queue/queue.constants';
import { ContentTypesService } from '../content-types/content-types.service';
import { VersioningService } from './versioning.service';
import { RelationsService } from './relations.service';
import { CreateContentDto, ListContentDto, UpdateContentDto } from './dto/content.dto';
import { paginate } from 'src/common/dto/pagination.dto';

@Injectable()
export class ContentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly contentTypes: ContentTypesService,
    private readonly validator: SchemaValidationService,
    private readonly versioning: VersioningService,
    private readonly relations: RelationsService,
    private readonly webhooks: WebhookDispatcher,
    private readonly redis: RedisService,
    @InjectQueue(QUEUE_INDEXING) private readonly indexQueue: Queue,
  ) {}

  async create(typeSlug: string, dto: CreateContentDto, userId?: string) {
    const contentType = await this.contentTypes.findBySlug(typeSlug);
    const fields = this.contentTypes.getFields(contentType);
    this.validator.validateData(fields, dto.data);

    const locale = dto.locale || 'en';
    const slug = await this.resolveSlug(contentType, fields, dto.slug, dto.data, locale);

    const entry = await this.prisma.$transaction(async (tx) => {
      const created = await tx.contentEntry.create({
        data: {
          contentTypeId: contentType.id,
          slug,
          locale,
          data: dto.data as any,
          status: 'draft',
          seoTitle: dto.seo_title,
          seoDescription: dto.seo_description,
          seoSlug: dto.seo_slug,
        },
      });
      await this.relations.syncRelations(created.id, fields, dto.data, tx);
      await this.versioning.initialVersion(created, userId, tx);
      return created;
    });

    return entry;
  }

  async findAll(typeSlug: string, query: ListContentDto) {
    const contentType = await this.contentTypes.findBySlug(typeSlug);
    const where: Prisma.ContentEntryWhereInput = {
      contentTypeId: contentType.id,
      deletedAt: null,
    };
    if (query.status) where.status = query.status as any;
    if (query.locale) where.locale = query.locale;
    if (query.from || query.to) {
      where.createdAt = {};
      if (query.from) (where.createdAt as any).gte = new Date(query.from);
      if (query.to) (where.createdAt as any).lte = new Date(query.to);
    }
    if (query.where) {
      try {
        const filters = JSON.parse(query.where);
        // JSONB equality filters against data_json.
        where.AND = Object.entries(filters).map(([key, value]) => ({
          data: { path: [key], equals: value as any },
        }));
      } catch {
        // Ignore malformed filter JSON.
      }
    }

    const [data, total] = await Promise.all([
      this.prisma.contentEntry.findMany({
        where,
        skip: query.skip,
        take: query.limit,
        orderBy: { updatedAt: 'desc' },
      }),
      this.prisma.contentEntry.count({ where }),
    ]);
    return paginate(data, total, query.page, query.limit);
  }

  async findOne(typeSlug: string, id: string) {
    const contentType = await this.contentTypes.findBySlug(typeSlug);
    const entry = await this.prisma.contentEntry.findFirst({
      where: { id, contentTypeId: contentType.id, deletedAt: null },
    });
    if (!entry) throw new NotFoundException('Content entry not found');
    return entry;
  }

  async update(typeSlug: string, id: string, dto: UpdateContentDto, userId?: string) {
    const contentType = await this.contentTypes.findBySlug(typeSlug);
    const existing = await this.findOne(typeSlug, id);
    const fields = this.contentTypes.getFields(contentType);

    const nextData = dto.data ?? (existing.data as Record<string, any>);
    if (dto.data) this.validator.validateData(fields, nextData);

    const entry = await this.prisma.$transaction(async (tx) => {
      // Snapshot the pre-update state before mutating.
      await this.versioning.snapshot(existing, userId, dto.change_message, tx);

      const data: Prisma.ContentEntryUpdateInput = {};
      if (dto.data) data.data = nextData as any;
      if (dto.slug) data.slug = toSlug(dto.slug);
      if (dto.seo_title !== undefined) data.seoTitle = dto.seo_title;
      if (dto.seo_description !== undefined) data.seoDescription = dto.seo_description;
      if (dto.seo_slug !== undefined) data.seoSlug = dto.seo_slug;

      const updated = await tx.contentEntry.update({ where: { id }, data });
      await this.relations.syncRelations(id, fields, nextData, tx);
      return updated;
    });

    await this.webhooks.dispatch(CONTENT_EVENTS.UPDATED, this.eventPayload(entry, contentType));
    if (entry.status === 'published') {
      await this.enqueueIndex(entry.id);
      await this.redis.delByPattern(`delivery:${contentType.slug}:*`);
    }
    return entry;
  }

  async remove(typeSlug: string, id: string) {
    const contentType = await this.contentTypes.findBySlug(typeSlug);
    const entry = await this.findOne(typeSlug, id);
    await this.prisma.contentEntry.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
    await this.enqueueRemove(id);
    await this.redis.delByPattern(`delivery:${contentType.slug}:*`);
    await this.webhooks.dispatch(CONTENT_EVENTS.DELETED, this.eventPayload(entry, contentType));
    return { deleted: true };
  }

  /** Resolve a unique slug: explicit > seo_slug > derived from title field. */
  private async resolveSlug(
    contentType: ContentType,
    fields: FieldDefinition[],
    explicit: string | undefined,
    data: Record<string, any>,
    locale: string,
  ): Promise<string> {
    let base = explicit;
    if (!base) {
      const titleField = this.validator.findTitleField(fields);
      const titleValue = titleField ? data[titleField.name] : undefined;
      base = typeof titleValue === 'string' && titleValue ? titleValue : `entry-${Date.now()}`;
    }
    const root = toSlug(base);
    let candidate = root;
    let n = 1;
    // Ensure uniqueness within (contentType, locale).
    while (
      await this.prisma.contentEntry.findFirst({
        where: { slug: candidate, contentTypeId: contentType.id, locale },
      })
    ) {
      candidate = `${root}-${n++}`;
    }
    return candidate;
  }

  // ---- Shared helpers used by PublishingService ----

  async enqueueIndex(entryId: string) {
    await this.indexQueue.add(JOB_INDEX_ENTRY, { entryId }, { removeOnComplete: true });
  }

  async enqueueRemove(entryId: string) {
    await this.indexQueue.add(JOB_REMOVE_ENTRY, { entryId }, { removeOnComplete: true });
  }

  eventPayload(entry: ContentEntry, contentType: ContentType) {
    return {
      id: entry.id,
      contentType: contentType.slug,
      slug: entry.slug,
      locale: entry.locale,
      status: entry.status,
      data: entry.data,
    };
  }

  dispatchEvent(event: string, payload: Record<string, any>) {
    return this.webhooks.dispatch(event, payload);
  }
}
