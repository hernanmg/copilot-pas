import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { AccessTokenPayload, verifyAccessToken } from '../jwt.util';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { ROLES_KEY } from '../decorators/roles.decorator';
import { UsersService } from '../../users/users.service';
import type { UserRole } from '../../users/user.entity';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly users: UsersService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest<Request & { jwtPayload: AccessTokenPayload }>();
    const token = req.headers.authorization?.replace(/^Bearer\s+/i, '').trim();

    if (!token) {
      throw new UnauthorizedException('Falta Authorization: Bearer <token>');
    }

    const secret = process.env.JWT_SECRET ?? 'dev-only-cambiar-JWT_SECRET-en-produccion';
    try {
      req.jwtPayload = verifyAccessToken(token, secret);
    } catch {
      throw new UnauthorizedException('Token inválido o expirado');
    }

    // Tokens live for days, so role and active flag are read from the database:
    // deactivating a user or changing their role applies on the next request.
    const { sub, tid } = req.jwtPayload;
    const role = await this.users.findActiveRole(tid, sub);
    if (!role) {
      throw new UnauthorizedException('El usuario no existe o está desactivado');
    }

    const allowed = this.reflector.getAllAndOverride<UserRole[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (allowed?.length && !allowed.includes(role)) {
      throw new ForbiddenException('Solo un administrador de la agencia puede hacer esto');
    }
    return true;
  }
}
