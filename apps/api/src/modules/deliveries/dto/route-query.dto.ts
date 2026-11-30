import { Transform } from 'class-transformer';
import { IsOptional, IsString } from 'class-validator';
import { IsIstDateString } from '../../../common/decorators/is-ist-date.decorator';
import { trimString } from '../../../common/dto/dto-transforms';

export class RouteQueryDto {
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @IsIstDateString()
  date?: string;
}
