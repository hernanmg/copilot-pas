import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Claim } from '../claims/claim.entity';
import { Customer } from '../customers/customer.entity';
import { Policy } from '../policies/policy.entity';
import { UsersModule } from '../users/users.module';
import { ApprovalRequest } from './approval-request.entity';
import { WorkTask } from './work-task.entity';
import { ProducerWorkflowController } from './producer-workflow.controller';
import { ProducerWorkflowService } from './producer-workflow.service';

@Module({
  imports: [TypeOrmModule.forFeature([ApprovalRequest, WorkTask, Customer, Policy, Claim]), UsersModule],
  controllers: [ProducerWorkflowController],
  providers: [ProducerWorkflowService],
  exports: [ProducerWorkflowService],
})
export class ProducerWorkflowModule {}
