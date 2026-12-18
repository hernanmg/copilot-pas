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
import { DATE_RE, insurerIdRule, trim } from './policy-fields';

/**
 * Editing; every field is optional. Cancelling goes through POST /policies/:id/cancel,
 * so CANCELLED is not accepted here.
 */
export class PatchPolicyDto {
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @insurerIdRule
  insurerId?: string | null;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'El número de póliza es obligatorio' })
  @MaxLength(60, { message: 'El número de póliza no puede superar los 60 caracteres' })
  policyNumber?: string;

  @IsOptional()
  @Matches(DATE_RE, { message: 'La fecha de inicio no es válida' })
  @IsISO8601({ strict: true }, { message: 'La fecha de inicio no es válida' })
  startDate?: string;

  @IsOptional()
  @Matches(DATE_RE, { message: 'La fecha de fin no es válida' })
  @IsISO8601({ strict: true }, { message: 'La fecha de fin no es válida' })
  endDate?: string;

  @IsOptional()
  @IsIn(['ARS', 'USD'], { message: 'La moneda no es válida' })
  currency?: 'ARS' | 'USD';

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'El premio debe ser un número con hasta 2 decimales' })
  @Min(0, { message: 'El premio no puede ser negativo' })
  @Max(999_999_999_999.99, { message: 'El premio es demasiado alto' })
  premium?: number | null;

  @IsOptional()
  @IsIn(['PENDING', 'ACTIVE', 'EXPIRED'], { message: 'El estado no es válido' })
  status?: 'PENDING' | 'ACTIVE' | 'EXPIRED';
}
