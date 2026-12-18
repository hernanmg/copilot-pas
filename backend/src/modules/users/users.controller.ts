import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { UsersService } from './users.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { CurrentTenant } from '../auth/decorators/current-tenant.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';

@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('me')
  me() {
    return { message: 'Usá GET /auth/me con header Authorization: Bearer <token>' };
  }

  @Roles('BROKER_ADMIN')
  @Get()
  list(@CurrentTenant() tenantId: string) {
    return this.usersService.listManaged(tenantId);
  }

  @Roles('BROKER_ADMIN')
  @Post()
  create(@Body() dto: CreateUserDto, @CurrentTenant() tenantId: string) {
    return this.usersService.create(tenantId, dto);
  }

  @Roles('BROKER_ADMIN')
  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() actorUserId: string,
  ) {
    return this.usersService.update(tenantId, actorUserId, id, dto);
  }
}
