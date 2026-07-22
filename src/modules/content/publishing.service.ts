import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { ContentStatus } from '@prisma/client';
import { PrismaService } from 'src/common/prisma/prisma.service';
import { RedisService } from 'src/common/redis/redis.service';
import { CONTENT_EVENTS } from 'src/common/events/content-events';
import {
  QUEUE_SCHEDULING,
  JOB_EXECUTE_SCHEDULED_ACTION,
} from 'src/common/queue/queue.constants';
import { ContentTypesService } from '../content-types/content-types.service';
import { ContentService } from './content.service';
import { ScheduleDto } from './dto/content.dto';

/** Allowed status transitions in the publishing workflow. */
const TRANSITIONS: Record<ContentStatus, ContentStatus[]> = {
  draft: ['in_review', 'published'],
  in_review: ['published', 'draft'],
  published: ['archived', 'draft'],
  archived: ['draft'],
};

@Injectable()
export class PublishingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly contentTypes: ContentTypesService,
    private readonly content: ContentService,
    private readonly redis: RedisService,
    @InjectQueue(QUEUE_SCHEDULING) private readonly scheduleQueue: Queue,
  ) {}

  private async invalidateDelivery(typeSlug: string) {
    await this.redis.delByPattern(`delivery:${typeSlug}:*`);
  }

  private assertTransition(from: ContentStatus, to: ContentStatus) {
    if (from === to) return;
    if (!TRANSITIONS[from]?.includes(to)) {
      throw new BadRequestException(`Illegal transition ${from} → ${to}`);
    }
  }

  private async load(typeSlug: string, id: string) {
    const contentType = await this.contentTypes.findBySlug(typeSlug);
    const entry = await this.prisma.contentEntry.findFirst({
      where: { id, contentTypeId: contentType.id, deletedAt: null },
    });
    if (!entry) throw new NotFoundException('Content entry not found');
    return { contentType, entry };
  }

  async submitForReview(typeSlug: string, id: string) {
    const { entry } = await this.load(typeSlug, id);
    this.assertTransition(entry.status, 'in_review');
    return this.prisma.contentEntry.update({
      where: { id },
      data: { status: 'in_review' },
    });
  }

  async reject(typeSlug: string, id: string, message?: string) {
    const { contentType, entry } = await this.load(typeSlug, id);
    this.assertTransition(entry.status, 'draft');
    const updated = await this.prisma.contentEntry.update({
      where: { id },
      data: { status: 'draft' },
    });
    await this.content.dispatchEvent(CONTENT_EVENTS.UPDATED, {
      ...this.content.eventPayload(updated, contentType),
      change_message: message,
    });
    return updated;
  }

  async publish(typeSlug: string, id: string, userId?: string) {
    const { contentType, entry } = await this.load(typeSlug, id);
    this.assertTransition(entry.status, 'published');
    const updated = await this.prisma.contentEntry.update({
      where: { id },
      data: { status: 'published', publishedAt: new Date(), publishedById: userId ?? null },
    });
    await this.content.enqueueIndex(id);
    await this.invalidateDelivery(typeSlug);
    await this.content.dispatchEvent(
      CONTENT_EVENTS.PUBLISHED,
      this.content.eventPayload(updated, contentType),
    );
    return updated;
  }

  async unpublish(typeSlug: string, id: string) {
    const { contentType, entry } = await this.load(typeSlug, id);
    this.assertTransition(entry.status, 'draft');
    const updated = await this.prisma.contentEntry.update({
      where: { id },
      data: { status: 'draft', publishedAt: null, publishedById: null },
    });
    await this.content.enqueueRemove(id);
    await this.invalidateDelivery(typeSlug);
    await this.content.dispatchEvent(
      CONTENT_EVENTS.UNPUBLISHED,
      this.content.eventPayload(updated, contentType),
    );
    return updated;
  }

  async archive(typeSlug: string, id: string) {
    const { contentType, entry } = await this.load(typeSlug, id);
    this.assertTransition(entry.status, 'archived');
    const updated = await this.prisma.contentEntry.update({
      where: { id },
      data: { status: 'archived' },
    });
    await this.content.enqueueRemove(id);
    await this.invalidateDelivery(typeSlug);
    await this.content.dispatchEvent(
      CONTENT_EVENTS.UNPUBLISHED,
      this.content.eventPayload(updated, contentType),
    );
    return updated;
  }

  /** Schedule a publish/unpublish at a future datetime via a delayed BullMQ job. */
  async schedule(typeSlug: string, id: string, dto: ScheduleDto) {
    const { entry } = await this.load(typeSlug, id);
    const runAt = new Date(dto.scheduled_at);
    const delay = runAt.getTime() - Date.now();
    if (delay <= 0) throw new BadRequestException('scheduled_at must be in the future');

    const action = await this.prisma.scheduledAction.create({
      data: { entryId: entry.id, action: dto.action, scheduledAt: runAt, status: 'pending' },
    });

    const job = await this.scheduleQueue.add(
      JOB_EXECUTE_SCHEDULED_ACTION,
      { scheduledActionId: action.id },
      { delay, removeOnComplete: true, removeOnFail: false },
    );

    return this.prisma.scheduledAction.update({
      where: { id: action.id },
      data: { jobId: String(job.id) },
    });
  }

  /** Executed by the scheduling worker when a delayed job fires. */
  async executeScheduledAction(scheduledActionId: string) {
    const action = await this.prisma.scheduledAction.findUnique({
      where: { id: scheduledActionId },
      include: { entry: { include: { contentType: true } } },
    });
    if (!action || action.status !== 'pending') return;
    if (!action.entry || action.entry.deletedAt) {
      await this.prisma.scheduledAction.update({
        where: { id: scheduledActionId },
        data: { status: 'cancelled', error: 'Entry missing or deleted' },
      });
      return;
    }

    try {
      const typeSlug = action.entry.contentType.slug;
      if (action.action === 'publish') {
        await this.publish(typeSlug, action.entryId, action.entry.publishedById ?? undefined);
      } else {
        await this.unpublish(typeSlug, action.entryId);
      }
      await this.prisma.scheduledAction.update({
        where: { id: scheduledActionId },
        data: { status: 'executed', executedAt: new Date() },
      });
    } catch (err) {
      await this.prisma.scheduledAction.update({
        where: { id: scheduledActionId },
        data: { status: 'failed', error: (err as Error).message },
      });
      throw err;
    }
  }
}
