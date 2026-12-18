import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { RagService } from './rag.service';
import type { RagIndexDocumentInput, RagRetrieveInput } from './contracts/rag.contracts';
import { CurrentTenant } from '../auth/decorators/current-tenant.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { CreateDocumentDto } from './dto/create-document.dto';
import { extractDocumentText } from './document-text';

const MAX_FILE_BYTES = 10 * 1024 * 1024;

@Controller('rag')
export class RagController {
  constructor(private readonly ragService: RagService) {}

  @Get('stats')
  async stats(@CurrentTenant() tenantId: string) {
    return this.ragService.getStats(tenantId);
  }

  @Get('documents')
  listDocuments(@CurrentTenant() tenantId: string) {
    return this.ragService.listDocuments(tenantId);
  }

  @Post('documents')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: MAX_FILE_BYTES, fieldSize: 2 * 1024 * 1024 },
    }),
  )
  async createDocument(
    @CurrentTenant() tenantId: string,
    @CurrentUser() userId: string,
    @Body() dto: CreateDocumentDto,
    @UploadedFile() file?: { buffer: Buffer; originalname: string },
  ) {
    // multer reads multipart file names as latin1.
    const fileName = file && Buffer.from(file.originalname, 'latin1').toString('utf8');
    const text = file ? await extractDocumentText(file.buffer, fileName!) : (dto.text ?? '');
    return this.ragService.createDocument(tenantId, userId, {
      title: dto.title,
      scope: dto.scope,
      text,
      fileName,
    });
  }

  @Delete('documents/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteDocument(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentTenant() tenantId: string,
    @CurrentUser() userId: string,
  ) {
    return this.ragService.softDeleteDocument(tenantId, id, userId);
  }

  @Post('index')
  async index(
    @Body() input: Omit<RagIndexDocumentInput, 'tenantId'>,
    @CurrentTenant() tenantId: string,
  ) {
    return this.ragService.indexDocument({ ...input, tenantId } as RagIndexDocumentInput);
  }

  @Post('retrieve')
  async retrieve(
    @Body() input: RagRetrieveInput,
    @CurrentTenant() tenantId: string,
  ) {
    return this.ragService.retrieve({
      ...input,
      filters: { ...(input.filters || ({} as any)), tenantId },
    });
  }
}
