import { buildInvoicePdfBuffer } from './simple-pdf.util';

describe('buildInvoicePdfBuffer', () => {
  it('generates a valid PDF 1.4 binary with Organic HILLS invoice content', () => {
    const buf = buildInvoicePdfBuffer([
      { text: 'ORGANIC HILLS - TAX & DELIVERY INVOICE', bold: true, size: 15 },
      { text: 'TOTAL PAYABLE: ₹890', bold: true, size: 13 },
    ]);

    const str = buf.toString('utf8');
    expect(str.startsWith('%PDF-1.4\n')).toBe(true);
    expect(str.trim().endsWith('%%EOF')).toBe(true);
    expect(str).toContain('ORGANIC HILLS');
    expect(str).toContain('Rs. 890');
  });
});
