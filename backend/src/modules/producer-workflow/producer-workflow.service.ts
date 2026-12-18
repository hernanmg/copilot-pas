import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Claim } from '../claims/claim.entity';
import { Customer } from '../customers/customer.entity';
import { Policy } from '../policies/policy.entity';
import { UsersService } from '../users/users.service';
import { ApprovalRequest } from './approval-request.entity';
import { WorkTask } from './work-task.entity';
import type { CreateApprovalDto } from './dto/create-approval.dto';
import type { CreateTaskDto } from './dto/create-task.dto';
import type { UpdateTaskDto } from './dto/update-task.dto';

export type ProducerMetricsDto = {
  pendingApprovals: number;
  slaOverdue: number;
  openTasks: number;
};

/** Shape stored in approval_requests.metadata. Every key is optional: old rows have fewer. */
type ApprovalMetadata = {
  customer_id?: string;
  policy_id?: string;
  claim_id?: string;
  estimated_amount?: number;
  currency?: string;
  notes?: string;
  requested_by?: string;
  decided_by?: string;
  decided_at?: string;
};

export type ApprovalView = {
  id: string;
  kind: string;
  status: string;
  title: string;
  reference: string | null;
  notes: string | null;
  amount: number | null;
  currency: string | null;
  customerName: string | null;
  policyNumber: string | null;
  claimId: string | null;
  requestedByName: string | null;
  decidedByName: string | null;
  decidedAt: string | null;
  createdAt: Date;
};

@Injectable()
export class ProducerWorkflowService {
  constructor(
    @InjectRepository(ApprovalRequest)
    private readonly approvalRepo: Repository<ApprovalRequest>,
    @InjectRepository(WorkTask)
    private readonly taskRepo: Repository<WorkTask>,
    @InjectRepository(Customer)
    private readonly customersRepo: Repository<Customer>,
    @InjectRepository(Policy)
    private readonly policiesRepo: Repository<Policy>,
    @InjectRepository(Claim)
    private readonly claimsRepo: Repository<Claim>,
    private readonly usersService: UsersService,
  ) {}

  async getMetrics(tenantId: string): Promise<ProducerMetricsDto> {
    const now = new Date();

    const pendingApprovals = await this.approvalRepo.count({
      where: { tenantId, status: 'PENDING' },
    });

    const slaOverdue = await this.taskRepo
      .createQueryBuilder('t')
      .where('t.tenant_id = :tenantId', { tenantId })
      .andWhere('t.status IN (:...open)', { open: ['OPEN', 'IN_PROGRESS'] })
      .andWhere('t.due_at IS NOT NULL')
      .andWhere('t.due_at < :now', { now })
      .getCount();

    const openTasks = await this.taskRepo
      .createQueryBuilder('t')
      .where('t.tenant_id = :tenantId', { tenantId })
      .andWhere('t.status IN (:...st)', { st: ['OPEN', 'IN_PROGRESS'] })
      .getCount();

    return { pendingApprovals, slaOverdue, openTasks };
  }

  async listApprovals(tenantId: string): Promise<ApprovalView[]> {
    const rows = await this.approvalRepo.find({
      where: { tenantId },
      order: { createdAt: 'DESC' },
    });
    return this.toApprovalViews(tenantId, rows);
  }

  async createApproval(
    tenantId: string,
    userId: string,
    dto: CreateApprovalDto,
  ): Promise<ApprovalView> {
    const related = await this.resolveApprovalSubject(tenantId, dto);
    const metadata: ApprovalMetadata = {
      ...related,
      ...(dto.amount !== undefined && dto.amount !== null
        ? { estimated_amount: dto.amount, currency: dto.currency ?? 'ARS' }
        : {}),
      ...(dto.notes ? { notes: dto.notes } : {}),
      requested_by: userId,
    };
    const row = await this.approvalRepo.save(
      this.approvalRepo.create({
        tenantId,
        kind: dto.kind,
        status: 'PENDING',
        title: dto.title,
        reference: dto.reference || null,
        metadata,
      }),
    );
    return (await this.toApprovalViews(tenantId, [row]))[0];
  }

  /**
   * Finds, inside the tenant, the record the request is about. Customer and
   * policy are derived from it, so a request never mixes unrelated records.
   */
  private async resolveApprovalSubject(
    tenantId: string,
    dto: CreateApprovalDto,
  ): Promise<ApprovalMetadata> {
    if (dto.kind === 'QUOTE') {
      if (!dto.customerId) throw new BadRequestException('Elegí el cliente de la cotización');
      const customer = await this.customersRepo.findOne({
        where: { id: dto.customerId, tenant: { id: tenantId } },
      });
      if (!customer) throw new NotFoundException('Cliente no encontrado');
      return { customer_id: customer.id };
    }

    if (dto.kind === 'ENDORSEMENT') {
      if (!dto.policyId) throw new BadRequestException('Elegí la póliza del endoso');
      const policy = await this.policiesRepo.findOne({ where: { id: dto.policyId, tenantId } });
      if (!policy) throw new NotFoundException('Póliza no encontrada');
      return { customer_id: policy.customerId, policy_id: policy.id };
    }

    if (!dto.claimId) throw new BadRequestException('Elegí el siniestro');
    const claim = await this.claimsRepo.findOne({ where: { id: dto.claimId, tenantId } });
    if (!claim) throw new NotFoundException('Siniestro no encontrado');
    return { customer_id: claim.customerId, policy_id: claim.policyId, claim_id: claim.id };
  }

  private async toApprovalViews(
    tenantId: string,
    rows: ApprovalRequest[],
  ): Promise<ApprovalView[]> {
    const metas = rows.map((r) => (r.metadata ?? {}) as ApprovalMetadata);
    const ids = (pick: (m: ApprovalMetadata) => string | undefined) =>
      [...new Set(metas.map(pick).filter((v): v is string => !!v))];

    // Older rows only carry claim_id: customer and policy come from the claim.
    const claimIds = ids((m) => m.claim_id);
    const claims = claimIds.length
      ? await this.claimsRepo.find({ where: { tenantId, id: In(claimIds) } })
      : [];
    const claimById = new Map(claims.map((c) => [c.id, c]));
    const customerIdOf = (m: ApprovalMetadata) =>
      m.customer_id ?? claimById.get(m.claim_id ?? '')?.customerId;
    const policyIdOf = (m: ApprovalMetadata) =>
      m.policy_id ?? claimById.get(m.claim_id ?? '')?.policyId;

    const customerIds = ids(customerIdOf);
    const policyIds = ids(policyIdOf);
    const [customers, policies, userNames] = await Promise.all([
      customerIds.length
        ? this.customersRepo.find({ where: { tenant: { id: tenantId }, id: In(customerIds) } })
        : [],
      policyIds.length
        ? this.policiesRepo.find({ where: { tenantId, id: In(policyIds) } })
        : [],
      this.usersService.displayNamesById(tenantId, [
        ...ids((m) => m.requested_by),
        ...ids((m) => m.decided_by),
      ]),
    ]);
    const customerName = new Map(customers.map((c) => [c.id, c.fullName]));
    const policyNumber = new Map(policies.map((p) => [p.id, p.policyNumber]));

    return rows.map((r, i) => {
      const m = metas[i];
      return {
        id: r.id,
        kind: r.kind,
        status: r.status,
        title: r.title,
        reference: r.reference ?? null,
        notes: m.notes ?? null,
        amount: m.estimated_amount ?? null,
        currency: m.currency ?? null,
        customerName: customerName.get(customerIdOf(m) ?? '') ?? null,
        policyNumber: policyNumber.get(policyIdOf(m) ?? '') ?? null,
        claimId: claimById.has(m.claim_id ?? '') ? m.claim_id! : null,
        requestedByName: userNames.get(m.requested_by ?? '') ?? null,
        decidedByName: userNames.get(m.decided_by ?? '') ?? null,
        decidedAt: m.decided_at ?? null,
        createdAt: r.createdAt,
      };
    });
  }

  async listTasks(tenantId: string, overdueOnly?: boolean) {
    const qb = this.taskRepo
      .createQueryBuilder('t')
      .where('t.tenant_id = :tenantId', { tenantId })
      .andWhere('t.status IN (:...st)', { st: ['OPEN', 'IN_PROGRESS'] })
      .orderBy('t.due_at', 'ASC')
      .addOrderBy('t.created_at', 'DESC');

    if (overdueOnly) {
      const now = new Date();
      qb.andWhere('t.due_at IS NOT NULL').andWhere('t.due_at < :now', { now });
    }

    return qb.getMany();
  }

  async decideApproval(
    tenantId: string,
    userId: string,
    id: string,
    status: 'APPROVED' | 'REJECTED',
  ): Promise<ApprovalView> {
    const row = await this.approvalRepo.findOne({ where: { id, tenantId } });
    if (!row) throw new NotFoundException('Solicitud no encontrada');
    if (row.status !== 'PENDING') {
      throw new BadRequestException('Esta solicitud ya fue resuelta');
    }
    row.status = status;
    row.metadata = {
      ...row.metadata,
      decided_by: userId,
      decided_at: new Date().toISOString(),
    };
    await this.approvalRepo.save(row);
    return (await this.toApprovalViews(tenantId, [row]))[0];
  }

  async createTask(tenantId: string, dto: CreateTaskDto): Promise<WorkTask> {
    const task = this.taskRepo.create({
      tenantId,
      title: dto.title,
      type: dto.type?.trim() || 'TASK',
      status: 'OPEN',
      dueAt: dto.dueAt ? new Date(dto.dueAt) : null,
      description: dto.description ?? null,
    });
    return this.taskRepo.save(task);
  }

  async updateTask(tenantId: string, id: string, dto: UpdateTaskDto) {
    const task = await this.taskRepo.findOne({ where: { id, tenantId } });
    if (!task) throw new NotFoundException('Tarea no encontrada');

    if (dto.assigneeUserId !== undefined) {
      if (dto.assigneeUserId === null) {
        task.assigneeUserId = null;
      } else {
        await this.usersService.assertUserBelongsToTenant(tenantId, dto.assigneeUserId);
        task.assigneeUserId = dto.assigneeUserId;
      }
    }

    if (dto.status !== undefined) {
      task.status = dto.status;
    }

    if (dto.dueAt !== undefined) {
      if (dto.dueAt === null) {
        task.dueAt = null;
      } else {
        task.dueAt = new Date(dto.dueAt);
      }
    }

    if (dto.type !== undefined) {
      task.type = dto.type;
    }

    return this.taskRepo.save(task);
  }

  listAssignableUsers(tenantId: string) {
    return this.usersService.listActiveByTenant(tenantId);
  }
}
