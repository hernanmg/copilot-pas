import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Customer } from '../customers/customer.entity';
import { Insurer } from '../insurers/insurer.entity';
import { Policy } from '../policies/policy.entity';
import { ImportController } from './import.controller';
import { ImportService } from './import.service';

@Module({
  imports: [TypeOrmModule.forFeature([Customer, Policy, Insurer])],
  controllers: [ImportController],
  providers: [ImportService],
})
export class ImportModule {}
