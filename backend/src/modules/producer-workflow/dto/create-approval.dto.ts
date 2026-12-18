import { Transform } from 'class-transformer';
import {
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { PG_UUID_HEX_RE } from '../../../validation/pg-uuid';

export const APPROVAL_KINDS = ['QUOTE', 'ENDORSEMENT', 'CLAIM_APPROVAL'] as const;
export type ApprovalKind = (typeof APPROVAL_KINDS)[number];

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/**
 * Each kind needs the record it is about: QUOTE → customerId,
 * ENDORSEMENT → policyId, CLAIM_APPROVAL → claimId (checked in the service).
 */
export class CreateApprovalDto {
  @IsIn(APPROVAL_KINDS, { message: 'El tipo de solicitud no es válido' })
  kind!: ApprovalKind;

  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'El título es obligatorio' })
  @MaxLength(200, { message: 'El título no puede superar los 200 caracteres' })
  title!: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(60, { message: 'La referencia no puede superar los 60 caracteres' })
  reference?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(1000, { message: 'El detalle no puede superar los 1000 caracteres' })
  notes?: string;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'El importe debe ser un número con hasta 2 decimales' })
  @Min(0, { message: 'El importe no puede ser negativo' })
  @Max(999_999_999_999.99, { message: 'El importe es demasiado alto' })
  amount?: number;

  @IsOptional()
  @IsIn(['ARS', 'USD'], { message: 'La moneda no es válida' })
  currency?: 'ARS' | 'USD';

  @IsOptional()
  @Matches(PG_UUID_HEX_RE, { message: 'Elegí un cliente' })
  customerId?: string;

  @IsOptional()
  @Matches(PG_UUID_HEX_RE, { message: 'Elegí una póliza' })
  policyId?: string;

  @IsOptional()
  @Matches(PG_UUID_HEX_RE, { message: 'Elegí un siniestro' })
  claimId?: string;
}
