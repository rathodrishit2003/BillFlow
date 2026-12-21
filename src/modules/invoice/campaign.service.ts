import { BadRequestException, Injectable, Logger, NotFoundException, OnModuleDestroy } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { BusinessProfile } from './entities/business-profile.entity';
import { CampaignRecipient, InvoiceCampaign } from './entities/campaign.entity';
import { CreateCampaignDto } from './dto/invoice.dto';
import { Session, SessionStatus } from '../session/entities/session.entity';
import { MessageService } from '../message/message.service';
import { LEGACY_INVOICE_OWNER } from './invoice.service';

@Injectable()
export class CampaignService implements OnModuleDestroy {
  private readonly logger = new Logger(CampaignService.name);
  private readonly activeLoops = new Set<string>();
  private destroyed = false;

  constructor(
    @InjectRepository(InvoiceCampaign, 'data')
    private readonly campaignRepo: Repository<InvoiceCampaign>,
    @InjectRepository(BusinessProfile, 'data')
    private readonly profileRepo: Repository<BusinessProfile>,
    @InjectRepository(Session, 'data')
    private readonly sessionRepo: Repository<Session>,
    private readonly messageService: MessageService,
  ) {}

  onModuleDestroy() {
    this.destroyed = true;
    this.activeLoops.clear();
  }

  async list(ownerApiKeyId = LEGACY_INVOICE_OWNER): Promise<InvoiceCampaign[]> {
    return this.campaignRepo.find({
      where: { ownerApiKeyId },
      order: { createdAt: 'DESC' },
      take: 50,
    });
  }

  async getOne(id: string, ownerApiKeyId = LEGACY_INVOICE_OWNER): Promise<InvoiceCampaign> {
    const campaign = await this.campaignRepo.findOne({ where: { id, ownerApiKeyId } });
    if (!campaign) throw new NotFoundException(`Campaign ${id} not found`);
    return campaign;
  }

  async create(dto: CreateCampaignDto, ownerApiKeyId = LEGACY_INVOICE_OWNER): Promise<InvoiceCampaign> {
    const dedup = new Map<string, CampaignRecipient>();
    for (const r of dto.recipients || []) {
      const digits = (r.phone || '').replace(/[^0-9]/g, '');
      if (digits.length < 8) continue;
      if (!dedup.has(digits)) {
        dedup.set(digits, {
          name: (r.name || 'Customer').trim(),
          phone: digits,
          city: r.city?.trim() || undefined,
          status: 'pending',
        });
      }
    }

    const recipients = Array.from(dedup.values());
    if (recipients.length === 0) {
      throw new BadRequestException('At least one valid WhatsApp phone number is required');
    }

    let safeMedia: string | null = null;
    if (dto.mediaBase64) {
      if (!/^data:(image\/(png|jpeg|jpg|webp)|application\/pdf);base64,/i.test(dto.mediaBase64)) {
        throw new BadRequestException('Only PNG, JPEG, WEBP images or PDF attachments are supported');
      }
      safeMedia = dto.mediaBase64;
    }

    const minDelay = Math.max(2, Math.min(60, Math.round(dto.delayMinSec ?? 5)));
    const maxDelay = Math.max(minDelay, Math.min(90, Math.round(dto.delayMaxSec ?? 10)));

    const campaign = this.campaignRepo.create({
      ownerApiKeyId,
      name: dto.name.trim(),
      messageTemplate: dto.messageTemplate.trim(),
      mediaBase64: safeMedia,
      mediaFilename: dto.mediaFilename?.trim() || (safeMedia ? 'campaign-attachment' : null),
      mediaMimeType: dto.mediaMimeType?.trim() || null,
      recipientsJson: JSON.stringify(recipients),
      totalCount: recipients.length,
      sentCount: 0,
      failedCount: 0,
      delayMinSec: minDelay,
      delayMaxSec: maxDelay,
      status: dto.startImmediately ? 'running' : 'draft',
    });

    const saved = await this.campaignRepo.save(campaign);
    if (dto.startImmediately) {
      this.launchDispatchLoop(saved.id, ownerApiKeyId);
    }
    return saved;
  }

  async start(id: string, ownerApiKeyId = LEGACY_INVOICE_OWNER): Promise<InvoiceCampaign> {
    const campaign = await this.getOne(id, ownerApiKeyId);
    if (campaign.status === 'completed') {
      throw new BadRequestException('Campaign is already completed');
    }
    campaign.status = 'running';
    const saved = await this.campaignRepo.save(campaign);
    this.launchDispatchLoop(saved.id, ownerApiKeyId);
    return saved;
  }

  async pause(id: string, ownerApiKeyId = LEGACY_INVOICE_OWNER): Promise<InvoiceCampaign> {
    const campaign = await this.getOne(id, ownerApiKeyId);
    if (campaign.status === 'running') {
      campaign.status = 'paused';
      return this.campaignRepo.save(campaign);
    }
    return campaign;
  }

  async stop(id: string, ownerApiKeyId = LEGACY_INVOICE_OWNER): Promise<InvoiceCampaign> {
    const campaign = await this.getOne(id, ownerApiKeyId);
    if (campaign.status === 'running' || campaign.status === 'paused' || campaign.status === 'draft') {
      campaign.status = 'stopped';
      return this.campaignRepo.save(campaign);
    }
    return campaign;
  }

  async remove(id: string, ownerApiKeyId = LEGACY_INVOICE_OWNER): Promise<boolean> {
    const campaign = await this.getOne(id, ownerApiKeyId);
    if (campaign.status === 'running') {
      campaign.status = 'stopped';
      await this.campaignRepo.save(campaign);
    }
    await this.campaignRepo.delete({ id, ownerApiKeyId });
    return true;
  }

  private renderMessage(template: string, recipient: CampaignRecipient, businessName: string): string {
    return template
      .replace(/\{\{\s*name\s*\}\}/gi, recipient.name || 'Friend')
      .replace(/\{\{\s*city\s*\}\}/gi, recipient.city || '')
      .replace(/\{\{\s*phone\s*\}\}/gi, recipient.phone)
      .replace(/\{\{\s*business\s*\}\}/gi, businessName || 'BillFlow');
  }

  private async resolveOwnerReadySession(ownerApiKeyId: string): Promise<Session | null> {
    const sessions = await this.sessionRepo.find({ where: { status: SessionStatus.READY } });
    const owned = sessions.find(s => s.ownerApiKeyId === ownerApiKeyId);
    if (owned) return owned;
    if (ownerApiKeyId === LEGACY_INVOICE_OWNER) {
      return sessions.find(s => !s.ownerApiKeyId) || null;
    }
    return null;
  }

  private launchDispatchLoop(campaignId: string, ownerApiKeyId: string) {
    if (this.activeLoops.has(campaignId)) return;
    this.activeLoops.add(campaignId);
    void this.runDispatchLoop(campaignId, ownerApiKeyId).finally(() => {
      this.activeLoops.delete(campaignId);
    });
  }

  private async runDispatchLoop(campaignId: string, ownerApiKeyId: string) {
    const profile = await this.profileRepo.findOne({ where: { ownerApiKeyId } }).catch(() => null);
    const businessName = profile?.name || 'Our Business';

    while (!this.destroyed && this.activeLoops.has(campaignId)) {
      const campaign = await this.campaignRepo.findOne({ where: { id: campaignId, ownerApiKeyId } });
      if (!campaign || campaign.status !== 'running') {
        break;
      }

      let recipients: CampaignRecipient[] = [];
      try {
        recipients = JSON.parse(campaign.recipientsJson || '[]');
      } catch {
        recipients = [];
      }

      const nextIndex = recipients.findIndex(r => r.status === 'pending');
      if (nextIndex === -1) {
        campaign.status = 'completed';
        await this.campaignRepo.save(campaign);
        break;
      }

      const session = await this.resolveOwnerReadySession(ownerApiKeyId);
      if (!session) {
        campaign.status = 'paused';
        await this.campaignRepo.save(campaign);
        this.logger.warn(`Campaign ${campaignId} paused: no connected WhatsApp session for ${ownerApiKeyId}`);
        break;
      }

      const target = recipients[nextIndex];
      const text = this.renderMessage(campaign.messageTemplate, target, businessName);
      const chatId = `${target.phone}@c.us`;

      try {
        if (campaign.mediaBase64) {
          const base64Data = campaign.mediaBase64.split(';base64,').pop() || '';
          const mimeMatch = campaign.mediaBase64.match(/^data:([^;]+);base64,/i);
          const mimetype = campaign.mediaMimeType || mimeMatch?.[1] || 'image/jpeg';
          const isPdf = mimetype.includes('pdf');
          const mediaPayload = {
            chatId,
            base64: base64Data,
            mimetype,
            filename: campaign.mediaFilename || (isPdf ? 'brochure.pdf' : 'flyer.jpg'),
            caption: text,
          };
          if (isPdf) {
            await this.messageService.sendDocument(session.id, mediaPayload);
          } else {
            await this.messageService.sendImage(session.id, mediaPayload);
          }
        } else {
          await this.messageService.sendText(session.id, { chatId, text });
        }
        target.status = 'sent';
        target.sentAt = new Date().toISOString();
        campaign.sentCount += 1;
      } catch (err) {
        target.status = 'failed';
        target.error = err instanceof Error ? err.message : 'Send failed';
        campaign.failedCount += 1;
      }

      campaign.recipientsJson = JSON.stringify(recipients);
      await this.campaignRepo.save(campaign);

      // Randomized anti-ban delay between messages
      const hasMore = recipients.some(r => r.status === 'pending');
      if (hasMore && !this.destroyed) {
        const minMs = Math.max(2, campaign.delayMinSec) * 1000;
        const maxMs = Math.max(minMs, campaign.delayMaxSec * 1000);
        const waitMs = minMs + Math.floor(Math.random() * (maxMs - minMs + 1));
        await new Promise(resolve => setTimeout(resolve, waitMs));
      }
    }
  }
}
