import {
  BadRequestException,
  Controller,
  HttpCode,
  HttpStatus,
  InternalServerErrorException,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { CurrentTenant } from '../auth/decorators/current-tenant.decorator';
import { ImportService } from './import.service';

interface MulterFile {
  buffer: Buffer;
  originalname: string;
  mimetype: string;
  size: number;
}

@Controller('import')
export class ImportController {
  constructor(private readonly importService: ImportService) {}

  @Post('customers')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage() }))
  async importCustomers(
    @CurrentTenant() tenantId: string,
    @UploadedFile() file: MulterFile | undefined,
  ) {
    if (!file) throw new BadRequestException('Se requiere un archivo CSV en el campo "file".');
    try {
      return await this.importService.importCustomers(tenantId, file.buffer);
    } catch (e: unknown) {
      throw new InternalServerErrorException(e instanceof Error ? e.message : 'Error al importar');
    }
  }

  @Post('policies')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage() }))
  async importPolicies(
    @CurrentTenant() tenantId: string,
    @UploadedFile() file: MulterFile | undefined,
  ) {
    if (!file) throw new BadRequestException('Se requiere un archivo CSV en el campo "file".');
    try {
      return await this.importService.importPolicies(tenantId, file.buffer);
    } catch (e: unknown) {
      throw new InternalServerErrorException(e instanceof Error ? e.message : 'Error al importar');
    }
  }
}
