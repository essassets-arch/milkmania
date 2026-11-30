import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsIn,
  IsOptional,
  Matches,
} from 'class-validator';
import { P2pPaymentStatus } from '@prisma/client';
import { ENTITY_ID_REGEX } from '@milkmania/shared';
import { IsIstDateString } from '../../../common/decorators/is-ist-date.decorator';
import { parseOptionalBoolean } from '../../../common/dto/dto-transforms';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

export class ListMyP2pPaymentsDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(P2pPaymentStatus)
  status?: P2pPaymentStatus;

  @IsOptional()
  @IsIn(['createdAt', 'amountMinor', 'status'])
  sortBy?: 'createdAt' | 'amountMinor' | 'status';
}

export class ListP2pPaymentsDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(P2pPaymentStatus)
  status?: P2pPaymentStatus;

  @IsOptional()
  @Matches(ENTITY_ID_REGEX)
  customerId?: string;

  @IsOptional()
  @Transform(parseOptionalBoolean)
  @IsBoolean()
  isOverridden?: boolean;

  @IsOptional()
  @IsIstDateString()
  fromDate?: string;

  @IsOptional()
  @IsIstDateString()
  toDate?: string;

  @IsOptional()
  @IsIn(['createdAt', 'amountMinor', 'status'])
  sortBy?: 'createdAt' | 'amountMinor' | 'status';
}
