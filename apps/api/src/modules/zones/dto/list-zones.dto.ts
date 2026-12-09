import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, Matches } from 'class-validator';
import { ENTITY_ID_REGEX } from '@milkmania/shared';
import { trimString } from '../../../common/dto/dto-transforms';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

export class ListZonesDto extends PaginationQueryDto {
  @IsOptional()
  @IsIn(['true', 'false'])
  isActive?: 'true' | 'false';

  @IsOptional()
  @Transform(trimString)
  @IsString()
  city?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @Matches(ENTITY_ID_REGEX, {
    message: 'Please select a valid vendor or warehouse.',
  })
  assignedVendorId?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @Matches(ENTITY_ID_REGEX, {
    message: 'Please select a valid delivery partner.',
  })
  assignedDeliveryBoyId?: string;

  @IsOptional()
  @IsIn(['createdAt', 'name', 'priority', 'isActive'])
  sortBy?: 'createdAt' | 'name' | 'priority' | 'isActive';
}
