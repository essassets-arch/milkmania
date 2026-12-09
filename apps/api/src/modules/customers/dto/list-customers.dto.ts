import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, Matches } from 'class-validator';
import {
  CUSTOMER_APPROVAL_STATUSES,
  CUSTOMER_SUBMISSION_SOURCES,
  ENTITY_ID_REGEX,
  type CustomerApprovalStatus,
  type CustomerSubmissionSource,
} from '@milkmania/shared';
import { trimString } from '../../../common/dto/dto-transforms';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

export class ListCustomersDto extends PaginationQueryDto {
  @IsOptional()
  @IsIn(CUSTOMER_APPROVAL_STATUSES)
  approvalStatus?: CustomerApprovalStatus;

  @IsOptional()
  @IsIn(['true', 'false'])
  isActive?: 'true' | 'false';

  @IsOptional()
  @IsIn(CUSTOMER_SUBMISSION_SOURCES)
  submissionSource?: CustomerSubmissionSource;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @Matches(ENTITY_ID_REGEX, {
    message: 'Please select a valid delivery area.',
  })
  zoneId?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @Matches(ENTITY_ID_REGEX, {
    message: 'Please select a valid delivery partner.',
  })
  deliveryBoyId?: string;

  @IsOptional()
  @IsIn(['createdAt', 'fullName', 'approvalStatus', 'balanceMinor'])
  sortBy?: 'createdAt' | 'fullName' | 'approvalStatus' | 'balanceMinor';
}

export class ListMySubmissionsDto extends PaginationQueryDto {
  @IsOptional()
  @IsIn(CUSTOMER_APPROVAL_STATUSES)
  approvalStatus?: CustomerApprovalStatus;

  @IsOptional()
  @IsIn(['createdAt', 'approvalStatus', 'fullName'])
  sortBy?: 'createdAt' | 'approvalStatus' | 'fullName';
}
