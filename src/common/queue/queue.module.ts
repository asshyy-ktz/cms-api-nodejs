import { Global, Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { QUEUE_INDEXING, QUEUE_SCHEDULING, QUEUE_WEBHOOKS } from './queue.constants';

/**
 * Registers the three BullMQ queues once and re-exports them so any feature
 * module can @InjectQueue() a producer or attach a @Processor() consumer.
 */
@Global()
@Module({
  imports: [
    BullModule.registerQueue(
      { name: QUEUE_INDEXING },
      { name: QUEUE_SCHEDULING },
      { name: QUEUE_WEBHOOKS },
    ),
  ],
  exports: [BullModule],
})
export class QueueModule {}
