import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ApiKeysService } from '../api-keys.service';
import { API_KEY_PERMISSION } from '../decorators/require-api-permission.decorator';

@Injectable()
export class ApiKeyGuard implements CanActivate {
  constructor(
    private readonly apiKeys: ApiKeysService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const key = request.headers['x-api-key'] as string | undefined;
    if (!key) throw new UnauthorizedException('Missing X-API-Key header');

    const record = await this.apiKeys.validate(key);
    if (!record) throw new UnauthorizedException('Invalid or revoked API key');

    const required = this.reflector.getAllAndOverride<string>(API_KEY_PERMISSION, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (required && !record.permissions.includes(required)) {
      throw new UnauthorizedException(`API key lacks permission: ${required}`);
    }

    request.apiKey = record;
    return true;
  }
}
