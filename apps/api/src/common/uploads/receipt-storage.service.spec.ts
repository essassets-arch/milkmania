import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import sharp from 'sharp';
import { resetEnvCacheForTests } from '../config/env';
import { ReceiptStorageService } from './receipt-storage.service';

describe('ReceiptStorageService security hardening', () => {
  const originalEnv = { ...process.env };
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-upload-sec-'));
    process.env = {
      ...originalEnv,
      NODE_ENV: 'test',
      DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
      JWT_ACCESS_SECRET: 'a'.repeat(40),
      JWT_REFRESH_SECRET: 'b'.repeat(40),
      CSRF_SECRET: 'c'.repeat(40),
      UPLOAD_DIR: tmpDir,
      MAX_UPLOAD_BYTES: String(5 * 1024 * 1024),
    };
    resetEnvCacheForTests();
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    process.env = { ...originalEnv };
    resetEnvCacheForTests();
  });

  it('re-encodes uploaded JPEG images via sharp and strips EXIF metadata', async () => {
    const withExif = await sharp({
      create: { width: 16, height: 16, channels: 3, background: { r: 10, g: 120, b: 60 } },
    })
      .withExif({
        IFD0: {
          Make: 'OrganicTestCamera',
          Model: 'SecretGPSPhone',
        },
      })
      .jpeg()
      .toBuffer();

    const beforeMeta = await sharp(withExif).metadata();
    expect(beforeMeta.exif).toBeDefined();

    const storage = new ReceiptStorageService();
    const stored = await storage.saveValidatedImageOnly({
      buffer: withExif,
      originalname: 'photo.jpg',
      mimetype: 'image/jpeg',
      size: withExif.length,
    } as Express.Multer.File);

    expect(stored.mimeType).toBe('image/jpeg');
    expect(stored.fileKey).toMatch(/^rcpt_[0-9a-f-]{36}\.jpg$/);

    const savedBytes = fs.readFileSync(path.join(tmpDir, stored.fileKey));
    const afterMeta = await sharp(savedBytes).metadata();
    expect(afterMeta.exif).toBeUndefined();
  });

  it('rejects PDF files in saveValidatedImageOnly and savePublicCatalogImage', async () => {
    const fakePdf = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n', 'utf8');
    const storage = new ReceiptStorageService();
    const file = {
      buffer: fakePdf,
      originalname: 'doc.pdf',
      mimetype: 'application/pdf',
      size: fakePdf.length,
    } as Express.Multer.File;

    await expect(storage.saveValidatedImageOnly(file)).rejects.toThrow(BadRequestException);
    await expect(storage.savePublicCatalogImage(file)).rejects.toThrow(BadRequestException);

    // Still permitted on receipt/KYC storage where PDFs are legitimate
    const receipt = await storage.saveValidatedReceipt(file);
    expect(receipt.mimeType).toBe('application/pdf');
  });

  it('rejects corrupt disguised images and blocks path traversal on read', async () => {
    const storage = new ReceiptStorageService();
    const fakeJpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
    await expect(
      storage.saveValidatedImageOnly({
        buffer: fakeJpg,
        originalname: 'evil.jpg',
        mimetype: 'image/jpeg',
        size: fakeJpg.length,
      } as Express.Multer.File),
    ).rejects.toThrow(BadRequestException);

    await expect(storage.openReadStream('../etc/passwd')).rejects.toThrow(NotFoundException);
    await expect(storage.openPublicCatalogImageStream('../secret.jpg')).rejects.toThrow(
      NotFoundException,
    );
  });
});
