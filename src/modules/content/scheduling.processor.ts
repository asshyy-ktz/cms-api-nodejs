import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import {
  QUEUE_SCHEDULING,
  JOB_EXECUTE_SCHEDULED_ACTION,
  ScheduledActionJob,
} from 'src/common/queue/queue.constants';
import { PublishingService } from './publishing.service';

@Processor(QUEUE_SCHEDULING)
export class SchedulingProcessor extends WorkerHost {
  private readonly logger = new Logger(SchedulingProcessor.name);

  constructor(private readonly publishing: PublishingService) {
    super();
  }

  async process(job: Job<ScheduledActionJob>): Promise<void> {
    if (job.name !== JOB_EXECUTE_SCHEDULED_ACTION) return;
    this.logger.log(`Executing scheduled action ${job.data.scheduledActionId}`);
    await this.publishing.executeScheduledAction(job.data.scheduledActionId);
  }
}
