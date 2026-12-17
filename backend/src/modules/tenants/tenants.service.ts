import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Tenant } from './tenant.entity';

@Injectable()
export class TenantsService {
  constructor(
    @InjectRepository(Tenant)
    private readonly repo: Repository<Tenant>,
  ) {}

  /** Only the caller's own tenant; never expose the full registry. */
  findOwn(tenantId: string): Promise<Tenant[]> {
    return this.repo.find({ where: { id: tenantId } });
  }
}

