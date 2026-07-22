import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';

export class FieldValidationDto {
  @IsOptional() minLength?: number;
  @IsOptional() maxLength?: number;
  @IsOptional() min?: number;
  @IsOptional() max?: number;
  @IsOptional() @IsString() pattern?: string;
}

export class FieldDefinitionDto {
  @IsString() name: string;
  @IsString() type: string;
  @IsOptional() @IsBoolean() required?: boolean;
  @IsOptional() @IsBoolean() localized?: boolean;
  @IsOptional() @IsBoolean() unique?: boolean;
  @IsOptional() @IsBoolean() isTitle?: boolean;
  @IsOptional() @IsArray() options?: string[];
  @IsOptional() @IsString() relation_to?: string;
  @IsOptional() items?: { type: string; options?: string[] };
  @IsOptional() @ValidateNested() @Type(() => FieldValidationDto) validation?: FieldValidationDto;
}

export class CreateContentTypeDto {
  @IsString() name: string;

  @IsOptional() @IsString() slug?: string;

  @IsOptional() @IsString() description?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => FieldDefinitionDto)
  fields_schema: FieldDefinitionDto[];

  @IsOptional() @IsBoolean() is_published?: boolean;
}

export class UpdateContentTypeDto {
  @IsOptional() @IsString() name?: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => FieldDefinitionDto)
  fields_schema?: FieldDefinitionDto[];
  @IsOptional() @IsBoolean() is_published?: boolean;
}
