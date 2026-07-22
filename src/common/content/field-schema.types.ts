/**
 * Field-schema contract shared by the content-types and content modules.
 * A content type's `fieldsSchema` column is an array of FieldDefinition.
 */

export enum FieldType {
  STRING = 'string',
  TEXT = 'text',
  RICHTEXT = 'richtext',
  NUMBER = 'number',
  BOOLEAN = 'boolean',
  DATE = 'date',
  DATETIME = 'datetime',
  MEDIA = 'media',
  RELATION = 'relation',
  ARRAY = 'array',
  JSON = 'json',
  ENUM = 'enum',
  EMAIL = 'email',
  URL = 'url',
  SLUG = 'slug',
}

export const FIELD_TYPES: string[] = Object.values(FieldType);

export interface FieldValidation {
  minLength?: number;
  maxLength?: number;
  min?: number;
  max?: number;
  pattern?: string;
}

export interface FieldDefinition {
  name: string;
  type: FieldType;
  required?: boolean;
  localized?: boolean;
  unique?: boolean;
  validation?: FieldValidation;
  /** For `enum` fields. */
  options?: string[];
  /** For `relation` fields: slug of the target content type. */
  relation_to?: string;
  /** For `array` fields: the item definition. */
  items?: { type: FieldType; options?: string[] };
  /** Marks the field used to auto-generate the entry slug. */
  isTitle?: boolean;
}
