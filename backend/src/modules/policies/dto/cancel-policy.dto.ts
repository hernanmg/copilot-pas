import { Transform } from 'class-transformer';
import { IsISO8601, IsNotEmpty, IsString, Matches, MaxLength } from 'class-validator';
import { DATE_RE, trim } from './policy-fields';

export class CancelPolicyDto {
  /** Calendar date the cancellation takes effect, YYYY-MM-DD, within the policy term. */
  @Matches(DATE_RE, { message: 'La fecha de anulación no es válida' })
  @IsISO8601({ strict: true }, { message: 'La fecha de anulación no es válida' })
  cancelledAt!: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Indicá el motivo de la anulación' })
  @MaxLength(500, { message: 'El motivo no puede superar los 500 caracteres' })
  reason!: string;
}
