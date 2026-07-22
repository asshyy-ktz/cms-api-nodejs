import { Logger } from '@nestjs/common';
import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import {
  QUEUE_INDEXING,
  JOB_INDEX_ENTRY,
  JOB_REMOVE_ENTRY,
  IndexEntryJob,
  RemoveEntryJob,
} from 'src/common/queue/queue.constants';
import { SearchService } from './search.service';

@Processor(QUEUE_INDEXING)
export class IndexingProcessor extends WorkerHost {
  private readonly logger = new Logger(IndexingProcessor.name);

  constructor(private readonly searchService: SearchService) {
    super();
  }

  async process(job: Job<IndexEntryJob | RemoveEntryJob>): Promise<void> {
    switch (job.name) {
      case JOB_INDEX_ENTRY: {
        const { entryId } = job.data as IndexEntryJob;
        this.logger.log(`Indexing entry ${entryId} (job ${job.id})`);
        await this.searchService.indexEntry(entryId);
        return;
      }
      case JOB_REMOVE_ENTRY: {
        const { entryId } = job.data as RemoveEntryJob;
        this.logger.log(`Removing entry ${entryId} (job ${job.id})`);
        await this.searchService.removeEntry(entryId);
        return;
      }
      default:
        this.logger.warn(`Unknown job "${job.name}" (job ${job.id}) — skipping`);
    }
  }
}
