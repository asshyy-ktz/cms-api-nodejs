import { Injectable, NotFoundException } from '@nestjs/common';
import { createHash, randomBytes } from 'crypto';
import { PrismaService } from 'src/common/prisma/prisma.service';
import { ALL_DELIVERY_PERMISSIONS } from 'src/common/auth/permissions';
import { CreateApiKeyDto } from './dto/api-key.dto';

@Injectable()
export class ApiKeysService {
  constructor(private readonly prisma: PrismaService) {}

  static hashKey(key: string): string {
    return createHash('sha256').update(key).digest('hex');
  }

  async create(dto: CreateApiKeyDto) {
    const raw = `cms_${randomBytes(24).toString('hex')}`;
    const keyHash = ApiKeysService.hashKey(raw);
    const record = await this.prisma.apiKey.create({
      data: {
        name: dto.name,
        keyHash,
        keyPrefix: raw.slice(0, 12),
        permissions: dto.permissions?.length ? dto.permissions : ALL_DELIVERY_PERMISSIONS,
      },
    });
    // The raw key is shown exactly once.
    return { ...this.sanitize(record), key: raw };
  }

  async list() {
    const keys = await this.prisma.apiKey.findMany({ orderBy: { createdAt: 'desc' } });
    return keys.map((k) => this.sanitize(k));
  }

  async revoke(id: string) {
    const key = await this.prisma.apiKey.findUnique({ where: { id } });
    if (!key) throw new NotFoundException('API key not found');
    await this.prisma.apiKey.update({ where: { id }, data: { isActive: false } });
    return { revoked: true };
  }

  async validate(rawKey: string) {
    const keyHash = ApiKeysService.hashKey(rawKey);
    const record = await this.prisma.apiKey.findUnique({ where: { keyHash } });
    if (!record || !record.isActive) return null;
    // Fire-and-forget last-used tracking.
    this.prisma.apiKey
      .update({ where: { id: record.id }, data: { lastUsedAt: new Date() } })
      .catch(() => undefined);
    return record;
  }

  private sanitize(key: any) {
    const { keyHash, ...rest } = key;
    return rest;
  }
}
