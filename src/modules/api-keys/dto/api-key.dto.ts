import { IsArray, IsIn, IsOptional, IsString } from 'class-validator';
import { ALL_DELIVERY_PERMISSIONS } from 'src/common/auth/permissions';

export class CreateApiKeyDto {
  @IsString()
  name: string;

  @IsOptional()
  @IsArray()
  @IsIn(ALL_DELIVERY_PERMISSIONS, { each: true })
  permissions?: string[];
}
