import { IsIn, IsOptional } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

export class ListMilkPouchesDto extends PaginationQueryDto {
  @IsOptional()
  @IsIn(['true', 'false'])
  activeOnly?: 'true' | 'false';

  @IsOptional()
  @IsIn(['sortOrder', 'name', 'volumeMl', 'priceMinor', 'createdAt'])
  sortBy?: 'sortOrder' | 'name' | 'volumeMl' | 'priceMinor' | 'createdAt';
}
