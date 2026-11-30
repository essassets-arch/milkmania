import { Transform, Type } from 'class-transformer';
import {
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  Matches,
  Max,
  Min,
} from 'class-validator';
import {
  CustomerApprovalStatus,
  LedgerDirection,
  LedgerEntryType,
} from '@prisma/client';
import { ENTITY_ID_REGEX } from '@milkmania/shared';
import { IsIstDateString } from '../../../common/decorators/is-ist-date.decorator';
import { trimString } from '../../../common/dto/dto-transforms';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

export class FinanceDateRangeQueryDto {
  @IsOptional()
  @IsIstDateString()
  fromDate?: string;

  @IsOptional()
  @IsIstDateString()
  toDate?: string;
}

export class FinanceBillingQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsIstDateString()
  fromDate?: string;

  @IsOptional()
  @IsIstDateString()
  toDate?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1970)
  @Max(2100)
  year?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(12)
  month?: number;

  @IsOptional()
  @Transform(trimString)
  @Matches(ENTITY_ID_REGEX)
  customerId?: string;

  @IsOptional()
  @IsIn([
    'fullName',
    'milkAmountMinor',
    'addonAmountMinor',
    'totalBilledMinor',
    'currentBalanceMinor',
  ])
  sortBy?:
    | 'fullName'
    | 'milkAmountMinor'
    | 'addonAmountMinor'
    | 'totalBilledMinor'
    | 'currentBalanceMinor';
}

export class ListFinanceAccountsDto extends PaginationQueryDto {
  @IsOptional()
  @IsIn(['DUE', 'CREDIT', 'SETTLED', 'ALL'])
  balanceFilter?: 'DUE' | 'CREDIT' | 'SETTLED' | 'ALL' = 'ALL';

  @IsOptional()
  @IsEnum(CustomerApprovalStatus)
  approvalStatus?: CustomerApprovalStatus;

  @IsOptional()
  @IsIn(['balanceMinor', 'fullName', 'createdAt'])
  sortBy?: 'balanceMinor' | 'fullName' | 'createdAt';
}

export class ListLedgerDto extends PaginationQueryDto {
  @IsOptional()
  @Transform(trimString)
  @Matches(ENTITY_ID_REGEX)
  customerId?: string;

  @IsOptional()
  @IsEnum(LedgerEntryType)
  entryType?: LedgerEntryType;

  @IsOptional()
  @IsEnum(LedgerDirection)
  direction?: LedgerDirection;

  @IsOptional()
  @IsIstDateString()
  fromDate?: string;

  @IsOptional()
  @IsIstDateString()
  toDate?: string;

  @IsOptional()
  @IsIn(['createdAt', 'amountMinor'])
  sortBy?: 'createdAt' | 'amountMinor';
}
