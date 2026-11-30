import { IsIn, IsISO8601, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

export class ListAuditLogsDto extends PaginationQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(80)
  action?: string;

  @IsOptional()
  @Matches(/^[a-zA-Z0-9_-]{6,64}$/, {
    message: 'Invalid actor identifier format',
  })
  actorUserId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  entityType?: string;

  @IsOptional()
  @Matches(/^[a-zA-Z0-9_-]{6,64}$/, {
    message: 'Invalid entity identifier format',
  })
  entityId?: string;

  @IsOptional()
  @IsISO8601({ strict: true })
  fromDate?: string;

  @IsOptional()
  @IsISO8601({ strict: true })
  toDate?: string;

  @IsOptional()
  @IsIn(['createdAt', 'action', 'entityType'])
  sortBy: 'createdAt' | 'action' | 'entityType' = 'createdAt';
}
