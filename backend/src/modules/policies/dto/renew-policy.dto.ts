import { IsIn, IsOptional } from 'class-validator';
import { insurerIdRule, PolicyTermsDto } from './policy-fields';

export class RenewPolicyDto extends PolicyTermsDto {
  /** Defaults to the insurer of the policy being renewed. */
  @IsOptional()
  @insurerIdRule
  insurerId?: string;

  @IsOptional()
  @IsIn(['PENDING', 'ACTIVE'], { message: 'El estado no es válido' })
  status?: 'PENDING' | 'ACTIVE';
}
