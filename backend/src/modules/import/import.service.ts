import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, In, Repository } from 'typeorm';
import { parse } from 'csv-parse/sync';
import { Customer } from '../customers/customer.entity';
import { Insurer } from '../insurers/insurer.entity';
import { Policy } from '../policies/policy.entity';
import { PG_UUID_HEX_RE } from '../../validation/pg-uuid';
import type { ImportResult, ImportRowError } from './import.types';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const VALID_STATUSES = new Set(['PENDING', 'ACTIVE', 'CANCELLED', 'EXPIRED']);

function isValidDate(s: string): boolean {
  if (!DATE_RE.test(s)) return false;
  return !Number.isNaN(new Date(s).getTime());
}

type DedupKey =
  | { type: 'docnum'; value: string }
  | { type: 'email'; value: string }
  | { type: 'none' };

interface ValidCustomerRow {
  rowNum: number;
  fullName: string;
  documentType?: string;
  documentNumber?: string;
  email?: string;
  phoneWhatsapp?: string;
  dedupKey: DedupKey;
}

@Injectable()
export class ImportService {
  constructor(
    @InjectRepository(Customer)
    private readonly customerRepo: Repository<Customer>,
    @InjectRepository(Policy)
    private readonly policyRepo: Repository<Policy>,
    @InjectRepository(Insurer)
    private readonly insurerRepo: Repository<Insurer>,
  ) {}

  async importCustomers(tenantId: string, buffer: Buffer): Promise<ImportResult> {
    const records = this.parseCsv(buffer);
    const errors: ImportRowError[] = [];
    const validRows: ValidCustomerRow[] = [];

    // --- Pass 1: validate + in-CSV dedup ---
    const seenDocNums = new Set<string>();
    const seenEmails = new Set<string>();

    for (let i = 0; i < records.length; i++) {
      const row = records[i];
      const rowNum = i + 2;

      const fullName = row['fullName']?.trim();
      if (!fullName) {
        errors.push({ row: rowNum, field: 'fullName', message: 'El nombre completo es obligatorio.' });
        continue;
      }

      const documentNumber = row['documentNumber']?.trim() || undefined;
      const email = row['email']?.trim() || undefined;

      // Determine dedup key
      let dedupKey: DedupKey;
      if (documentNumber) {
        dedupKey = { type: 'docnum', value: documentNumber };
      } else if (email) {
        dedupKey = { type: 'email', value: email };
      } else {
        dedupKey = { type: 'none' };
      }

      // Check for duplicates within the same CSV
      if (dedupKey.type === 'docnum' && seenDocNums.has(dedupKey.value)) {
        errors.push({ row: rowNum, field: 'documentNumber', message: `Número de documento "${dedupKey.value}" duplicado en el archivo.` });
        continue;
      }
      if (dedupKey.type === 'email' && seenEmails.has(dedupKey.value)) {
        errors.push({ row: rowNum, field: 'email', message: `Email "${dedupKey.value}" duplicado en el archivo.` });
        continue;
      }

      if (dedupKey.type === 'docnum') seenDocNums.add(dedupKey.value);
      if (dedupKey.type === 'email') seenEmails.add(dedupKey.value);

      validRows.push({
        rowNum,
        fullName,
        documentType: row['documentType']?.trim() || undefined,
        documentNumber,
        email,
        phoneWhatsapp: row['phoneWhatsapp']?.trim() || undefined,
        dedupKey,
      });
    }

    // --- Pass 2: bulk fetch existing customers for dedup ---
    const docNumsToCheck = [...seenDocNums];
    const emailsToCheck = [...seenEmails];

    const dbConditions: FindOptionsWhere<Customer>[] = [];
    if (docNumsToCheck.length) {
      dbConditions.push({ documentNumber: In(docNumsToCheck), tenant: { id: tenantId } as any });
    }
    if (emailsToCheck.length) {
      dbConditions.push({ email: In(emailsToCheck), tenant: { id: tenantId } as any });
    }

    const existingCustomers = dbConditions.length
      ? await this.customerRepo.find({ where: dbConditions })
      : [];

    const dbByDocNum = new Map<string, Customer>();
    const dbByEmail = new Map<string, Customer>();
    for (const c of existingCustomers) {
      if (c.documentNumber) dbByDocNum.set(c.documentNumber, c);
      if (c.email) dbByEmail.set(c.email, c);
    }

    // --- Pass 3: decide insert / update / skip ---
    const toInsert: Partial<Customer>[] = [];
    const toUpdate: Customer[] = [];

    for (const row of validRows) {
      const existing =
        row.dedupKey.type === 'docnum'
          ? dbByDocNum.get(row.dedupKey.value)
          : row.dedupKey.type === 'email'
          ? dbByEmail.get(row.dedupKey.value)
          : undefined;

      if (!existing) {
        toInsert.push({
          fullName: row.fullName,
          documentType: row.documentType,
          documentNumber: row.documentNumber,
          email: row.email,
          phoneWhatsapp: row.phoneWhatsapp,
          tenant: { id: tenantId } as any,
        });
        continue;
      }

      // Existing customer found — check if email changed
      const incomingEmail = row.email ?? null;
      const currentEmail = existing.email ?? null;

      if (incomingEmail !== null && incomingEmail !== currentEmail) {
        existing.email = incomingEmail;
        toUpdate.push(existing);
      } else {
        errors.push({ row: row.rowNum, field: 'documentNumber', message: 'Cliente ya existe y no hubo cambios.' });
      }
    }

    if (toInsert.length) {
      await this.customerRepo.save(toInsert.map((v) => this.customerRepo.create(v)));
    }
    if (toUpdate.length) {
      await this.customerRepo.save(toUpdate);
    }

    return {
      total: records.length,
      succeeded: toInsert.length,
      updated: toUpdate.length,
      failed: records.length - toInsert.length - toUpdate.length,
      errors,
    };
  }

  async importPolicies(tenantId: string, buffer: Buffer): Promise<ImportResult> {
    const records = this.parseCsv(buffer);
    const errors: ImportRowError[] = [];
    const valid: Partial<Policy>[] = [];

    // Resolve document_number → customer UUID in one bulk query
    const docNumSet = new Set<string>();
    for (const row of records) {
      const dn = row['documentNumber']?.trim();
      if (dn) docNumSet.add(dn);
    }

    const customersByDoc = docNumSet.size
      ? await this.customerRepo.find({
          select: ['id', 'documentNumber'],
          where: { documentNumber: In([...docNumSet]), tenant: { id: tenantId } as any },
        })
      : [];
    const docNumToCustomerId = new Map(customersByDoc.map((c) => [c.documentNumber!, c.id]));

    const tenantInsurers = await this.insurerRepo.find({ select: ['id'], where: { tenantId } });
    const tenantInsurerIds = new Set(tenantInsurers.map((ins) => ins.id));

    for (let i = 0; i < records.length; i++) {
      const row = records[i];
      const rowNum = i + 2;
      const rowErrors: ImportRowError[] = [];

      const policyNumber = row['policyNumber']?.trim();
      if (!policyNumber) {
        rowErrors.push({ row: rowNum, field: 'policyNumber', message: 'El número de póliza es obligatorio.' });
      }

      const documentNumber = row['documentNumber']?.trim();
      let customerId: string | undefined;
      if (!documentNumber) {
        rowErrors.push({ row: rowNum, field: 'documentNumber', message: 'El número de documento es obligatorio.' });
      } else {
        customerId = docNumToCustomerId.get(documentNumber);
        if (!customerId) {
          rowErrors.push({
            row: rowNum,
            field: 'documentNumber',
            message: `Cliente con documento ${documentNumber} no encontrado en la cartera.`,
          });
        }
      }

      const startDate = row['startDate']?.trim();
      if (!startDate) {
        rowErrors.push({ row: rowNum, field: 'startDate', message: 'La fecha de inicio es obligatoria.' });
      } else if (!isValidDate(startDate)) {
        rowErrors.push({ row: rowNum, field: 'startDate', message: 'Formato inválido. Usar YYYY-MM-DD.' });
      }

      const endDate = row['endDate']?.trim();
      if (!endDate) {
        rowErrors.push({ row: rowNum, field: 'endDate', message: 'La fecha de fin es obligatoria.' });
      } else if (!isValidDate(endDate)) {
        rowErrors.push({ row: rowNum, field: 'endDate', message: 'Formato inválido. Usar YYYY-MM-DD.' });
      } else if (startDate && isValidDate(startDate) && endDate <= startDate) {
        rowErrors.push({ row: rowNum, field: 'endDate', message: 'La fecha de fin debe ser posterior al inicio.' });
      }

      const statusRaw = row['status']?.trim().toUpperCase();
      const status = statusRaw || 'ACTIVE';
      if (statusRaw && !VALID_STATUSES.has(statusRaw)) {
        rowErrors.push({
          row: rowNum,
          field: 'status',
          message: `Estado inválido "${statusRaw}". Valores: PENDING, ACTIVE, CANCELLED, EXPIRED.`,
        });
      }

      const insurerId = row['insurerId']?.trim() || undefined;
      if (insurerId && !PG_UUID_HEX_RE.test(insurerId)) {
        rowErrors.push({ row: rowNum, field: 'insurerId', message: 'Formato de UUID inválido.' });
      } else if (insurerId && !tenantInsurerIds.has(insurerId.toLowerCase())) {
        rowErrors.push({ row: rowNum, field: 'insurerId', message: 'Aseguradora no encontrada en tu catálogo.' });
      }

      const premiumRaw = row['premium']?.trim();
      if (premiumRaw && Number.isNaN(Number(premiumRaw))) {
        rowErrors.push({ row: rowNum, field: 'premium', message: 'Debe ser un número.' });
      }

      if (rowErrors.length) {
        errors.push(...rowErrors);
        continue;
      }

      valid.push({
        tenantId,
        policyNumber: policyNumber!,
        customerId: customerId as string,
        startDate: startDate!,
        endDate: endDate!,
        status,
        insurerId: insurerId || undefined,
        currency: row['currency']?.trim() || 'ARS',
        premium: premiumRaw || undefined,
      });
    }

    if (valid.length) {
      const entities = valid.map((v) => this.policyRepo.create(v));
      await this.policyRepo.save(entities);
    }

    return {
      total: records.length,
      succeeded: valid.length,
      updated: 0,
      failed: records.length - valid.length,
      errors,
    };
  }

  private parseCsv(buffer: Buffer): Record<string, string>[] {
    try {
      return parse(buffer, {
        columns: true,
        skip_empty_lines: true,
        trim: true,
        bom: true,
      }) as Record<string, string>[];
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Error al parsear CSV';
      throw new Error(`CSV inválido: ${msg}`);
    }
  }
}
