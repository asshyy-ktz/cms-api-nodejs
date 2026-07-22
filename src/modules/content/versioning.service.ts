import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ContentEntry, ContentStatus, Prisma } from '@prisma/client';
import { PrismaService } from 'src/common/prisma/prisma.service';

@Injectable()
export class VersioningService {
  private readonly maxVersions: number;

  constructor(
    private readonly prisma: PrismaService,
    config: ConfigService,
  ) {
    this.maxVersions = config.get<number>('content.maxVersions') ?? 50;
  }

  /** Snapshot the current entry state as a new version; prune old ones. */
  async snapshot(
    entry: ContentEntry,
    createdById?: string,
    changeMessage?: string,
    tx: Prisma.TransactionClient = this.prisma,
  ) {
    const last = await tx.contentVersion.findFirst({
      where: { entryId: entry.id },
      orderBy: { versionNumber: 'desc' },
    });
    const versionNumber = (last?.versionNumber ?? 0) + 1;

    const version = await tx.contentVersion.create({
      data: {
        entryId: entry.id,
        versionNumber,
        data: entry.data as any,
        status: entry.status,
        createdById: createdById ?? null,
        changeMessage: changeMessage ?? null,
      },
    });

    await this.prune(entry.id, tx);
    return version;
  }

  private async prune(entryId: string, tx: Prisma.TransactionClient) {
    const count = await tx.contentVersion.count({ where: { entryId } });
    if (count <= this.maxVersions) return;
    const toDelete = count - this.maxVersions;
    const oldest = await tx.contentVersion.findMany({
      where: { entryId },
      orderBy: { versionNumber: 'asc' },
      take: toDelete,
      select: { id: true },
    });
    await tx.contentVersion.deleteMany({ where: { id: { in: oldest.map((v) => v.id) } } });
  }

  async list(entryId: string) {
    return this.prisma.contentVersion.findMany({
      where: { entryId },
      orderBy: { versionNumber: 'desc' },
      include: { createdBy: { select: { id: true, email: true, name: true } } },
    });
  }

  async getVersion(entryId: string, versionNumber: number) {
    const version = await this.prisma.contentVersion.findFirst({
      where: { entryId, versionNumber },
    });
    if (!version) throw new NotFoundException(`Version ${versionNumber} not found`);
    return version;
  }

  /** Field-level diff between two versions of an entry. */
  async diff(entryId: string, from: number, to: number) {
    const [a, b] = await Promise.all([
      this.getVersion(entryId, from),
      this.getVersion(entryId, to),
    ]);
    const dataA = (a.data as Record<string, any>) ?? {};
    const dataB = (b.data as Record<string, any>) ?? {};
    const keys = new Set([...Object.keys(dataA), ...Object.keys(dataB)]);
    const changes: Record<string, { from: any; to: any }> = {};
    for (const key of keys) {
      if (JSON.stringify(dataA[key]) !== JSON.stringify(dataB[key])) {
        changes[key] = { from: dataA[key], to: dataB[key] };
      }
    }
    return { from, to, changes };
  }

  /** Restore an entry's data to a previous version (creates a new version too). */
  async restore(entryId: string, versionNumber: number, createdById?: string, message?: string) {
    const version = await this.getVersion(entryId, versionNumber);
    return this.prisma.$transaction(async (tx) => {
      const entry = await tx.contentEntry.update({
        where: { id: entryId },
        data: { data: version.data as any },
      });
      await this.snapshot(
        entry,
        createdById,
        message ?? `Restored from version ${versionNumber}`,
        tx,
      );
      return entry;
    });
  }

  async initialVersion(
    entry: ContentEntry,
    createdById: string | undefined,
    tx: Prisma.TransactionClient,
  ) {
    return this.snapshot(entry, createdById, 'Initial version', tx);
  }

  statusOf(entry: ContentEntry): ContentStatus {
    return entry.status;
  }
}
