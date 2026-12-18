import { Transform } from 'class-transformer';
import { IsIn, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

/** Scopes a user can pick; the rest are written by the system. */
export const USER_DOCUMENT_SCOPES = [
  'FAQ',
  'PLAYBOOK',
  'POLICY_DOCUMENT',
  'INSURER_CONDITIONS',
  'GENERIC_KB',
] as const;

/** Multipart body: either `text` or an attached `file`. */
export class CreateDocumentDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty({ message: 'El título es obligatorio' })
  @MaxLength(200, { message: 'El título no puede superar los 200 caracteres' })
  title!: string;

  @IsIn(USER_DOCUMENT_SCOPES, { message: 'El tipo de documento no es válido' })
  scope!: (typeof USER_DOCUMENT_SCOPES)[number];

  @IsOptional()
  @IsString()
  text?: string;
}
