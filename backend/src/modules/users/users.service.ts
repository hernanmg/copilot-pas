import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import * as bcrypt from 'bcryptjs';
import { User, UserRole } from './user.entity';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';

export type PublicUser = { id: string; email: string; displayName: string; role: string };

export type ManagedUser = PublicUser & { isActive: boolean; createdAt: Date };

function toManagedUser(u: User): ManagedUser {
  return {
    id: u.id,
    email: u.email,
    displayName: u.displayName,
    role: u.role,
    isActive: u.isActive,
    createdAt: u.createdAt,
  };
}

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly repo: Repository<User>,
  ) {}

  async create(tenantId: string, dto: CreateUserDto): Promise<ManagedUser> {
    const email = dto.email.trim().toLowerCase();
    const existing = await this.repo.findOne({
      where: { tenant: { id: tenantId } as any, email }
    });
    if (existing) throw new ConflictException('Ya hay un usuario con ese email en la agencia');

    const passwordHash = await bcrypt.hash(dto.password, 10);
    const entity = this.repo.create({
      tenant: { id: tenantId } as any,
      email,
      passwordHash,
      role: dto.role,
      displayName: dto.displayName,
      isActive: true
    });
    return toManagedUser(await this.repo.save(entity));
  }

  /** Every user of the tenant, active or not. Never includes the password hash. */
  async listManaged(tenantId: string): Promise<ManagedUser[]> {
    const rows = await this.repo.find({
      where: { tenant: { id: tenantId } as any },
      order: { isActive: 'DESC', displayName: 'ASC' },
    });
    return rows.map(toManagedUser);
  }

  async update(
    tenantId: string,
    actorUserId: string,
    userId: string,
    dto: UpdateUserDto,
  ): Promise<ManagedUser> {
    const user = await this.repo.findOne({
      where: { id: userId, tenant: { id: tenantId } as any },
    });
    if (!user) throw new NotFoundException('Usuario no encontrado');

    // The acting user is always an active admin, so blocking self-lockout also
    // guarantees that the tenant keeps at least one administrator.
    if (userId === actorUserId) {
      if (dto.isActive === false) {
        throw new BadRequestException('No podés desactivar tu propio usuario');
      }
      if (dto.role !== undefined && dto.role !== user.role) {
        throw new BadRequestException('No podés cambiar tu propio rol');
      }
    }

    if (dto.displayName !== undefined) user.displayName = dto.displayName;
    if (dto.role !== undefined) user.role = dto.role;
    if (dto.isActive !== undefined) user.isActive = dto.isActive;
    if (dto.password !== undefined) user.passwordHash = await bcrypt.hash(dto.password, 10);

    return toManagedUser(await this.repo.save(user));
  }

  /** Role of an active user, or null when the user is missing or deactivated. */
  async findActiveRole(tenantId: string, userId: string): Promise<UserRole | null> {
    const user = await this.repo.findOne({
      where: { id: userId, isActive: true, tenant: { id: tenantId } as any },
      select: { id: true, role: true },
    });
    return user?.role ?? null;
  }

  async listActiveByTenant(tenantId: string) {
    const rows = await this.repo
      .createQueryBuilder('u')
      .where('u.tenant_id = :tid', { tid: tenantId })
      .andWhere('u.is_active = :act', { act: true })
      .orderBy('u.displayName', 'ASC')
      .select(['u.id', 'u.email', 'u.displayName', 'u.role'])
      .getMany();
    return rows.map((u) => ({
      id: u.id,
      email: u.email,
      displayName: u.displayName,
      role: u.role,
    }));
  }

  /** Display names, including deactivated users, for showing who did what. */
  async displayNamesById(tenantId: string, userIds: string[]): Promise<Map<string, string>> {
    if (!userIds.length) return new Map();
    const rows = await this.repo.find({
      where: { id: In(userIds), tenant: { id: tenantId } as any },
      select: { id: true, displayName: true },
    });
    return new Map(rows.map((u) => [u.id, u.displayName]));
  }

  async assertUserBelongsToTenant(tenantId: string, userId: string): Promise<void> {
    const n = await this.repo
      .createQueryBuilder('u')
      .where('u.id = :uid', { uid: userId })
      .andWhere('u.tenant_id = :tid', { tid: tenantId })
      .getCount();
    if (!n) throw new BadRequestException('El usuario no pertenece a este tenant');
  }

  async validateLogin(tenantId: string, email: string, password: string): Promise<User | null> {
    const normalized = email.trim().toLowerCase();
    const user = await this.repo.findOne({
      where: { email: normalized, tenant: { id: tenantId } as any },
    });
    if (!user || !user.isActive) return null;
    const ok = await bcrypt.compare(password, user.passwordHash);
    return ok ? user : null;
  }

  async getPublicById(tenantId: string, userId: string): Promise<PublicUser | null> {
    const u = await this.repo.findOne({
      where: { id: userId, tenant: { id: tenantId } as any },
    });
    if (!u) return null;
    return { id: u.id, email: u.email, displayName: u.displayName, role: u.role };
  }
}

