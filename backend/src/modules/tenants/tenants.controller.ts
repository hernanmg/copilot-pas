import { Controller, Get } from '@nestjs/common';
import { TenantsService } from './tenants.service';
import { CurrentTenant } from '../auth/decorators/current-tenant.decorator';

@Controller('tenants')
export class TenantsController {
  constructor(private readonly tenantsService: TenantsService) {}

  @Get()
  async list(@CurrentTenant() tenantId: string) {
    return this.tenantsService.findOwn(tenantId);
  }
}

