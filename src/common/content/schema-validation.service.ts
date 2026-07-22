import { BadRequestException, Injectable } from '@nestjs/common';
import {
  FieldDefinition,
  FieldType,
  FIELD_TYPES,
} from './field-schema.types';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const URL_RE = /^https?:\/\/[^\s]+$/;
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

@Injectable()
export class SchemaValidationService {
  /**
   * Validate that a content type's fieldsSchema is well-formed.
   * Throws BadRequestException on any structural problem.
   */
  validateSchemaDefinition(fields: unknown): FieldDefinition[] {
    if (!Array.isArray(fields) || fields.length === 0) {
      throw new BadRequestException('fields_schema must be a non-empty array');
    }
    const names = new Set<string>();
    for (const raw of fields) {
      const f = raw as FieldDefinition;
      if (!f || typeof f.name !== 'string' || !f.name.trim()) {
        throw new BadRequestException('Each field requires a non-empty "name"');
      }
      if (names.has(f.name)) {
        throw new BadRequestException(`Duplicate field name "${f.name}"`);
      }
      names.add(f.name);
      if (!FIELD_TYPES.includes(f.type)) {
        throw new BadRequestException(
          `Field "${f.name}" has invalid type "${f.type}". Allowed: ${FIELD_TYPES.join(', ')}`,
        );
      }
      if (f.type === FieldType.ENUM && (!Array.isArray(f.options) || f.options.length === 0)) {
        throw new BadRequestException(`Enum field "${f.name}" requires non-empty "options"`);
      }
      if (f.type === FieldType.RELATION && !f.relation_to) {
        throw new BadRequestException(`Relation field "${f.name}" requires "relation_to"`);
      }
      if (f.type === FieldType.ARRAY && !f.items?.type) {
        throw new BadRequestException(`Array field "${f.name}" requires "items.type"`);
      }
    }
    return fields as FieldDefinition[];
  }

  /**
   * Validate a data object against a fieldsSchema.
   * Returns the (unchanged) data, throws BadRequestException listing all problems.
   * Relation/media existence checks are performed by the content service.
   */
  validateData(fields: FieldDefinition[], data: Record<string, any>): Record<string, any> {
    const errors: string[] = [];
    const payload = data ?? {};

    for (const field of fields) {
      const value = payload[field.name];
      const present = value !== undefined && value !== null && value !== '';

      if (!present) {
        if (field.required) errors.push(`Field "${field.name}" is required`);
        continue;
      }
      this.validateValue(field, value, errors);
    }
    if (errors.length) {
      throw new BadRequestException({ message: 'Content validation failed', errors });
    }
    return payload;
  }

  private validateValue(field: FieldDefinition, value: any, errors: string[]): void {
    const v = field.validation ?? {};
    switch (field.type) {
      case FieldType.STRING:
      case FieldType.TEXT:
      case FieldType.RICHTEXT:
      case FieldType.SLUG:
        if (typeof value !== 'string' && field.type !== FieldType.RICHTEXT) {
          errors.push(`Field "${field.name}" must be a string`);
          return;
        }
        if (field.type === FieldType.SLUG && !SLUG_RE.test(value)) {
          errors.push(`Field "${field.name}" must be a valid slug`);
        }
        if (typeof value === 'string') {
          if (v.minLength != null && value.length < v.minLength)
            errors.push(`Field "${field.name}" must be at least ${v.minLength} characters`);
          if (v.maxLength != null && value.length > v.maxLength)
            errors.push(`Field "${field.name}" must be at most ${v.maxLength} characters`);
          if (v.pattern && !new RegExp(v.pattern).test(value))
            errors.push(`Field "${field.name}" does not match required pattern`);
        }
        break;
      case FieldType.NUMBER:
        if (typeof value !== 'number' || Number.isNaN(value)) {
          errors.push(`Field "${field.name}" must be a number`);
          return;
        }
        if (v.min != null && value < v.min) errors.push(`Field "${field.name}" must be >= ${v.min}`);
        if (v.max != null && value > v.max) errors.push(`Field "${field.name}" must be <= ${v.max}`);
        break;
      case FieldType.BOOLEAN:
        if (typeof value !== 'boolean') errors.push(`Field "${field.name}" must be a boolean`);
        break;
      case FieldType.DATE:
      case FieldType.DATETIME:
        if (Number.isNaN(Date.parse(value)))
          errors.push(`Field "${field.name}" must be a valid date`);
        break;
      case FieldType.EMAIL:
        if (typeof value !== 'string' || !EMAIL_RE.test(value))
          errors.push(`Field "${field.name}" must be a valid email`);
        break;
      case FieldType.URL:
        if (typeof value !== 'string' || !URL_RE.test(value))
          errors.push(`Field "${field.name}" must be a valid URL`);
        break;
      case FieldType.ENUM:
        if (!field.options?.includes(value))
          errors.push(`Field "${field.name}" must be one of: ${field.options?.join(', ')}`);
        break;
      case FieldType.MEDIA:
      case FieldType.RELATION:
        if (typeof value !== 'string')
          errors.push(`Field "${field.name}" must be an id reference (string)`);
        break;
      case FieldType.ARRAY:
        if (!Array.isArray(value)) {
          errors.push(`Field "${field.name}" must be an array`);
          return;
        }
        if (field.items?.type === FieldType.ENUM) {
          for (const item of value) {
            if (!field.items.options?.includes(item))
              errors.push(`Field "${field.name}" contains an invalid enum item "${item}"`);
          }
        }
        break;
      case FieldType.JSON:
        if (typeof value !== 'object')
          errors.push(`Field "${field.name}" must be a JSON object or array`);
        break;
      default:
        break;
    }
  }

  /** Extract the relation/media references from a data object, grouped by field. */
  extractReferences(
    fields: FieldDefinition[],
    data: Record<string, any>,
  ): { fieldName: string; targetId: string; relationTo?: string; kind: 'relation' | 'media' }[] {
    const refs: {
      fieldName: string;
      targetId: string;
      relationTo?: string;
      kind: 'relation' | 'media';
    }[] = [];
    for (const field of fields) {
      const value = data?.[field.name];
      if (value == null) continue;
      if (field.type === FieldType.RELATION && typeof value === 'string') {
        refs.push({
          fieldName: field.name,
          targetId: value,
          relationTo: field.relation_to,
          kind: 'relation',
        });
      }
      if (field.type === FieldType.MEDIA && typeof value === 'string') {
        refs.push({ fieldName: field.name, targetId: value, kind: 'media' });
      }
    }
    return refs;
  }

  /** Return the field marked as title (isTitle), else the first string/text field named "title". */
  findTitleField(fields: FieldDefinition[]): FieldDefinition | undefined {
    return (
      fields.find((f) => f.isTitle) ||
      fields.find((f) => f.name === 'title') ||
      fields.find((f) => f.type === FieldType.STRING)
    );
  }
}
