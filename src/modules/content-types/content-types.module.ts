import { Module } from '@nestjs/common';
import { ContentTypesService } from './content-types.service';
import { ContentTypesController } from './content-types.controller';
import { UsersModule } from '../users/users.module';

@Module({
  imports: [UsersModule],
  controllers: [ContentTypesController],
  providers: [ContentTypesService],
  exports: [ContentTypesService],
})
export class ContentTypesModule {}
