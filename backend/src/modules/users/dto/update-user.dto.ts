import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsString,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import type { UserRole } from '../user.entity';

/** Unlike @IsOptional, rejects explicit nulls: none of these columns is nullable. */
const IfDefined = () => ValidateIf((_, value) => value !== undefined);

export class UpdateUserDto {
  @IfDefined()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty({ message: 'El nombre es obligatorio' })
  @MaxLength(120, { message: 'El nombre no puede superar los 120 caracteres' })
  displayName?: string;

  @IfDefined()
  @IsIn(['BROKER_ADMIN', 'PRODUCER'], { message: 'El rol no es válido' })
  role?: UserRole;

  @IfDefined()
  @IsBoolean()
  isActive?: boolean;

  /** Password reset by an administrator. */
  @IfDefined()
  @IsString()
  @MinLength(8, { message: 'La contraseña debe tener al menos 8 caracteres' })
  @MaxLength(72, { message: 'La contraseña no puede superar los 72 caracteres' })
  password?: string;
}
