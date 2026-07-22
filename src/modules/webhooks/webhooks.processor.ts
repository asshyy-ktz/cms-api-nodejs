import { Logger } from '@nestjs/common';
import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { PrismaService } from 'src/common/prisma/prisma.service';
import {
  QUEUE_WEBHOOKS,
  DeliverWebhookJob,
} from 'src/common/queue/queue.constants';
import { WebhooksService } from './webhooks.service';

@Processor(QUEUE_WEBHOOKS)
export class WebhooksProcessor extends WorkerHost {
  private readonly logger = new Logger(WebhooksProcessor.name);

  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async process(job: Job<DeliverWebhookJob>): Promise<void> {
    const { deliveryId } = job.data;

    const delivery = await this.prisma.webhookDelivery.findUnique({
      where: { id: deliveryId },
    });

    if (!delivery) {
      this.logger.warn(`Delivery ${deliveryId} not found; skipping`);
      return;
    }

    const webhook = await this.prisma.webhook.findUnique({
      where: { id: delivery.webhookId },
    });

    if (!webhook) {
      this.logger.warn(
        `Webhook ${delivery.webhookId} for delivery ${deliveryId} not found; skipping`,
      );
      return;
    }

    await this.prisma.webhookDelivery.update({
      where: { id: deliveryId },
      data: { attempts: { increment: 1 } },
    });

    const body = JSON.stringify(delivery.payload);
    const signature = WebhooksService.sign(webhook.secret, body);

    let responseCode: number | undefined;
    try {
      const response = await fetch(webhook.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Webhook-Signature': signature,
          'X-Webhook-Event': delivery.event,
        },
        body,
      });

      responseCode = response.status;

      if (response.ok) {
        await this.prisma.webhookDelivery.update({
          where: { id: deliveryId },
          data: {
            status: 'success',
            responseCode,
            deliveredAt: new Date(),
            error: null,
          },
        });
        return;
      }

      const errorText = `Non-2xx response: ${response.status}`;
      await this.prisma.webhookDelivery.update({
        where: { id: deliveryId },
        data: { status: 'failed', responseCode, error: errorText },
      });
      throw new Error(errorText);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await this.prisma.webhookDelivery.update({
        where: { id: deliveryId },
        data: {
          status: 'failed',
          responseCode: responseCode ?? null,
          error: message,
        },
      });
      // Re-throw so BullMQ retries (respecting the configured attempts).
      throw err;
    }
  }
}
