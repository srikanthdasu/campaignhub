import { IsEnum, IsISO8601, IsInt, IsNumber, IsPositive, IsString, Min } from 'class-validator';
import { SubscriptionPlan } from '../../generated/prisma/client.js';

// For a payment that arrived outside Razorpay entirely (e.g. a direct bank/UPI transfer) --
// grants the named agency a subscription and records a matching invoice without ever touching
// RazorpayService, since there is no real-time payment to verify.
export class GrantManualSubscriptionDto {
  @IsString()
  agencyName: string;

  @IsEnum(SubscriptionPlan)
  plan: SubscriptionPlan;

  @IsInt()
  @Min(1)
  months: number;

  @IsNumber()
  @IsPositive()
  amount: number;

  @IsISO8601()
  startDate: string;
}
