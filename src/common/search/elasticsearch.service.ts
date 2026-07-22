import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Client } from '@elastic/elasticsearch';

@Injectable()
export class ElasticsearchService implements OnModuleInit {
  private readonly logger = new Logger(ElasticsearchService.name);
  public readonly client: Client;
  public readonly index: string;

  constructor(private readonly config: ConfigService) {
    this.client = new Client({ node: this.config.get<string>('elasticsearch.node') });
    this.index = this.config.get<string>('elasticsearch.index') as string;
  }

  async onModuleInit() {
    try {
      await this.ensureIndex();
    } catch (err) {
      // Elasticsearch may not be up yet in some environments; log and continue.
      this.logger.warn(`Could not initialise Elasticsearch index: ${(err as Error).message}`);
    }
  }

  async ensureIndex(): Promise<void> {
    const exists = await this.client.indices.exists({ index: this.index });
    if (!exists) {
      await this.client.indices.create({
        index: this.index,
        mappings: {
          properties: {
            entryId: { type: 'keyword' },
            contentType: { type: 'keyword' },
            locale: { type: 'keyword' },
            slug: { type: 'keyword' },
            title: { type: 'text' },
            body: { type: 'text' },
            text: { type: 'text' },
            publishedAt: { type: 'date' },
          },
        },
      });
      this.logger.log(`Created Elasticsearch index "${this.index}"`);
    }
  }

  async indexDocument(id: string, document: Record<string, unknown>): Promise<void> {
    await this.client.index({ index: this.index, id, document, refresh: true });
  }

  async removeDocument(id: string): Promise<void> {
    try {
      await this.client.delete({ index: this.index, id, refresh: true });
    } catch (err: any) {
      if (err?.meta?.statusCode !== 404) throw err;
    }
  }

  async search(params: {
    query: string;
    contentType?: string;
    locale?: string;
    from?: number;
    size?: number;
  }) {
    const filters: any[] = [];
    if (params.contentType) filters.push({ term: { contentType: params.contentType } });
    if (params.locale) filters.push({ term: { locale: params.locale } });

    return this.client.search({
      index: this.index,
      from: params.from ?? 0,
      size: params.size ?? 20,
      query: {
        bool: {
          must: params.query
            ? [{ multi_match: { query: params.query, fields: ['title^3', 'body', 'text'] } }]
            : [{ match_all: {} }],
          filter: filters,
        },
      },
      highlight: { fields: { title: {}, body: {}, text: {} } },
    });
  }
}
