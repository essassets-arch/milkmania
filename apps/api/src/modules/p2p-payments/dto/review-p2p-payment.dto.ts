import { Transform } from 'class-transformer';
import {
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { P2pPaymentStatus } from '@prisma/client';
import { trimString } from '../../../common/dto/dto-transforms';

export class ApproveP2pPaymentDto {
  @IsOptional()
  @ValidateIf((_o, value) => value !== undefined && value !== null)
  @Transform(trimString)
  @IsString()
  @MaxLength(300)
  reason?: string | null;
}

export class RejectP2pPaymentDto {
  @Transform(trimString)
  @IsString()
  @MinLength(3)
  @MaxLength(300)
  reason!: string;
}

export class OverrideP2pPaymentDto {
  @IsIn([P2pPaymentStatus.APPROVED, P2pPaymentStatus.REJECTED])
  decision!: 'APPROVED' | 'REJECTED';

  @Transform(trimString)
  @IsString()
  @MinLength(3)
  @MaxLength(300)
  reason!: string;
}
