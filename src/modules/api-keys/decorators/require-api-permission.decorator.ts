import { SetMetadata } from '@nestjs/common';

export const API_KEY_PERMISSION = 'api_key_permission';
export const RequireApiPermission = (permission: string) =>
  SetMetadata(API_KEY_PERMISSION, permission);
