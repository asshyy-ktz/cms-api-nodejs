import { Module } from '@nestjs/common';
import { SearchService } from './search.service';
import { IndexingProcessor } from './indexing.processor';

@Module({
  providers: [SearchService, IndexingProcessor],
  exports: [SearchService],
})
export class SearchModule {}
