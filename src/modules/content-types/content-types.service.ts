import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ContentType } from '@prisma/client';
import { PrismaService } from 'src/common/prisma/prisma.service';
import { SchemaValidationService } from 'src/common/content/schema-validation.service';
import { FieldDefinition } from 'src/common/content/field-schema.types';
import { toSlug } from 'src/common/content/slug.util';
import { CreateContentTypeDto, UpdateContentTypeDto } from './dto/content-type.dto';

@Injectable()
export class ContentTypesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly validator: SchemaValidationService,
  ) {}

  async create(dto: CreateContentTypeDto) {
    const fields = this.validator.validateSchemaDefinition(dto.fields_schema);
    const slug = toSlug(dto.slug || dto.name);
    return this.prisma.contentType.create({
      data: {
        name: dto.name,
        slug,
        description: dto.description,
        fieldsSchema: fields as any,
        isPublished: dto.is_published ?? false,
      },
    });
  }

  findAll() {
    return this.prisma.contentType.findMany({ orderBy: { createdAt: 'desc' } });
  }

  async findOne(id: string) {
    const ct = await this.prisma.contentType.findUnique({ where: { id } });
    if (!ct) throw new NotFoundException('Content type not found');
    return ct;
  }

  async findBySlug(slug: string): Promise<ContentType> {
    const ct = await this.prisma.contentType.findUnique({ where: { slug } });
    if (!ct) throw new NotFoundException(`Content type "${slug}" not found`);
    return ct;
  }

  /** Parse the JSONB fields_schema into typed FieldDefinition[]. */
  getFields(contentType: ContentType): FieldDefinition[] {
    return (contentType.fieldsSchema as unknown as FieldDefinition[]) ?? [];
  }

  async update(id: string, dto: UpdateContentTypeDto) {
    await this.findOne(id);
    const data: any = {};
    if (dto.name !== undefined) data.name = dto.name;
    if (dto.description !== undefined) data.description = dto.description;
    if (dto.is_published !== undefined) data.isPublished = dto.is_published;
    if (dto.fields_schema !== undefined) {
      data.fieldsSchema = this.validator.validateSchemaDefinition(dto.fields_schema) as any;
    }
    return this.prisma.contentType.update({ where: { id }, data });
  }

  async remove(id: string) {
    await this.findOne(id);
    const entryCount = await this.prisma.contentEntry.count({
      where: { contentTypeId: id, deletedAt: null },
    });
    if (entryCount > 0) {
      throw new BadRequestException(
        `Cannot delete content type with ${entryCount} live entries. Delete entries first.`,
      );
    }
    await this.prisma.contentType.delete({ where: { id } });
    return { deleted: true };
  }
}
