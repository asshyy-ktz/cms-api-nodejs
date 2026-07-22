import { Type } from 'class-transformer';
import {
  IsDateString,
  IsIn,
  IsObject,
  IsOptional,
  IsString,
} from 'class-validator';
import { PaginationDto } from 'src/common/dto/pagination.dto';

export class CreateContentDto {
  @IsObject()
  data: Record<string, any>;

  @IsOptional() @IsString() locale?: string;
  @IsOptional() @IsString() slug?: string;
  @IsOptional() @IsString() seo_title?: string;
  @IsOptional() @IsString() seo_description?: string;
  @IsOptional() @IsString() seo_slug?: string;
}

export class UpdateContentDto {
  @IsOptional() @IsObject() data?: Record<string, any>;
  @IsOptional() @IsString() slug?: string;
  @IsOptional() @IsString() seo_title?: string;
  @IsOptional() @IsString() seo_description?: string;
  @IsOptional() @IsString() seo_slug?: string;
  @IsOptional() @IsString() change_message?: string;
}

export class ListContentDto extends PaginationDto {
  @IsOptional() @IsIn(['draft', 'in_review', 'published', 'archived']) status?: string;
  @IsOptional() @IsString() locale?: string;
  @IsOptional() @IsDateString() from?: string;
  @IsOptional() @IsDateString() to?: string;
  /** JSON string of {fieldName: value} filters applied to data_json. */
  @IsOptional() @IsString() where?: string;
}

export class ReviewTransitionDto {
  @IsOptional() @IsString() change_message?: string;
}

export class ScheduleDto {
  @IsIn(['publish', 'unpublish'])
  action: 'publish' | 'unpublish';

  @IsDateString()
  scheduled_at: string;
}

export class RestoreVersionDto {
  @IsOptional() @IsString() change_message?: string;
}
