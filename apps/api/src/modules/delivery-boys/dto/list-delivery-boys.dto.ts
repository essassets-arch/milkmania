import { IsIn, IsOptional } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

export class ListDeliveryBoysDto extends PaginationQueryDto {
  @IsOptional()
  @IsIn(['true', 'false'])
  isActive?: 'true' | 'false';

  @IsOptional()
  @IsIn(['createdAt', 'fullName', 'isActive'])
  sortBy: 'createdAt' | 'fullName' | 'isActive' = 'createdAt';
}
