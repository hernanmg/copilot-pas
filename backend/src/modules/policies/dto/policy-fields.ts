import { Transform } from 'class-transformer';
import {
  IsIn,
  IsISO8601,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { PG_UUID_HEX_RE } from '../../../validation/pg-uuid';

export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** Fields shared by creating, editing and renewing a policy. */
export class PolicyTermsDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'El número de póliza es obligatorio' })
  @MaxLength(60, { message: 'El número de póliza no puede superar los 60 caracteres' })
  policyNumber!: string;

  /** Calendar date, YYYY-MM-DD. */
  @Matches(DATE_RE, { message: 'La fecha de inicio no es válida' })
  @IsISO8601({ strict: true }, { message: 'La fecha de inicio no es válida' })
  startDate!: string;

  /** Calendar date, YYYY-MM-DD. Must be after startDate. */
  @Matches(DATE_RE, { message: 'La fecha de fin no es válida' })
  @IsISO8601({ strict: true }, { message: 'La fecha de fin no es válida' })
  endDate!: string;

  @IsOptional()
  @IsIn(['ARS', 'USD'], { message: 'La moneda no es válida' })
  currency?: 'ARS' | 'USD';

  /** Column is NUMERIC(14,2). null clears it. */
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'El premio debe ser un número con hasta 2 decimales' })
  @Min(0, { message: 'El premio no puede ser negativo' })
  @Max(999_999_999_999.99, { message: 'El premio es demasiado alto' })
  premium?: number | null;
}

export const insurerIdRule = Matches(PG_UUID_HEX_RE, { message: 'Elegí una aseguradora' });
