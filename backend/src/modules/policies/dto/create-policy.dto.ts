import { IsIn, IsOptional, Matches } from 'class-validator';
import { PG_UUID_HEX_RE } from '../../../validation/pg-uuid';
import { insurerIdRule, PolicyTermsDto } from './policy-fields';

export class CreatePolicyDto extends PolicyTermsDto {
  @Matches(PG_UUID_HEX_RE, { message: 'Elegí un cliente' })
  customerId!: string;

  @insurerIdRule
  insurerId!: string;

  @IsOptional()
  @IsIn(['PENDING', 'ACTIVE', 'CANCELLED', 'EXPIRED'], { message: 'El estado no es válido' })
  status?: 'PENDING' | 'ACTIVE' | 'CANCELLED' | 'EXPIRED';
}
