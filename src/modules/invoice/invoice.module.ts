import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BusinessProfile } from './entities/business-profile.entity';
import { InvoiceCustomer } from './entities/customer.entity';
import { InvoiceProduct } from './entities/product.entity';
import { Invoice } from './entities/invoice.entity';
import { InvoiceCampaign } from './entities/campaign.entity';
import { Session } from '../session/entities/session.entity';
import { MessageModule } from '../message/message.module';
import { ContactModule } from '../contact/contact.module';
import { PdfGeneratorService } from './pdf-generator.service';
import { InvoiceService } from './invoice.service';
import { CampaignService } from './campaign.service';
import { InvoiceAutomationService } from './invoice-automation.service';
import { MetaCloudService } from './meta-cloud.service';
import { AiBotService } from './ai-bot.service';
import { InvoiceController } from './invoice.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature(
      [BusinessProfile, InvoiceCustomer, InvoiceProduct, Invoice, InvoiceCampaign, Session],
      'data',
    ),
    MessageModule,
    ContactModule,
  ],
  controllers: [InvoiceController],
  providers: [PdfGeneratorService, MetaCloudService, AiBotService, InvoiceService, CampaignService, InvoiceAutomationService],
  exports: [InvoiceService, CampaignService, MetaCloudService, AiBotService],
})
export class InvoiceModule {}
