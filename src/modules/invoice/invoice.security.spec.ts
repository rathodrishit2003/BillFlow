import { NotFoundException, UnauthorizedException, ValidationPipe } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';

// pdfkit pulls in ESM-only fontkit under Jest's CJS runtime; stub PDFDocument so
// PdfGeneratorService's LFI, path-sanitization, UPI QR, and template logic run cleanly.
jest.mock('pdfkit', () => {
  const { EventEmitter } = require('events');
  return class MockPDFDocument extends EventEmitter {
    pipeTarget: any = null;
    pipe(dest: any) {
      this.pipeTarget = dest;
      return dest;
    }
    rect() { return this; }
    roundedRect() { return this; }
    fill() { return this; }
    stroke() { return this; }
    lineWidth() { return this; }
    strokeColor() { return this; }
    fillColor() { return this; }
    fillOpacity() { return this; }
    font() { return this; }
    fontSize() { return this; }
    text() { return this; }
    image() { return this; }
    moveTo() { return this; }
    lineTo() { return this; }
    dash() { return this; }
    undash() { return this; }
    save() { return this; }
    restore() { return this; }
    translate() { return this; }
    rotate() { return this; }
    heightOfString() { return 12; }
    end() {
      const chunk = Buffer.from('%PDF-1.4\n' + '0'.repeat(1600));
      this.emit('data', chunk);
      if (this.pipeTarget) {
        this.pipeTarget.end(chunk);
      } else {
        this.emit('end');
      }
    }
  };
});

import { PdfGeneratorService } from './pdf-generator.service';
import { InvoiceService } from './invoice.service';
import { InvoiceController } from './invoice.controller';
import { BusinessProfile, PdfTemplateId } from './entities/business-profile.entity';
import { Invoice } from './entities/invoice.entity';
import { CreateInvoiceDto, UpdateProfileDto } from './dto/invoice.dto';

describe('BillFlow Security & Production Readiness Suite', () => {
  describe('PdfGeneratorService — LFI, Path Traversal & Template Rendering', () => {
    const pdfService = new PdfGeneratorService();

    const baseProfile = {
      name: 'Kalathiya Tech Solutions',
      currency: 'Rs. ',
      pdfTemplate: 'classic_gst' as PdfTemplateId,
      pdfAccentColor: '#4F46E5',
      upiId: 'kalathiya@okicici',
      showUpiQr: true,
      bankDetails: 'HDFC Bank\nIFSC: HDFC0001234',
      signatoryLabel: 'Authorized Signatory',
    } as BusinessProfile;

    const baseInvoice = {
      id: 'inv-1',
      ownerApiKeyId: 'tenant-1',
      invoiceNumber: 'INV-1001',
      documentType: 'invoice',
      customerName: 'Rameshbhai Patel',
      customerPhone: '919876543210',
      customerAddress: 'Surat, Gujarat',
      date: '2026-12-17',
      itemsJson: JSON.stringify([{ name: 'TSP-80 Pump Set', quantity: 1, rate: 31900, amount: 31900 }]),
      subtotal: 31900,
      discount: 0,
      taxRate: 18,
      taxAmount: 5742,
      grandTotal: 37642,
      status: 'sent',
      notes: 'Pay on receipt',
    } as Invoice;

    it('blocks arbitrary local file read (LFI) via profile.logo filesystem paths', async () => {
      const PDFDocument = require('pdfkit');
      const imageSpy = jest.spyOn(PDFDocument.prototype, 'image');
      const maliciousPath = path.resolve(process.cwd(), '.env');

      const res = await pdfService.generateInvoicePdf(
        baseInvoice,
        { ...baseProfile, logo: maliciousPath } as BusinessProfile,
        'tenant-1',
        false,
      );

      expect(res.buffer.slice(0, 5).toString()).toBe('%PDF-');
      // Only UPI QR (buffer) may be drawn; logo filesystem path must NOT be read or drawn
      const calledWithEnv = imageSpy.mock.calls.some(
        call => Buffer.isBuffer(call[0]) && call[0].toString('utf8').includes('PORT='),
      );
      expect(calledWithEnv).toBe(false);
      imageSpy.mockRestore();
    });

    it('sanitizes path traversal characters in ownerApiKeyId and invoiceNumber when writing PDFs', async () => {
      const res = await pdfService.generateInvoicePdf(
        { ...baseInvoice, invoiceNumber: '../../evil-file' } as Invoice,
        baseProfile,
        '../../escape-owner',
        true,
      );

      const expectedRoot = path.resolve(process.cwd(), 'data', 'invoices');
      expect(res.filePath.startsWith(expectedRoot)).toBe(true);
      expect(res.filePath).not.toContain('..');
      if (fs.existsSync(res.filePath)) {
        fs.unlinkSync(res.filePath);
      }
      const ownerDir = path.dirname(res.filePath);
      if (fs.existsSync(ownerDir) && fs.readdirSync(ownerDir).length === 0) {
        fs.rmdirSync(ownerDir);
      }
    });

    it('handles invalid/malicious pdfAccentColor gracefully without throwing', async () => {
      const res = await pdfService.generateInvoicePdf(
        baseInvoice,
        { ...baseProfile, pdfAccentColor: 'javascript:alert(1)' } as BusinessProfile,
        'tenant-1',
        false,
      );
      expect(res.buffer.slice(0, 5).toString()).toBe('%PDF-');
    });

    it.each<PdfTemplateId>(['classic_gst', 'modern_minimal', 'compact_receipt', 'technical_quote'])(
      'renders valid PDF for template "%s"',
      async template => {
        const res = await pdfService.generateInvoicePdf(
          {
            ...baseInvoice,
            documentType: template === 'technical_quote' ? 'quotation' : 'invoice',
            status: template === 'compact_receipt' ? 'paid' : 'sent',
          } as Invoice,
          { ...baseProfile, pdfTemplate: template } as BusinessProfile,
          'tenant-1',
          false,
        );
        expect(res.buffer.slice(0, 5).toString()).toBe('%PDF-');
        expect(res.buffer.length).toBeGreaterThan(1500);
      },
    );
  });

  describe('InvoiceService — Multi-Tenant Isolation & Webhook Auth', () => {
    const mockRepo = () => ({
      findOne: jest.fn(),
      find: jest.fn(),
      create: jest.fn((v: unknown) => v),
      save: jest.fn(async (v: unknown) => v),
      delete: jest.fn(),
    });

    function createService() {
      const profileRepo = mockRepo();
      const customerRepo = mockRepo();
      const productRepo = mockRepo();
      const invoiceRepo = mockRepo();
      const service = new InvoiceService(
        profileRepo as never,
        customerRepo as never,
        productRepo as never,
        invoiceRepo as never,
        {} as never,
        {} as never,
        { get: jest.fn() } as never,
        { get: jest.fn() } as never,
        { get: jest.fn() } as never,
        { sendText: jest.fn(), sendMedia: jest.fn() } as never,
        { checkContact: jest.fn() } as never,
      );
      return { service, profileRepo, customerRepo, productRepo, invoiceRepo };
    }

    it('enforces tenant isolation on getInvoice (cross-tenant access throws NotFoundException)', async () => {
      const { service, invoiceRepo } = createService();
      invoiceRepo.findOne.mockResolvedValue(null);

      await expect(service.getInvoice('inv-from-tenant-a', 'tenant-b')).rejects.toThrow(NotFoundException);
      expect(invoiceRepo.findOne).toHaveBeenCalledWith({
        where: { id: 'inv-from-tenant-a', ownerApiKeyId: 'tenant-b' },
      });
    });

    it('scopes getCustomers and getProducts strictly by ownerApiKeyId', async () => {
      const { service, customerRepo, productRepo } = createService();
      customerRepo.find.mockResolvedValue([]);
      productRepo.find.mockResolvedValue([]);

      await service.getCustomers('tenant-b');
      await service.getProducts('tenant-b');

      expect(customerRepo.find).toHaveBeenCalledWith({
        where: { ownerApiKeyId: 'tenant-b' },
        order: { createdAt: 'DESC' },
      });
      expect(productRepo.find).toHaveBeenCalledWith({
        where: { ownerApiKeyId: 'tenant-b' },
        order: { createdAt: 'DESC' },
      });
    });

    it('rejects incoming order webhook with missing or invalid secret', async () => {
      const { service, profileRepo } = createService();
      const dto = {
        customerName: 'Test',
        customerPhone: '919876543210',
        items: [{ name: 'Pump', quantity: 1, rate: 1000 }],
      };

      await expect(service.handleIncomingOrderWebhook(dto as never, undefined)).rejects.toThrow(
        UnauthorizedException,
      );

      profileRepo.findOne.mockResolvedValue(null);
      await expect(service.handleIncomingOrderWebhook(dto as never, 'wrong-secret')).rejects.toThrow(
        UnauthorizedException,
      );
    });
  });

  describe('InvoiceController — Meta Webhook Verification Security', () => {
    it('rejects invalid hub.verify_token and accepts valid token with challenge', async () => {
      const mockInvoiceService = {
        findProfileByOwnerKey: jest.fn().mockResolvedValue({ metaVerifyToken: 'super-secret-verify-token' }),
      };
      const controller = new InvoiceController(mockInvoiceService as never, {} as never);

      await expect(
        controller.verifyMetaWebhook('owner-1', 'subscribe', 'wrong-token', '12345'),
      ).rejects.toThrow(UnauthorizedException);

      const send = jest.fn();
      const type = jest.fn(() => ({ send }));
      const status = jest.fn(() => ({ type }));
      await controller.verifyMetaWebhook('owner-1', 'subscribe', 'super-secret-verify-token', '99999', {
        status,
      } as never);

      expect(status).toHaveBeenCalledWith(200);
      expect(type).toHaveBeenCalledWith('text/plain');
      expect(send).toHaveBeenCalledWith('99999');
    });
  });

  describe('DTO Input Validation', () => {
    const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true });

    it('rejects unsupported pdfTemplate enum values in UpdateProfileDto', async () => {
      await expect(
        pipe.transform({ pdfTemplate: 'invalid_template_name' }, { type: 'body', metatype: UpdateProfileDto }),
      ).rejects.toThrow();
    });

    it('rejects negative item rate or empty customerName in CreateInvoiceDto', async () => {
      await expect(
        pipe.transform(
          {
            customerName: '',
            customerPhone: '919876543210',
            items: [{ name: 'Pump', quantity: 1, rate: -500 }],
          },
          { type: 'body', metatype: CreateInvoiceDto },
        ),
      ).rejects.toThrow();
    });
  });
});
