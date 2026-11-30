import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString } from 'class-validator';
import { IsIstDateString } from '../../../common/decorators/is-ist-date.decorator';
import { trimString } from '../../../common/dto/dto-transforms';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

export class ListSupplyDto extends PaginationQueryDto {
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @IsIstDateString()
  fromDate?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @IsIstDateString()
  toDate?: string;

  @IsOptional()
  @IsIn(['supplyDate', 'volumeMl', 'costMinor', 'createdAt'])
  sortBy?: 'supplyDate' | 'volumeMl' | 'costMinor' | 'createdAt';
}

export class ReconciliationQueryDto {
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @IsIstDateString()
  date?: string;
}
