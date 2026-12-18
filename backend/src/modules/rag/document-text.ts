import { extname } from 'path';
import { BadRequestException } from '@nestjs/common';
import * as mammoth from 'mammoth';
import { PDFParse } from 'pdf-parse';

/** Extracts plain text from an uploaded document. The extension decides the format. */
export async function extractDocumentText(buffer: Buffer, fileName: string): Promise<string> {
  const ext = extname(fileName).toLowerCase();
  if (!['.pdf', '.docx', '.txt', '.md'].includes(ext)) {
    throw new BadRequestException('Formato no admitido. Usá PDF, Word (.docx) o texto (.txt, .md).');
  }
  try {
    if (ext === '.pdf') return await extractPdf(buffer);
    if (ext === '.docx') return (await mammoth.extractRawText({ buffer })).value;
    return decodeText(buffer);
  } catch {
    throw new BadRequestException(
      'No se pudo leer el archivo. Revisá que no esté dañado ni protegido con contraseña.',
    );
  }
}

async function extractPdf(buffer: Buffer): Promise<string> {
  const parser = new PDFParse({ data: new Uint8Array(buffer) });
  try {
    // Without page markers: they would end up as noise in the search index.
    return (await parser.getText({ pageJoiner: '\n' })).text;
  } finally {
    await parser.destroy();
  }
}

/** UTF-8, falling back to Windows-1252 for files saved by older Windows editors. */
function decodeText(buffer: Buffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder('windows-1252').decode(buffer);
  }
}
