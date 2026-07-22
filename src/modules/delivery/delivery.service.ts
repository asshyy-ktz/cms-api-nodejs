import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from 'src/common/prisma/prisma.service';
import { RedisService } from 'src/common/redis/redis.service';
import { paginate } from 'src/common/dto/pagination.dto';
import { RelationsService } from '../content/relations.service';
import { SearchService } from '../search/search.service';
import { LocalizationService } from '../localization/localization.service';
import {
  DeliveryEntryQueryDto,
  DeliveryListQueryDto,
  DeliverySearchQueryDto,
} from './dto/delivery-query.dto';

/**
 * Read-only public API for frontend consumption.
 * Only ever returns published entries. Responses are cached in Redis and
 * invalidated by the publishing workflow (keys are prefixed delivery:<type>:).
 */
@Injectable()
export class DeliveryService {
  private readonly cacheTtl: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly relations: RelationsService,
    private readonly search: SearchService,
    private readonly localization: LocalizationService,
    config: ConfigService,
  ) {
    this.cacheTtl = config.get<number>('content.deliveryCacheTtl') ?? 60;
  }

  static cachePrefix(typeSlug: string): string {
    return `delivery:${typeSlug}:`;
  }

  private async resolveLocale(locale?: string): Promise<string> {
    return locale || (await this.localization.getDefaultLocale());
  }

  async list(typeSlug: string, query: DeliveryListQueryDto) {
    const locale = await this.resolveLocale(query.locale);
    const cacheKey = `${DeliveryService.cachePrefix(typeSlug)}list:${locale}:${query.page}:${query.limit}:${query.populate}`;
    const cached = await this.redis.get(cacheKey);
    if (cached) return cached;

    const contentType = await this.prisma.contentType.findUnique({ where: { slug: typeSlug } });
    if (!contentType) throw new NotFoundException(`Content type "${typeSlug}" not found`);

    const where = {
      contentTypeId: contentType.id,
      status: 'published' as const,
      locale,
      deletedAt: null,
    };
    const skip = (query.page - 1) * query.limit;
    const [entries, total] = await Promise.all([
      this.prisma.contentEntry.findMany({
        where,
        skip,
        take: query.limit,
        orderBy: { publishedAt: 'desc' },
        include: { contentType: true },
      }),
      this.prisma.contentEntry.count({ where }),
    ]);

    const data = await Promise.all(
      entries.map((e) => this.present(e, query.populate)),
    );
    const result = paginate(data, total, query.page, query.limit);
    await this.redis.set(cacheKey, result, this.cacheTtl);
    return result;
  }

  async getBySlug(typeSlug: string, slug: string, query: DeliveryEntryQueryDto) {
    const locale = await this.resolveLocale(query.locale);
    const cacheKey = `${DeliveryService.cachePrefix(typeSlug)}entry:${slug}:${locale}:${query.populate}`;
    const cached = await this.redis.get(cacheKey);
    if (cached) return cached;

    const contentType = await this.prisma.contentType.findUnique({ where: { slug: typeSlug } });
    if (!contentType) throw new NotFoundException(`Content type "${typeSlug}" not found`);

    const entry = await this.prisma.contentEntry.findFirst({
      where: {
        contentTypeId: contentType.id,
        status: 'published',
        locale,
        deletedAt: null,
        OR: [{ slug }, { seoSlug: slug }],
      },
      include: { contentType: true },
    });
    if (!entry) throw new NotFoundException(`Entry "${slug}" not found`);

    const result = await this.present(entry, query.populate);
    await this.redis.set(cacheKey, result, this.cacheTtl);
    return result;
  }

  async searchContent(query: DeliverySearchQueryDto) {
    const locale = query.locale || undefined;
    return this.search.search({
      query: query.q ?? '',
      contentType: query.contentType,
      locale,
      page: query.page,
      limit: query.limit,
    });
  }

  /** Shape an entry for public consumption: resolve relations/media, expose SEO. */
  private async present(entry: any, populate: number) {
    const data =
      populate > 0
        ? await this.relations.populate(entry, populate)
        : (entry.data as Record<string, any>);
    return {
      id: entry.id,
      contentType: entry.contentType.slug,
      slug: entry.slug,
      locale: entry.locale,
      publishedAt: entry.publishedAt,
      seo: {
        title: entry.seoTitle,
        description: entry.seoDescription,
        slug: entry.seoSlug ?? entry.slug,
      },
      data,
    };
  }
}
