/**
 * Minimal, zero-dependency, standards-compliant PDF 1.4 text invoice generator.
 * Produces valid PDF buffers readable by Adobe Acrobat, Chrome, macOS Preview, and Android/iOS viewers.
 */
function escapePdfText(input: string): string {
  // Replace rupee sign with Rs. for standard WinAnsi Helvetica compatibility
  const ascii = input
    .replace(/₹/g, 'Rs. ')
    .replace(/[^\x20-\x7E]/g, ' ');
  return ascii.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

export function buildInvoicePdfBuffer(
  lines: Array<{ text: string; bold?: boolean; size?: number }>,
  footerText = 'Organic HILLS - Fresh Farm Milk & Organic Produce | Generated Invoice',
): Buffer {
  const ops: string[] = [];
  let y = 785;

  // Brand top green bar
  ops.push('0.055 0.478 0.243 rg');
  ops.push('40 808 515 6 re f');
  ops.push('0 0 0 rg');

  for (const line of lines) {
    const size = line.size ?? 10.5;
    const font = line.bold ? '/F2' : '/F1';
    ops.push(`BT ${font} ${size} Tf 44 ${y} Td (${escapePdfText(line.text)}) Tj ET`);
    y -= size + 7;
    if (y < 55) break;
  }

  // Footer rule
  ops.push('0.85 0.85 0.85 RG 0.8 w 44 42 m 551 42 l S');
  ops.push(`BT /F1 8.5 Tf 44 28 Td (${escapePdfText(footerText)}) Tj ET`);

  const streamContent = ops.join('\n');
  const objects: string[] = [];
  objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  objects.push('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');
  objects.push(
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>\nendobj\n',
  );
  objects.push('4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n');
  objects.push('5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n');
  objects.push(
    `6 0 obj\n<< /Length ${Buffer.byteLength(streamContent, 'utf8')} >>\nstream\n${streamContent}\nendstream\nendobj\n`,
  );

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }

  const xrefOffset = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return Buffer.from(pdf, 'utf8');
}
