import * as crypto from 'crypto';
import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { PrismaService } from 'src/common/prisma/prisma.service';
import { WebhookDispatcher } from 'src/common/webhooks/webhook-dispatcher';
import {
  QUEUE_WEBHOOKS,
  JOB_DELIVER_WEBHOOK,
  DeliverWebhookJob,
} from 'src/common/queue/queue.constants';
import { CreateWebhookDto, UpdateWebhookDto } from './dto/webhook.dto';

@Injectable()
export class WebhooksService extends WebhookDispatcher {
  private readonly logger = new Logger(WebhooksService.name);

  constructor(
    private readonly prisma: PrismaService,
    @InjectQueue(QUEUE_WEBHOOKS) private readonly queue: Queue,
  ) {
    super();
  }

  /**
   * Compute the HMAC-SHA256 signature header value for a raw JSON body.
   */
  static sign(secret: string, body: string): string {
    return (
      'sha256=' +
      crypto.createHmac('sha256', secret).update(body).digest('hex')
    );
  }

  async create(dto: CreateWebhookDto) {
    const secret = dto.secret ?? crypto.randomBytes(24).toString('hex');
    return this.prisma.webhook.create({
      data: {
        name: dto.name,
        url: dto.url,
        events: dto.events,
        secret,
      },
    });
  }

  async list() {
    return this.prisma.webhook.findMany({ orderBy: { createdAt: 'desc' } });
  }

  async findOne(id: string) {
    const webhook = await this.prisma.webhook.findUnique({ where: { id } });
    if (!webhook) {
      throw new NotFoundException(`Webhook ${id} not found`);
    }
    return webhook;
  }

  async update(id: string, dto: UpdateWebhookDto) {
    await this.findOne(id);
    return this.prisma.webhook.update({ where: { id }, data: { ...dto } });
  }

  async remove(id: string) {
    await this.findOne(id);
    return this.prisma.webhook.delete({ where: { id } });
  }

  async deliveries(webhookId: string) {
    await this.findOne(webhookId);
    return this.prisma.webhookDelivery.findMany({
      where: { webhookId },
      orderBy: { createdAt: 'desc' },
    });
  }

  /**
   * Fan out a content event to every active webhook subscribed to it.
   * Must never throw — content writes should not fail on webhook plumbing.
   */
  async dispatch(event: string, payload: Record<string, any>): Promise<void> {
    try {
      const webhooks = await this.prisma.webhook.findMany({
        where: { isActive: true, events: { has: event } },
      });

      for (const webhook of webhooks) {
        try {
          const delivery = await this.prisma.webhookDelivery.create({
            data: {
              webhookId: webhook.id,
              event,
              payload,
              status: 'pending',
              attempts: 0,
            },
          });

          const jobData: DeliverWebhookJob = { deliveryId: delivery.id };
          await this.queue.add(JOB_DELIVER_WEBHOOK, jobData, {
            attempts: 3,
            backoff: { type: 'exponential', delay: 2000 },
            removeOnComplete: true,
          });
        } catch (err) {
          this.logger.error(
            `Failed to enqueue delivery for webhook ${webhook.id} on event ${event}`,
            err instanceof Error ? err.stack : String(err),
          );
        }
      }
    } catch (err) {
      this.logger.error(
        `Failed to dispatch event ${event}`,
        err instanceof Error ? err.stack : String(err),
      );
    }
  }
}
