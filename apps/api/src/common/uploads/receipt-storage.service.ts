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
import sharp from 'sharp';
import { getPlainErrorMessage } from '@milkmania/shared';
import { getEnv } from '../config/env';

const ALLOWED_RECEIPT_MIMES = new Map<string, string>([
  ['image/jpeg', 'jpg'],
  ['image/png', 'png'],
  ['image/webp', 'webp'],
  ['application/pdf', 'pdf'],
]);

const ALLOWED_IMAGE_ONLY_MIMES = new Map<string, string>([
  ['image/jpeg', 'jpg'],
  ['image/png', 'png'],
  ['image/webp', 'webp'],
]);

const EXT_TO_IMAGE_MIME = new Map<string, string>([
  ['jpg', 'image/jpeg'],
  ['png', 'image/png'],
  ['webp', 'image/webp'],
]);

const CATALOG_IMAGE_KEY_REGEX = /^cat_[0-9a-f-]{36}\.(jpg|png|webp)$/;
const MAX_INPUT_PIXELS = 25_000_000;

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

  /**
   * Re-encodes raster images through sharp to strip EXIF/GPS/XMP metadata
   * and reject corrupt or polyglot payloads.
   */
  private async sanitizeImageBuffer(
    rawBuffer: Buffer,
    mime: string,
  ): Promise<Buffer> {
    try {
      const pipeline = sharp(rawBuffer, {
        failOn: 'error',
        limitInputPixels: MAX_INPUT_PIXELS,
      }).rotate();

      if (mime === 'image/jpeg') {
        return await pipeline.jpeg({ quality: 88, mozjpeg: true }).toBuffer();
      }
      if (mime === 'image/png') {
        return await pipeline.png({ compressionLevel: 8 }).toBuffer();
      }
      if (mime === 'image/webp') {
        return await pipeline.webp({ quality: 86 }).toBuffer();
      }
      throw new Error('Unsupported image mime');
    } catch {
      throw new BadRequestException({
        code: 'INVALID_FILE_TYPE',
        message: getPlainErrorMessage('INVALID_FILE_TYPE'),
        userMessage: getPlainErrorMessage('INVALID_FILE_TYPE'),
      });
    }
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

    const outputBuffer =
      detected.mime === 'application/pdf'
        ? file.buffer
        : await this.sanitizeImageBuffer(file.buffer, detected.mime);

    const ext = ALLOWED_RECEIPT_MIMES.get(detected.mime)!;
    const fileKey = `rcpt_${randomUUID()}.${ext}`;
    const fullPath = path.join(this.getUploadDir(), fileKey);
    await fs.promises.writeFile(fullPath, outputBuffer);

    return {
      fileKey,
      mimeType: detected.mime,
      sizeBytes: outputBuffer.length,
    };
  }

  /**
   * Image-only validated storage (JPG/PNG/WebP with EXIF stripping, never PDFs).
   * Used by customer reviews and other inline-rendered user media.
   */
  async saveValidatedImageOnly(
    file: Express.Multer.File | undefined,
  ): Promise<StoredReceiptFile> {
    if (!file || !file.buffer || file.buffer.length === 0) {
      throw new BadRequestException({
        code: 'INVALID_FILE',
        message: getPlainErrorMessage('INVALID_FILE'),
        userMessage: getPlainErrorMessage('INVALID_FILE'),
      });
    }

    const maxBytes = Math.min(getEnv().MAX_UPLOAD_BYTES, 10 * 1024 * 1024);
    if (file.buffer.length > maxBytes) {
      throw new PayloadTooLargeException({
        code: 'FILE_TOO_LARGE',
        message: getPlainErrorMessage('FILE_TOO_LARGE'),
        userMessage: getPlainErrorMessage('FILE_TOO_LARGE'),
      });
    }

    const detected = await fromBuffer(file.buffer).catch(() => undefined);
    if (!detected || !ALLOWED_IMAGE_ONLY_MIMES.has(detected.mime)) {
      throw new BadRequestException({
        code: 'INVALID_FILE_TYPE',
        message: 'Only JPG, PNG, or WebP images are supported.',
        userMessage: 'Only JPG, PNG, or WebP images are supported.',
      });
    }

    const outputBuffer = await this.sanitizeImageBuffer(file.buffer, detected.mime);
    const ext = ALLOWED_IMAGE_ONLY_MIMES.get(detected.mime)!;
    const fileKey = `rcpt_${randomUUID()}.${ext}`;
    const fullPath = path.join(this.getUploadDir(), fileKey);
    await fs.promises.writeFile(fullPath, outputBuffer);

    return {
      fileKey,
      mimeType: detected.mime,
      sizeBytes: outputBuffer.length,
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

  private getCatalogDir(): string {
    const dir = path.join(this.getUploadDir(), 'catalog');
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  }

  async savePublicCatalogImage(
    file: Express.Multer.File | undefined,
  ): Promise<StoredReceiptFile> {
    if (!file || !file.buffer || file.buffer.length === 0) {
      throw new BadRequestException({
        code: 'INVALID_FILE',
        message: 'Please select an image file to upload.',
        userMessage: 'Please select an image file to upload.',
      });
    }

    const maxBytes = Math.min(getEnv().MAX_UPLOAD_BYTES, 5 * 1024 * 1024);
    if (file.buffer.length > maxBytes) {
      throw new PayloadTooLargeException({
        code: 'FILE_TOO_LARGE',
        message: 'Image must be 5 MB or smaller.',
        userMessage: 'Image must be 5 MB or smaller.',
      });
    }

    const detected = await fromBuffer(file.buffer).catch(() => undefined);
    if (!detected || !ALLOWED_IMAGE_ONLY_MIMES.has(detected.mime)) {
      throw new BadRequestException({
        code: 'INVALID_FILE_TYPE',
        message: 'Only JPG, PNG, or WebP images are supported.',
        userMessage: 'Only JPG, PNG, or WebP images are supported.',
      });
    }

    const outputBuffer = await this.sanitizeImageBuffer(file.buffer, detected.mime);
    const ext = ALLOWED_IMAGE_ONLY_MIMES.get(detected.mime)!;
    const fileKey = `cat_${randomUUID()}.${ext}`;
    const fullPath = path.join(this.getCatalogDir(), fileKey);
    await fs.promises.writeFile(fullPath, outputBuffer);

    return {
      fileKey,
      mimeType: detected.mime,
      sizeBytes: outputBuffer.length,
    };
  }

  async openPublicCatalogImageStream(
    fileKey: string,
  ): Promise<{ stream: fs.ReadStream; sizeBytes: number; mimeType: string }> {
    const match = CATALOG_IMAGE_KEY_REGEX.exec(fileKey);
    if (!match) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Image not found.',
        userMessage: 'Image not found.',
      });
    }
    const ext = match[1]!;
    const dir = this.getCatalogDir();
    const fullPath = path.resolve(dir, fileKey);
    if (!fullPath.startsWith(dir + path.sep)) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Image not found.',
        userMessage: 'Image not found.',
      });
    }
    try {
      const stat = await fs.promises.stat(fullPath);
      if (!stat.isFile()) throw new Error('Not a file');
      return {
        stream: fs.createReadStream(fullPath),
        sizeBytes: stat.size,
        mimeType: EXT_TO_IMAGE_MIME.get(ext) ?? 'application/octet-stream',
      };
    } catch {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Image not found.',
        userMessage: 'Image not found.',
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
