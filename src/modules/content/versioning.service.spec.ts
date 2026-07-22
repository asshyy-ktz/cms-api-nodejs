import { NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { VersioningService } from './versioning.service';

describe('VersioningService', () => {
  let service: VersioningService;
  let prisma: any;

  const versions: Record<number, any> = {
    1: { id: 'v1', versionNumber: 1, data: { title: 'A', body: 'first', views: 1 } },
    2: { id: 'v2', versionNumber: 2, data: { title: 'B', body: 'first', views: 5 } },
  };

  beforeEach(() => {
    prisma = {
      contentVersion: {
        findFirst: jest.fn(({ where }: any) =>
          Promise.resolve(versions[where.versionNumber] ?? null),
        ),
      },
    };
    const config = { get: () => 50 } as unknown as ConfigService;
    service = new VersioningService(prisma, config);
  });

  describe('diff', () => {
    it('reports only changed fields', async () => {
      const result = await service.diff('entry-1', 1, 2);
      expect(result.changes).toEqual({
        title: { from: 'A', to: 'B' },
        views: { from: 1, to: 5 },
      });
      expect(result.changes.body).toBeUndefined();
    });

    it('throws when a version is missing', async () => {
      await expect(service.diff('entry-1', 1, 99)).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
