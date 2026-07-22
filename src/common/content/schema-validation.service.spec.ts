import { BadRequestException } from '@nestjs/common';
import { SchemaValidationService } from './schema-validation.service';
import { FieldDefinition, FieldType } from './field-schema.types';

describe('SchemaValidationService', () => {
  let service: SchemaValidationService;

  beforeEach(() => {
    service = new SchemaValidationService();
  });

  describe('validateSchemaDefinition', () => {
    it('accepts a well-formed schema', () => {
      const fields = [
        { name: 'title', type: 'string', required: true },
        { name: 'body', type: 'richtext' },
      ];
      expect(service.validateSchemaDefinition(fields)).toHaveLength(2);
    });

    it('rejects an empty schema', () => {
      expect(() => service.validateSchemaDefinition([])).toThrow(BadRequestException);
    });

    it('rejects duplicate field names', () => {
      const fields = [
        { name: 'title', type: 'string' },
        { name: 'title', type: 'text' },
      ];
      expect(() => service.validateSchemaDefinition(fields)).toThrow(/Duplicate/);
    });

    it('rejects an unknown field type', () => {
      expect(() => service.validateSchemaDefinition([{ name: 'x', type: 'wizard' }])).toThrow(
        /invalid type/,
      );
    });

    it('requires options for enum fields', () => {
      expect(() => service.validateSchemaDefinition([{ name: 'x', type: 'enum' }])).toThrow(
        /options/,
      );
    });

    it('requires relation_to for relation fields', () => {
      expect(() => service.validateSchemaDefinition([{ name: 'x', type: 'relation' }])).toThrow(
        /relation_to/,
      );
    });

    it('requires items.type for array fields', () => {
      expect(() => service.validateSchemaDefinition([{ name: 'x', type: 'array' }])).toThrow(
        /items/,
      );
    });
  });

  describe('validateData', () => {
    const fields: FieldDefinition[] = [
      { name: 'title', type: FieldType.STRING, required: true, validation: { minLength: 3, maxLength: 10 } },
      { name: 'age', type: FieldType.NUMBER, validation: { min: 0, max: 120 } },
      { name: 'email', type: FieldType.EMAIL },
      { name: 'website', type: FieldType.URL },
      { name: 'kind', type: FieldType.ENUM, options: ['a', 'b'] },
      { name: 'active', type: FieldType.BOOLEAN },
      { name: 'tags', type: FieldType.ARRAY, items: { type: FieldType.STRING } },
    ];

    it('passes valid data', () => {
      const data = {
        title: 'Hello',
        age: 30,
        email: 'a@b.com',
        website: 'https://x.io',
        kind: 'a',
        active: true,
        tags: ['x'],
      };
      expect(service.validateData(fields, data)).toEqual(data);
    });

    it('fails when a required field is missing', () => {
      expect(() => service.validateData(fields, {})).toThrow(BadRequestException);
    });

    it('enforces minLength/maxLength', () => {
      expect(() => service.validateData(fields, { title: 'ab' })).toThrow(BadRequestException);
      expect(() => service.validateData(fields, { title: 'this-is-way-too-long' })).toThrow();
    });

    it('enforces number min/max', () => {
      expect(() => service.validateData(fields, { title: 'ok!', age: 999 })).toThrow();
    });

    it('rejects invalid email and url', () => {
      expect(() => service.validateData(fields, { title: 'okk', email: 'nope' })).toThrow();
      expect(() => service.validateData(fields, { title: 'okk', website: 'ftp://x' })).toThrow();
    });

    it('rejects an enum value outside options', () => {
      expect(() => service.validateData(fields, { title: 'okk', kind: 'z' })).toThrow();
    });

    it('collects multiple errors at once', () => {
      try {
        service.validateData(fields, { age: 'not-a-number' });
        fail('should have thrown');
      } catch (e: any) {
        const res = e.getResponse();
        expect(res.errors.length).toBeGreaterThanOrEqual(2);
      }
    });
  });

  describe('extractReferences', () => {
    it('extracts relation and media references', () => {
      const fields: FieldDefinition[] = [
        { name: 'author', type: FieldType.RELATION, relation_to: 'author' },
        { name: 'cover', type: FieldType.MEDIA },
        { name: 'title', type: FieldType.STRING },
      ];
      const refs = service.extractReferences(fields, {
        author: 'a1',
        cover: 'm1',
        title: 'ignored',
      });
      expect(refs).toEqual([
        { fieldName: 'author', targetId: 'a1', relationTo: 'author', kind: 'relation' },
        { fieldName: 'cover', targetId: 'm1', kind: 'media' },
      ]);
    });
  });

  describe('findTitleField', () => {
    it('prefers isTitle, then a field named title, then first string', () => {
      expect(
        service.findTitleField([
          { name: 'a', type: FieldType.STRING },
          { name: 'b', type: FieldType.STRING, isTitle: true },
        ])?.name,
      ).toBe('b');
      expect(
        service.findTitleField([
          { name: 'x', type: FieldType.TEXT },
          { name: 'title', type: FieldType.STRING },
        ])?.name,
      ).toBe('title');
    });
  });
});
