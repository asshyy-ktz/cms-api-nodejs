import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from 'src/common/prisma/prisma.service';
import { ElasticsearchService } from 'src/common/search/elasticsearch.service';
import { FieldDefinition, FieldType } from 'src/common/content/field-schema.types';

export interface SearchParams {
  query: string;
  contentType?: string;
  locale?: string;
  page?: number;
  limit?: number;
}

export interface SearchHit {
  id: string;
  contentType: string;
  locale: string;
  slug: string;
  title: string;
  score: number;
  highlights: Record<string, unknown>;
}

export interface SearchResult {
  data: SearchHit[];
  meta: { total: number; page: number; limit: number };
}

@Injectable()
export class SearchService {
  private readonly logger = new Logger(SearchService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly es: ElasticsearchService,
  ) {}

  async indexEntry(entryId: string): Promise<void> {
    const entry = await this.prisma.contentEntry.findUnique({
      where: { id: entryId },
      include: { contentType: true },
    });

    if (!entry || entry.deletedAt || entry.status !== 'published') {
      await this.es.removeDocument(entryId);
      return;
    }

    const fields = this.parseSchema(entry.contentType.fieldsSchema);
    const data = (entry.data ?? {}) as Record<string, unknown>;

    const title = this.extractTitle(fields, data);
    const body = this.extractBody(fields, data);
    const text = this.extractText(fields, data);

    const document: Record<string, unknown> = {
      entryId: entry.id,
      contentType: entry.contentType.slug,
      locale: entry.locale,
      slug: entry.slug,
      title,
      body,
      text,
      publishedAt: entry.publishedAt,
    };

    await this.es.indexDocument(entryId, document);
  }

  async removeEntry(entryId: string): Promise<void> {
    await this.es.removeDocument(entryId);
  }

  async search(params: SearchParams): Promise<SearchResult> {
    const page = params.page && params.page > 0 ? params.page : 1;
    const limit = params.limit && params.limit > 0 ? params.limit : 20;
    const from = (page - 1) * limit;

    try {
      const res = await this.es.search({
        query: params.query,
        contentType: params.contentType,
        locale: params.locale,
        from,
        size: limit,
      });

      const rawHits: any[] = res?.hits?.hits ?? [];
      const data: SearchHit[] = rawHits.map((hit) => {
        const source = hit._source ?? {};
        return {
          id: source.entryId,
          contentType: source.contentType,
          locale: source.locale,
          slug: source.slug,
          title: source.title,
          score: hit._score,
          highlights: hit.highlight ?? {},
        };
      });

      const total = res?.hits?.total?.value ?? data.length;

      return { data, meta: { total, page, limit } };
    } catch (err) {
      this.logger.error(`Search failed: ${(err as Error).message}`, (err as Error).stack);
      return { data: [], meta: { total: 0, page, limit } };
    }
  }

  private parseSchema(fieldsSchema: unknown): FieldDefinition[] {
    if (Array.isArray(fieldsSchema)) {
      return fieldsSchema as FieldDefinition[];
    }
    if (typeof fieldsSchema === 'string') {
      try {
        const parsed = JSON.parse(fieldsSchema);
        return Array.isArray(parsed) ? (parsed as FieldDefinition[]) : [];
      } catch {
        return [];
      }
    }
    return [];
  }

  private stringifyValue(value: unknown): string {
    if (value === null || value === undefined) return '';
    if (typeof value === 'string') return value;
    return JSON.stringify(value);
  }

  private extractTitle(fields: FieldDefinition[], data: Record<string, unknown>): string {
    const titleField = fields.find((f) => f.name === 'title');
    if (titleField) {
      return this.stringifyValue(data[titleField.name]);
    }
    const firstString = fields.find((f) => f.type === FieldType.STRING);
    if (firstString) {
      return this.stringifyValue(data[firstString.name]);
    }
    return '';
  }

  private extractBody(fields: FieldDefinition[], data: Record<string, unknown>): string {
    const bodyField = fields.find(
      (f) => f.type === FieldType.RICHTEXT || f.type === FieldType.TEXT,
    );
    if (!bodyField) return '';
    const value = data[bodyField.name];
    if (bodyField.type === FieldType.RICHTEXT && value && typeof value === 'object') {
      return JSON.stringify(value);
    }
    return this.stringifyValue(value);
  }

  private extractText(fields: FieldDefinition[], data: Record<string, unknown>): string {
    const searchableTypes = new Set<FieldType>([
      FieldType.STRING,
      FieldType.TEXT,
      FieldType.RICHTEXT,
      FieldType.ENUM,
    ]);

    return fields
      .filter((f) => searchableTypes.has(f.type))
      .map((f) => this.stringifyValue(data[f.name]))
      .filter((v) => v.length > 0)
      .join(' ');
  }
}
