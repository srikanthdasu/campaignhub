import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Req,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import type { Request } from 'express';
import { BillingService } from './billing.service.js';
import { SubscribeDto } from './dto/subscribe.dto.js';
import { ConfirmCheckoutDto } from './dto/confirm-checkout.dto.js';
import { GrantManualSubscriptionDto } from './dto/grant-manual-subscription.dto.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { RolesGuard } from '../common/guards/roles.guard.js';
import { Public } from '../common/decorators/public.decorator.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { Role } from '../generated/prisma/client.js';
import type { AuthenticatedUser } from '../common/types/authenticated-user.js';

const CAN_VIEW = [Role.OWNER, Role.ADMIN];

@Controller('billing')
@UseGuards(RolesGuard)
export class BillingController {
  constructor(private billingService: BillingService) {}

  @Get('plans')
  getPlans() {
    return this.billingService.getPlans();
  }

  @Get('payment-mode')
  getPaymentMode() {
    return this.billingService.getPaymentMode();
  }

  @Get('subscription')
  @Roles(...CAN_VIEW)
  getSubscription(@CurrentUser() user: AuthenticatedUser) {
    return this.billingService.getSubscription(user.agencyId!);
  }

  @Get('invoices')
  @Roles(...CAN_VIEW)
  listInvoices(@CurrentUser() user: AuthenticatedUser) {
    return this.billingService.listInvoices(user.agencyId!);
  }

  @Get('invoices/:id/pdf')
  @Roles(...CAN_VIEW)
  @Header('Content-Type', 'application/pdf')
  async getInvoicePdf(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    const pdf = await this.billingService.getInvoicePdf(user.agencyId!, id);
    return new StreamableFile(pdf, {
      disposition: `attachment; filename="invoice-${id}.pdf"`,
    });
  }

  @Post('checkout')
  @Roles(Role.OWNER)
  createCheckoutOrder(@CurrentUser() user: AuthenticatedUser, @Body() dto: SubscribeDto) {
    return this.billingService.createCheckoutOrder(user.agencyId!, dto);
  }

  @Post('checkout/verify')
  @Roles(Role.OWNER)
  confirmSubscription(@CurrentUser() user: AuthenticatedUser, @Body() dto: ConfirmCheckoutDto) {
    return this.billingService.confirmSubscription(user.agencyId!, user.sub, dto);
  }

  @Post('cancel')
  @Roles(Role.OWNER)
  cancel(@CurrentUser() user: AuthenticatedUser) {
    return this.billingService.cancel(user.agencyId!, user.sub);
  }

  // SUPER_ADMIN only -- this operates on an arbitrary named agency, not the caller's own
  // (user.agencyId!), unlike every other route in this controller. See BillingService
  // .grantManualSubscription for why: a payment that arrived outside Razorpay entirely.
  @Post('admin/grant-subscription')
  @Roles(Role.SUPER_ADMIN)
  grantManualSubscription(@CurrentUser() user: AuthenticatedUser, @Body() dto: GrantManualSubscriptionDto) {
    return this.billingService.grantManualSubscription(user.sub, dto);
  }

  // SUPER_ADMIN only -- lets a platform operator fetch any agency's invoice PDF directly (e.g. to
  // send it to a customer over WhatsApp/email) without that customer needing to log in first.
  @Get('admin/invoices/:id/pdf')
  @Roles(Role.SUPER_ADMIN)
  @Header('Content-Type', 'application/pdf')
  async getInvoicePdfAsAdmin(@Param('id') id: string) {
    const pdf = await this.billingService.getInvoicePdfAsAdmin(id);
    return new StreamableFile(pdf, { disposition: `attachment; filename="invoice-${id}.pdf"` });
  }

  // OWNER-only, matching cancel() above — real money movement, not a routine admin task.
  @Post('invoices/:id/refund')
  @Roles(Role.OWNER)
  refundInvoice(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.billingService.refundInvoice(user.agencyId!, user.sub, id);
  }

  @Post('invoices/:id/void')
  @Roles(Role.OWNER)
  voidInvoice(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.billingService.voidInvoice(user.agencyId!, user.sub, id);
  }

  // No @Roles() here is intentional, not an oversight (see the C1 audit finding this pattern
  // caused elsewhere) — Razorpay calls this directly with no user session at all, so there is no
  // request.user/role to check. Its real gate is the HMAC signature verified inside the service
  // against req.rawBody, which only the real Razorpay (holding RAZORPAY_WEBHOOK_SECRET) can
  // produce — that's the authentication for this route, just not the JWT/role kind.
  @Public()
  @Post('webhooks/razorpay')
  @HttpCode(HttpStatus.OK)
  razorpayWebhook(@Req() req: RawBodyRequest<Request>) {
    const signature = req.headers['x-razorpay-signature'];
    if (typeof signature !== 'string' || !req.rawBody) {
      throw new BadRequestException('Missing webhook signature or body');
    }
    return this.billingService.processRazorpayWebhook(req.rawBody, signature);
  }
}
