import { randomUUID } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
} from '@nestjs/common';
import { fromBuffer } from 'file-type';
import { getPlainErrorMessage } from '@milkmania/shared';
import { getEnv } from '../config/env';

const ALLOWED_RECEIPT_MIMES = new Map<string, string>([
  ['image/jpeg', 'jpg'],
  ['image/png', 'png'],
  ['image/webp', 'webp'],
  ['application/pdf', 'pdf'],
]);

export interface StoredReceiptFile {
  fileKey: string;
  mimeType: string;
  sizeBytes: number;
}

@Injectable()
export class ReceiptStorageService {
  private getUploadDir(): string {
    const dir = path.resolve(getEnv().UPLOAD_DIR || './uploads/receipts');
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  }

  private resolveSafePath(fileKey: string): string {
    const safeName = path.basename(fileKey);
    if (!safeName || safeName !== fileKey || safeName.includes('..')) {
      throw new NotFoundException({
        code: 'RECEIPT_NOT_FOUND',
        message: getPlainErrorMessage('RECEIPT_NOT_FOUND'),
        userMessage: getPlainErrorMessage('RECEIPT_NOT_FOUND'),
      });
    }
    const dir = this.getUploadDir();
    const resolved = path.resolve(dir, safeName);
    if (!resolved.startsWith(dir + path.sep) && resolved !== dir) {
      throw new NotFoundException({
        code: 'RECEIPT_NOT_FOUND',
        message: getPlainErrorMessage('RECEIPT_NOT_FOUND'),
        userMessage: getPlainErrorMessage('RECEIPT_NOT_FOUND'),
      });
    }
    return resolved;
  }

  async saveValidatedReceipt(
    file: Express.Multer.File | undefined,
  ): Promise<StoredReceiptFile> {
    if (!file || !file.buffer || file.buffer.length === 0) {
      throw new BadRequestException({
        code: 'INVALID_FILE',
        message: getPlainErrorMessage('INVALID_FILE'),
        userMessage: getPlainErrorMessage('INVALID_FILE'),
      });
    }

    const maxBytes = getEnv().MAX_UPLOAD_BYTES;
    if (file.buffer.length > maxBytes) {
      throw new PayloadTooLargeException({
        code: 'FILE_TOO_LARGE',
        message: getPlainErrorMessage('FILE_TOO_LARGE'),
        userMessage: getPlainErrorMessage('FILE_TOO_LARGE'),
      });
    }

    const detected = await fromBuffer(file.buffer).catch(() => undefined);
    if (!detected || !ALLOWED_RECEIPT_MIMES.has(detected.mime)) {
      throw new BadRequestException({
        code: 'INVALID_FILE_TYPE',
        message: getPlainErrorMessage('INVALID_FILE_TYPE'),
        userMessage: getPlainErrorMessage('INVALID_FILE_TYPE'),
      });
    }

    const ext = ALLOWED_RECEIPT_MIMES.get(detected.mime)!;
    const fileKey = `rcpt_${randomUUID()}.${ext}`;
    const fullPath = path.join(this.getUploadDir(), fileKey);
    await fs.promises.writeFile(fullPath, file.buffer);

    return {
      fileKey,
      mimeType: detected.mime,
      sizeBytes: file.buffer.length,
    };
  }

  async openReadStream(
    fileKey: string,
  ): Promise<{ stream: fs.ReadStream; sizeBytes: number }> {
    const fullPath = this.resolveSafePath(fileKey);
    try {
      const stat = await fs.promises.stat(fullPath);
      if (!stat.isFile()) {
        throw new Error('Not a file');
      }
      return {
        stream: fs.createReadStream(fullPath),
        sizeBytes: stat.size,
      };
    } catch {
      throw new NotFoundException({
        code: 'RECEIPT_NOT_FOUND',
        message: getPlainErrorMessage('RECEIPT_NOT_FOUND'),
        userMessage: getPlainErrorMessage('RECEIPT_NOT_FOUND'),
      });
    }
  }

  async deleteQuietly(fileKey: string): Promise<void> {
    try {
      const fullPath = this.resolveSafePath(fileKey);
      await fs.promises.unlink(fullPath);
    } catch {
      // Ignore missing or already-deleted files
    }
  }
}
