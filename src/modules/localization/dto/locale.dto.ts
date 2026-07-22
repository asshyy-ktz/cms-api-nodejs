import { IsBoolean, IsOptional, IsString, Matches } from 'class-validator';

export class CreateLocaleDto {
  @IsString()
  @Matches(/^[a-z]{2}(-[A-Z]{2})?$/, {
    message: 'code must be a valid locale (e.g. "en" or "en-US")',
  })
  code: string;

  @IsString()
  name: string;

  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}

export class UpdateLocaleDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}
