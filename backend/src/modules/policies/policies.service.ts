import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Not, QueryFailedError, Repository } from 'typeorm';
import { Customer } from '../customers/customer.entity';
import { Insurer } from '../insurers/insurer.entity';
import { Policy } from './policy.entity';
import type { CreatePolicyDto } from './dto/create-policy.dto';
import type { PatchPolicyDto } from './dto/patch-policy.dto';
import type { RenewPolicyDto } from './dto/renew-policy.dto';
import type { CancelPolicyDto } from './dto/cancel-policy.dto';

type PolicyListRow = Policy & { insurer?: { id: string; name: string; code?: string | null } | null };

const PG_UNIQUE_VIOLATION = '23505';
const RENEWAL_UNIQUE_INDEX = 'policies_renewed_from_live_uidx';

type PolicyRef = { id: string; policyNumber: string };
/** Policy with the policies it renews and that renew it, as shown in the list. */
export type PolicyWithLinks = Policy & { renewedFrom: PolicyRef | null; renewedBy: PolicyRef | null };

function assertTerm(startDate: string, endDate: string) {
  // ISO dates compare correctly as strings.
  if (endDate <= startDate) {
    throw new BadRequestException('La fecha de fin tiene que ser posterior a la de inicio');
  }
}

const POLICY_STATUSES = new Set(['PENDING', 'ACTIVE', 'CANCELLED', 'EXPIRED']);

@Injectable()
export class PoliciesService {
  constructor(
    @InjectRepository(Policy)
    private readonly policiesRepo: Repository<Policy>,
    @InjectRepository(Customer)
    private readonly customersRepo: Repository<Customer>,
    @InjectRepository(Insurer)
    private readonly insurersRepo: Repository<Insurer>,
  ) {}

  async list(tenantId: string): Promise<PolicyWithLinks[]> {
    const rows = await this.policiesRepo.find({
      where: { tenantId },
      order: { createdAt: 'DESC' },
      take: 100,
    });
    return this.withLinks(tenantId, rows);
  }

  /** Adds the renewed policy and the live renewal of each row. */
  private async withLinks(tenantId: string, rows: Policy[]): Promise<PolicyWithLinks[]> {
    if (rows.length === 0) return [];
    const ids = rows.map((r) => r.id);
    const parentIds = [...new Set(rows.map((r) => r.renewedFromId).filter(Boolean))] as string[];
    const [renewals, parents] = await Promise.all([
      this.policiesRepo.find({
        select: { id: true, policyNumber: true, renewedFromId: true },
        where: { tenantId, renewedFromId: In(ids), status: Not('CANCELLED') },
      }),
      parentIds.length
        ? this.policiesRepo.find({
            select: { id: true, policyNumber: true },
            where: { tenantId, id: In(parentIds) },
          })
        : Promise.resolve([] as Policy[]),
    ]);
    const renewalOf = new Map(renewals.map((r) => [r.renewedFromId!, r]));
    const parentById = new Map(parents.map((p) => [p.id, p]));
    const ref = (p?: Policy): PolicyRef | null => (p ? { id: p.id, policyNumber: p.policyNumber } : null);
    return rows.map((r) => ({
      ...r,
      renewedFrom: ref(r.renewedFromId ? parentById.get(r.renewedFromId) : undefined),
      renewedBy: ref(renewalOf.get(r.id)),
    }));
  }

  private async findOwned(tenantId: string, policyId: string): Promise<Policy> {
    const pol = await this.policiesRepo.findOne({ where: { id: policyId, tenantId } });
    if (!pol) throw new NotFoundException('Póliza no encontrada');
    return pol;
  }

  /** Saves, turning unique-index violations into readable 409s. */
  private async saveChecked(entity: Policy): Promise<Policy> {
    try {
      return await this.policiesRepo.save(entity);
    } catch (e: unknown) {
      if (e instanceof QueryFailedError && e.driverError?.code === PG_UNIQUE_VIOLATION) {
        if (e.driverError?.constraint === RENEWAL_UNIQUE_INDEX) {
          throw new ConflictException('Esta póliza ya tiene una renovación');
        }
        throw new ConflictException(`Ya existe una póliza con el número ${entity.policyNumber}`);
      }
      throw e;
    }
  }

  async listForCustomer(tenantId: string, customerId: string, status?: string): Promise<PolicyListRow[]> {
    let rows = await this.policiesRepo.find({
      where: { tenantId, customerId },
      order: { createdAt: 'DESC' },
      take: 200,
    });
    const st = status?.trim().toUpperCase();
    if (st && POLICY_STATUSES.has(st)) {
      rows = rows.filter((r) => r.status === st);
    }
    const insurerIds = [...new Set(rows.map((r) => r.insurerId).filter(Boolean))] as string[];
    const insurers = insurerIds.length
      ? await this.insurersRepo.find({ where: insurerIds.map((id) => ({ id, tenantId })) as any })
      : [];
    const byId = new Map(insurers.map((i) => [i.id, i]));
    const mapped = rows.map((p) => {
      const ins = p.insurerId ? byId.get(p.insurerId) : undefined;
      return {
        ...p,
        insurer: ins ? { id: ins.id, name: ins.name, code: ins.code ?? null } : null,
      };
    });
    mapped.sort((a, b) => {
      const ao = a.status === 'ACTIVE' ? 0 : 1;
      const bo = b.status === 'ACTIVE' ? 0 : 1;
      if (ao !== bo) return ao - bo;
      return a.policyNumber.localeCompare(b.policyNumber);
    });
    return mapped;
  }

  async create(tenantId: string, dto: CreatePolicyDto): Promise<Policy> {
    assertTerm(dto.startDate, dto.endDate);

    const [customer, insurer] = await Promise.all([
      this.customersRepo.findOne({
        where: { id: dto.customerId, tenant: { id: tenantId } as any },
      }),
      this.insurersRepo.findOne({ where: { id: dto.insurerId, tenantId } }),
    ]);
    if (!customer) throw new NotFoundException('Cliente no encontrado');
    if (!insurer) throw new NotFoundException('Aseguradora no encontrada');

    const entity = this.policiesRepo.create({
      tenantId,
      customerId: customer.id,
      insurerId: insurer.id,
      policyNumber: dto.policyNumber,
      status: dto.status ?? 'ACTIVE',
      startDate: dto.startDate,
      endDate: dto.endDate,
      currency: dto.currency ?? 'ARS',
      premium: dto.premium?.toFixed(2),
      // Created already cancelled (e.g. loading history): take effect from the start.
      cancelledAt: dto.status === 'CANCELLED' ? dto.startDate : null,
    });
    return this.saveChecked(entity);
  }

  async createDemo(tenantId: string, customerId: string): Promise<Policy> {
    const customer = await this.customersRepo.findOne({
      where: { id: customerId, tenant: { id: tenantId } as any },
    });
    if (!customer) {
      throw new BadRequestException(
        'customerId no existe para este tenant. Creá/seleccioná un cliente real antes de crear una póliza demo.',
      );
    }

    const now = new Date();
    const startDate = now.toISOString().slice(0, 10);
    const end = new Date(now);
    end.setFullYear(end.getFullYear() + 1);
    const endDate = end.toISOString().slice(0, 10);
    const policyNumber = `DEMO-${Date.now()}`;

    const entity = this.policiesRepo.create({
      tenantId,
      customerId,
      policyNumber,
      status: 'ACTIVE',
      startDate,
      endDate,
      currency: 'ARS',
    });
    return this.policiesRepo.save(entity);
  }

  async patchPolicy(tenantId: string, policyId: string, dto: PatchPolicyDto): Promise<Policy> {
    const pol = await this.findOwned(tenantId, policyId);
    if (pol.status === 'CANCELLED') {
      throw new ConflictException('La póliza está anulada y ya no se puede editar');
    }

    if (dto.insurerId !== undefined) {
      if (dto.insurerId === null) {
        pol.insurerId = undefined;
      } else {
        const ins = await this.insurersRepo.findOne({ where: { id: dto.insurerId, tenantId } });
        if (!ins) throw new NotFoundException('Aseguradora no encontrada');
        pol.insurerId = ins.id;
      }
    }
    if (dto.policyNumber !== undefined) pol.policyNumber = dto.policyNumber;
    if (dto.startDate !== undefined) pol.startDate = dto.startDate;
    if (dto.endDate !== undefined) pol.endDate = dto.endDate;
    if (dto.currency !== undefined) pol.currency = dto.currency;
    if (dto.premium !== undefined) pol.premium = dto.premium === null ? null : dto.premium.toFixed(2);
    if (dto.status !== undefined) pol.status = dto.status;
    assertTerm(pol.startDate, pol.endDate);

    return this.saveChecked(pol);
  }

  async cancelPolicy(tenantId: string, userId: string, policyId: string, dto: CancelPolicyDto): Promise<Policy> {
    const pol = await this.findOwned(tenantId, policyId);
    if (pol.status === 'CANCELLED') {
      throw new ConflictException('La póliza ya está anulada');
    }
    if (dto.cancelledAt < pol.startDate || dto.cancelledAt > pol.endDate) {
      throw new BadRequestException('La fecha de anulación tiene que estar dentro de la vigencia de la póliza');
    }
    pol.status = 'CANCELLED';
    pol.cancelledAt = dto.cancelledAt;
    pol.cancellationReason = dto.reason;
    pol.cancelledBy = userId;
    return this.policiesRepo.save(pol);
  }

  /** Creates the next term of a policy, linked to it. The original keeps its own status. */
  async renewPolicy(tenantId: string, policyId: string, dto: RenewPolicyDto): Promise<Policy> {
    const pol = await this.findOwned(tenantId, policyId);
    if (pol.status === 'CANCELLED') {
      throw new ConflictException('No se puede renovar una póliza anulada');
    }
    assertTerm(dto.startDate, dto.endDate);
    if (dto.endDate <= pol.endDate) {
      throw new BadRequestException(
        'La renovación tiene que terminar después del fin de vigencia de la póliza actual',
      );
    }

    let insurerId = pol.insurerId;
    if (dto.insurerId) {
      const ins = await this.insurersRepo.findOne({ where: { id: dto.insurerId, tenantId } });
      if (!ins) throw new NotFoundException('Aseguradora no encontrada');
      insurerId = ins.id;
    }
    if (!insurerId) throw new BadRequestException('Elegí una aseguradora');

    // Checked here for a clear message; the partial unique index covers concurrent requests.
    const existing = await this.policiesRepo.findOne({
      where: { tenantId, renewedFromId: pol.id, status: Not('CANCELLED') },
    });
    if (existing) {
      throw new ConflictException(`Esta póliza ya se renovó con el número ${existing.policyNumber}`);
    }

    const entity = this.policiesRepo.create({
      tenantId,
      customerId: pol.customerId,
      producerId: pol.producerId,
      productId: pol.productId,
      insurerId,
      renewedFromId: pol.id,
      policyNumber: dto.policyNumber,
      status: dto.status ?? 'ACTIVE',
      startDate: dto.startDate,
      endDate: dto.endDate,
      currency: dto.currency ?? pol.currency,
      premium: dto.premium == null ? undefined : dto.premium.toFixed(2),
    });
    return this.saveChecked(entity);
  }

  /** Active policies ending in the next N days that are not renewed yet (renewal alerts). */
  async summary(tenantId: string, windowDays = 30) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const end = new Date(today);
    end.setDate(end.getDate() + windowDays);
    const todayStr = today.toISOString().slice(0, 10);
    const endStr = end.toISOString().slice(0, 10);

    const renewingWithinWindow = await this.policiesRepo
      .createQueryBuilder('p')
      .where('p.tenant_id = :tid', { tid: tenantId })
      .andWhere('p.status = :st', { st: 'ACTIVE' })
      .andWhere('p.end_date >= :from', { from: todayStr })
      .andWhere('p.end_date <= :to', { to: endStr })
      // Already renewed: nothing left to do.
      .andWhere(
        "NOT EXISTS (SELECT 1 FROM policies r WHERE r.renewed_from_id = p.id AND r.status <> 'CANCELLED')",
      )
      .getCount();

    const activeTotal = await this.policiesRepo.count({
      where: { tenantId, status: 'ACTIVE' },
    });

    return {
      activeTotal,
      renewingWithinWindow,
      windowDays,
      from: todayStr,
      to: endStr,
    };
  }
}

