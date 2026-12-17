import { Module } from '@nestjs/common';
import { ConversationsModule } from '../conversations/conversations.module';
import { OrchestratorController } from './orchestrator.controller';
import { OrchestratorService } from './orchestrator.service';
import { LlmService } from './llm.service';

@Module({
  imports: [ConversationsModule],
  controllers: [OrchestratorController],
  providers: [LlmService, OrchestratorService],
  exports: [OrchestratorService],
})
export class OrchestratorModule {}
