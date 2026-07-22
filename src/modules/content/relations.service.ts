import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ContentType, Prisma } from '@prisma/client';
import { PrismaService } from 'src/common/prisma/prisma.service';
import { SchemaValidationService } from 'src/common/content/schema-validation.service';
import { FieldDefinition } from 'src/common/content/field-schema.types';

@Injectable()
export class RelationsService {
  private readonly maxDepth: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly validator: SchemaValidationService,
    config: ConfigService,
  ) {
    this.maxDepth = config.get<number>('content.maxRelationDepth') ?? 3;
  }

  /**
   * Validate relation/media references in data, then persist ContentRelation rows.
   * Throws if a relation target is missing or of the wrong content type.
   */
  async syncRelations(
    entryId: string,
    fields: FieldDefinition[],
    data: Record<string, any>,
    tx: Prisma.TransactionClient = this.prisma,
  ) {
    const refs = this.validator.extractReferences(fields, data);
    const relationRefs = refs.filter((r) => r.kind === 'relation');
    const mediaRefs = refs.filter((r) => r.kind === 'media');

    // Validate media references exist.
    for (const ref of mediaRefs) {
      const media = await tx.media.findUnique({ where: { id: ref.targetId } });
      if (!media) {
        throw new BadRequestException(
          `Media reference "${ref.targetId}" in field "${ref.fieldName}" not found`,
        );
      }
    }

    // Validate relation targets exist and match the declared content type.
    for (const ref of relationRefs) {
      if (ref.targetId === entryId) {
        throw new BadRequestException(`Field "${ref.fieldName}" cannot reference itself`);
      }
      const target = await tx.contentEntry.findFirst({
        where: { id: ref.targetId, deletedAt: null },
        include: { contentType: true },
      });
      if (!target) {
        throw new BadRequestException(
          `Relation target "${ref.targetId}" in field "${ref.fieldName}" not found`,
        );
      }
      if (ref.relationTo && target.contentType.slug !== ref.relationTo) {
        throw new BadRequestException(
          `Relation field "${ref.fieldName}" must reference "${ref.relationTo}", got "${target.contentType.slug}"`,
        );
      }
    }

    // Rewrite the relation rows for this entry.
    await tx.contentRelation.deleteMany({ where: { sourceEntryId: entryId } });
    if (relationRefs.length) {
      await tx.contentRelation.createMany({
        data: relationRefs.map((r) => ({
          sourceEntryId: entryId,
          targetEntryId: r.targetId,
          fieldName: r.fieldName,
        })),
        skipDuplicates: true,
      });
    }
  }

  /**
   * Populate relation and media fields inside an entry's data for delivery.
   * `depth` bounded by MAX_RELATION_DEPTH to prevent runaway/circular expansion.
   */
  async populate(
    entry: { id: string; data: any; contentType: ContentType },
    depth: number,
    seen = new Set<string>(),
  ): Promise<Record<string, any>> {
    const data: Record<string, any> = { ...(entry.data as Record<string, any>) };
    const boundedDepth = Math.min(depth, this.maxDepth);
    if (boundedDepth <= 0 || seen.has(entry.id)) return data;
    seen.add(entry.id);

    const fields = (entry.contentType.fieldsSchema as unknown as FieldDefinition[]) ?? [];
    for (const field of fields) {
      const value = data[field.name];
      if (value == null) continue;

      if (field.type === ('media' as any) && typeof value === 'string') {
        const media = await this.prisma.media.findUnique({ where: { id: value } });
        if (media) data[field.name] = { id: media.id, url: media.url, altText: media.altText };
      }

      if (field.type === ('relation' as any) && typeof value === 'string') {
        const target = await this.prisma.contentEntry.findFirst({
          where: { id: value, deletedAt: null },
          include: { contentType: true },
        });
        if (target) {
          data[field.name] = {
            id: target.id,
            slug: target.slug,
            contentType: target.contentType.slug,
            ...(await this.populate(target, boundedDepth - 1, new Set(seen))),
          };
        }
      }
    }
    return data;
  }
}
