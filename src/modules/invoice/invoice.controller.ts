import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Query,
  Headers,
  Res,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import type { Response } from 'express';
import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';
import { InvoiceService } from './invoice.service';
import { CampaignService } from './campaign.service';
import { InvoiceAutomationService } from './invoice-automation.service';
import {
  CreateInvoiceDto,
  UpdateProfileDto,
  CreateCustomerDto,
  CreateProductDto,
  BulkImportProductsDto,
  SendInvoiceDto,
  CheckWhatsAppDto,
  IncomingOrderWebhookDto,
  TestAiBotDto,
  PreviewPdfDto,
  CreateCampaignDto,
} from './dto/invoice.dto';
import { Capability, CurrentApiKey, Public, RequireRole } from '../auth/decorators/auth.decorators';
import { ApiKey, ApiKeyRole } from '../auth/entities/api-key.entity';
import { ApiKeyCapability } from '../auth/api-key-permissions';
import { LEGACY_INVOICE_OWNER } from './invoice.service';

@ApiTags('invoice')
@Controller('invoice')
export class InvoiceController {
  constructor(
    private readonly invoiceService: InvoiceService,
    private readonly automationService: InvoiceAutomationService,
    private readonly campaignService?: CampaignService,
  ) {}

  private owner(apiKey?: ApiKey): string {
    if (!apiKey) throw new UnauthorizedException('An authenticated account is required');
    return apiKey.role === ApiKeyRole.ADMIN ? LEGACY_INVOICE_OWNER : apiKey.id;
  }

  // ── Business Profile ─────────────────────────────────────────
  @Get('profile')
  @Capability(ApiKeyCapability.INVOICES_READ)
  @ApiOperation({ summary: 'Get business invoice profile & webhook settings' })
  async getProfile(@CurrentApiKey() apiKey?: ApiKey) {
    return this.invoiceService.getProfile(this.owner(apiKey));
  }

  @Put('profile')
  @Capability(ApiKeyCapability.INVOICES_WRITE)
  @RequireRole(ApiKeyRole.OPERATOR)
  @ApiOperation({ summary: 'Update business invoice profile & webhook settings' })
  async updateProfile(@Body() dto: UpdateProfileDto, @CurrentApiKey() apiKey?: ApiKey) {
    return this.invoiceService.updateProfile(dto, this.owner(apiKey));
  }

  // ── Customers ────────────────────────────────────────────────
  @Get('customers')
  @Capability(ApiKeyCapability.INVOICES_READ)
  @ApiOperation({ summary: 'List all customers' })
  async getCustomers(@CurrentApiKey() apiKey?: ApiKey) {
    return this.invoiceService.getCustomers(this.owner(apiKey));
  }

  @Post('customers')
  @Capability(ApiKeyCapability.INVOICES_WRITE)
  @RequireRole(ApiKeyRole.OPERATOR)
  @ApiOperation({ summary: 'Create customer' })
  async createCustomer(@Body() dto: CreateCustomerDto, @CurrentApiKey() apiKey?: ApiKey) {
    return this.invoiceService.createCustomer(dto, this.owner(apiKey));
  }

  @Delete('customers/:id')
  @Capability(ApiKeyCapability.INVOICES_WRITE)
  @RequireRole(ApiKeyRole.OPERATOR)
  @ApiOperation({ summary: 'Delete customer' })
  async deleteCustomer(@Param('id') id: string, @CurrentApiKey() apiKey?: ApiKey) {
    return this.invoiceService.deleteCustomer(id, this.owner(apiKey));
  }

  // ── Products ─────────────────────────────────────────────────
  @Get('products')
  @Capability(ApiKeyCapability.INVOICES_READ)
  @ApiOperation({ summary: 'List all products' })
  async getProducts(@CurrentApiKey() apiKey?: ApiKey) {
    return this.invoiceService.getProducts(this.owner(apiKey));
  }

  @Post('products')
  @Capability(ApiKeyCapability.INVOICES_WRITE)
  @RequireRole(ApiKeyRole.OPERATOR)
  @ApiOperation({ summary: 'Create product' })
  async createProduct(@Body() dto: CreateProductDto, @CurrentApiKey() apiKey?: ApiKey) {
    return this.invoiceService.createProduct(dto, this.owner(apiKey));
  }

  @Post('products/bulk')
  @Capability(ApiKeyCapability.INVOICES_WRITE)
  @RequireRole(ApiKeyRole.OPERATOR)
  @ApiOperation({ summary: 'Bulk import products' })
  async bulkImportProducts(@Body() dto: BulkImportProductsDto, @CurrentApiKey() apiKey?: ApiKey) {
    return this.invoiceService.bulkImportProducts(dto.products, Boolean(dto.replaceExisting), this.owner(apiKey));
  }

  @Post('products/import-trolk')
  @Capability(ApiKeyCapability.INVOICES_WRITE)
  @RequireRole(ApiKeyRole.OPERATOR)
  @ApiOperation({ summary: 'Import all 232 Submersible & Openwell Pump items from Trolk Price List' })
  async importTrolkCatalog(@Body() body: { replaceExisting?: boolean }, @CurrentApiKey() apiKey?: ApiKey) {
    return this.invoiceService.importTrolkCatalog(Boolean(body?.replaceExisting), this.owner(apiKey));
  }

  @Delete('products/:id')
  @Capability(ApiKeyCapability.INVOICES_WRITE)
  @RequireRole(ApiKeyRole.OPERATOR)
  @ApiOperation({ summary: 'Delete product' })
  async deleteProduct(@Param('id') id: string, @CurrentApiKey() apiKey?: ApiKey) {
    return this.invoiceService.deleteProduct(id, this.owner(apiKey));
  }

  // ── Invoices & Quotations ────────────────────────────────────
  @Get('invoices')
  @Capability(ApiKeyCapability.INVOICES_READ)
  @ApiOperation({ summary: 'List all invoices and quotations' })
  async getInvoices(@CurrentApiKey() apiKey?: ApiKey) {
    return this.invoiceService.getInvoices(this.owner(apiKey));
  }

  @Get('invoices/:id')
  @Capability(ApiKeyCapability.INVOICES_READ)
  @ApiOperation({ summary: 'Get invoice details' })
  async getInvoice(@Param('id') id: string, @CurrentApiKey() apiKey?: ApiKey) {
    return this.invoiceService.getInvoice(id, this.owner(apiKey));
  }

  @Post('invoices')
  @Capability(ApiKeyCapability.INVOICES_WRITE)
  @RequireRole(ApiKeyRole.OPERATOR)
  @ApiOperation({ summary: 'Create new invoice or quotation and optionally dispatch to WhatsApp' })
  async createInvoice(@Body() dto: CreateInvoiceDto, @CurrentApiKey() apiKey?: ApiKey) {
    return this.invoiceService.createInvoice(dto, this.owner(apiKey));
  }

  @Post('invoices/:id/send')
  @Capability(ApiKeyCapability.INVOICES_WRITE)
  @RequireRole(ApiKeyRole.OPERATOR)
  @ApiOperation({ summary: 'Send or re-send invoice/quotation to WhatsApp' })
  async sendInvoice(@Param('id') id: string, @Body() dto: SendInvoiceDto, @CurrentApiKey() apiKey?: ApiKey) {
    return this.invoiceService.sendInvoiceWhatsApp(id, dto?.sessionId, undefined, this.owner(apiKey));
  }

  @Post('invoices/:id/approve-payment')
  @Capability(ApiKeyCapability.INVOICES_WRITE)
  @RequireRole(ApiKeyRole.OPERATOR)
  @ApiOperation({ summary: 'Mark invoice as PAID, stamp PDF, and send official receipt via WhatsApp' })
  async approvePayment(@Param('id') id: string, @CurrentApiKey() apiKey?: ApiKey) {
    return this.invoiceService.approvePaymentAndSendReceipt(id, this.owner(apiKey));
  }

  @Post('invoices/:id/reject-payment')
  @Capability(ApiKeyCapability.INVOICES_WRITE)
  @RequireRole(ApiKeyRole.OPERATOR)
  @ApiOperation({ summary: 'Reject uploaded payment proof and notify customer' })
  async rejectPayment(@Param('id') id: string, @CurrentApiKey() apiKey?: ApiKey) {
    return this.invoiceService.rejectPaymentProof(id, this.owner(apiKey));
  }

  @Post('quotations/:id/convert')
  @Capability(ApiKeyCapability.INVOICES_WRITE)
  @RequireRole(ApiKeyRole.OPERATOR)
  @ApiOperation({ summary: 'Convert quotation into a final tax invoice and send via WhatsApp' })
  async convertQuotation(@Param('id') id: string, @CurrentApiKey() apiKey?: ApiKey) {
    return this.invoiceService.convertQuotationToInvoice(id, true, this.owner(apiKey));
  }

  @Post('check-whatsapp')
  @Capability(ApiKeyCapability.INVOICES_READ)
  @ApiOperation({ summary: 'Check if a customer phone number is registered on WhatsApp' })
  async checkWhatsApp(@Body() dto: CheckWhatsAppDto, @CurrentApiKey() apiKey?: ApiKey) {
    return this.invoiceService.checkWhatsAppNumber(dto.phone, dto.sessionId, this.owner(apiKey));
  }

  @Get('invoices/:id/pdf')
  @Capability(ApiKeyCapability.INVOICES_READ)
  @ApiOperation({ summary: 'Download or view invoice PDF' })
  async getInvoicePdf(@Param('id') id: string, @Res() res: Response, @CurrentApiKey() apiKey?: ApiKey) {
    const invoice = await this.invoiceService.ensurePdf(id, this.owner(apiKey));
    if (!invoice.pdfPath || !fs.existsSync(invoice.pdfPath)) {
      throw new NotFoundException('PDF file not found');
    }

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${invoice.invoiceNumber}.pdf"`);
    fs.createReadStream(invoice.pdfPath).pipe(res);
  }

  @Post('pdf-preview')
  @Capability(ApiKeyCapability.INVOICES_READ)
  @ApiOperation({ summary: 'Generate a live sample PDF preview using selected template & branding' })
  async previewSamplePdf(@Body() dto: PreviewPdfDto, @Res() res: Response, @CurrentApiKey() apiKey?: ApiKey) {
    const buffer = await this.invoiceService.generateSamplePreviewPdf(dto, this.owner(apiKey));
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'inline; filename="BillFlow-Sample-Preview.pdf"');
    res.send(buffer);
  }

  @Get('invoices/:id/proof')
  @Capability(ApiKeyCapability.INVOICES_READ)
  @ApiOperation({ summary: 'View uploaded WhatsApp payment proof screenshot' })
  async getPaymentProof(@Param('id') id: string, @Res() res: Response, @CurrentApiKey() apiKey?: ApiKey) {
    const invoice = await this.invoiceService.getInvoice(id, this.owner(apiKey));
    if (!invoice.paymentProofPath || !fs.existsSync(invoice.paymentProofPath)) {
      throw new NotFoundException('Payment proof image not found');
    }
    const ext = path.extname(invoice.paymentProofPath).toLowerCase();
    const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
    res.setHeader('Content-Type', mime);
    fs.createReadStream(invoice.paymentProofPath).pipe(res);
  }

  // ── External Incoming & Outgoing Webhooks ────────────────────
  @Post('webhook/order')
  @Public()
  @ApiOperation({ summary: 'External incoming webhook to auto-create and send an invoice on WhatsApp' })
  async incomingOrderWebhook(
    @Body() dto: IncomingOrderWebhookDto,
    @Headers('x-billflow-secret') headerSecret?: string,
    @Query('secret') querySecret?: string,
  ) {
    return this.invoiceService.handleIncomingOrderWebhook(dto, headerSecret || querySecret);
  }

  @Post('webhook/test-outgoing')
  @Capability(ApiKeyCapability.INVOICES_WRITE)
  @RequireRole(ApiKeyRole.OPERATOR)
  @ApiOperation({ summary: 'Send a test event to the configured outgoing webhook URL' })
  async testOutgoingWebhook(@CurrentApiKey() apiKey?: ApiKey) {
    return this.invoiceService.testOutgoingWebhook(this.owner(apiKey));
  }

  @Get('webhook/logs')
  @Capability(ApiKeyCapability.INVOICES_READ)
  @ApiOperation({ summary: 'Get recent bot, ack, proof, and webhook activity logs' })
  async getWebhookLogs(@CurrentApiKey() apiKey?: ApiKey) {
    return this.invoiceService.getWebhookLogs(this.owner(apiKey));
  }

  @Post('bot/test')
  @Capability(ApiKeyCapability.INVOICES_READ)
  @ApiOperation({ summary: 'Test the per-business AI WhatsApp Bot reply directly from dashboard' })
  async testAiBot(@Body() dto: TestAiBotDto, @CurrentApiKey() apiKey?: ApiKey) {
    return this.automationService.testAiBotReply(this.owner(apiKey), dto.message);
  }

  // ── Official Meta WhatsApp Cloud API Webhooks ────────────────
  @Get('meta/webhook/:ownerKey')
  @Public()
  @ApiOperation({ summary: 'Meta Cloud API webhook verification challenge' })
  async verifyMetaWebhook(
    @Param('ownerKey') ownerKey: string,
    @Query('hub.mode') mode?: string,
    @Query('hub.verify_token') verifyToken?: string,
    @Query('hub.challenge') challenge?: string,
    @Res() res?: Response,
  ) {
    const profile = await this.invoiceService.findProfileByOwnerKey(ownerKey);
    const expectedToken = profile?.metaVerifyToken || '';
    const tokenMatches =
      Boolean(verifyToken && expectedToken) &&
      Buffer.byteLength(verifyToken!) === Buffer.byteLength(expectedToken) &&
      crypto.timingSafeEqual(Buffer.from(verifyToken!), Buffer.from(expectedToken));
    if (mode === 'subscribe' && tokenMatches && challenge) {
      res?.status(200).type('text/plain').send(challenge);
      return;
    }
    throw new UnauthorizedException('Invalid Meta webhook verify token');
  }

  @Post('meta/webhook/:ownerKey')
  @Public()
  @ApiOperation({ summary: 'Receive Meta Cloud API interactive clicks, images, messages & delivery statuses' })
  async receiveMetaWebhook(@Param('ownerKey') ownerKey: string, @Body() payload: unknown) {
    return this.automationService.handleMetaWebhookPayload(ownerKey, payload);
  }

  // ── Personalized WhatsApp Campaigns & Broadcasts ─────────────
  @Get('campaigns')
  @Capability(ApiKeyCapability.INVOICES_READ)
  @ApiOperation({ summary: 'List personalized WhatsApp broadcast campaigns' })
  async listCampaigns(@CurrentApiKey() apiKey?: ApiKey) {
    return this.campaignService!.list(this.owner(apiKey));
  }

  @Post('campaigns')
  @Capability(ApiKeyCapability.INVOICES_WRITE)
  @RequireRole(ApiKeyRole.OPERATOR)
  @ApiOperation({ summary: 'Create and optionally start a personalized WhatsApp broadcast campaign' })
  async createCampaign(@Body() dto: CreateCampaignDto, @CurrentApiKey() apiKey?: ApiKey) {
    return this.campaignService!.create(dto, this.owner(apiKey));
  }

  @Post('campaigns/:id/start')
  @Capability(ApiKeyCapability.INVOICES_WRITE)
  @RequireRole(ApiKeyRole.OPERATOR)
  @ApiOperation({ summary: 'Start or resume a WhatsApp campaign' })
  async startCampaign(@Param('id') id: string, @CurrentApiKey() apiKey?: ApiKey) {
    return this.campaignService!.start(id, this.owner(apiKey));
  }

  @Post('campaigns/:id/pause')
  @Capability(ApiKeyCapability.INVOICES_WRITE)
  @RequireRole(ApiKeyRole.OPERATOR)
  @ApiOperation({ summary: 'Pause a running WhatsApp campaign' })
  async pauseCampaign(@Param('id') id: string, @CurrentApiKey() apiKey?: ApiKey) {
    return this.campaignService!.pause(id, this.owner(apiKey));
  }

  @Post('campaigns/:id/stop')
  @Capability(ApiKeyCapability.INVOICES_WRITE)
  @RequireRole(ApiKeyRole.OPERATOR)
  @ApiOperation({ summary: 'Stop a WhatsApp campaign' })
  async stopCampaign(@Param('id') id: string, @CurrentApiKey() apiKey?: ApiKey) {
    return this.campaignService!.stop(id, this.owner(apiKey));
  }

  @Delete('campaigns/:id')
  @Capability(ApiKeyCapability.INVOICES_WRITE)
  @RequireRole(ApiKeyRole.OPERATOR)
  @ApiOperation({ summary: 'Delete a WhatsApp campaign' })
  async deleteCampaign(@Param('id') id: string, @CurrentApiKey() apiKey?: ApiKey) {
    return { deleted: await this.campaignService!.remove(id, this.owner(apiKey)) };
  }
}
