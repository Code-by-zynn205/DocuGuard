import {
  IsInt,
  IsMongoId,
  IsOptional,
  Matches,
  Max,
  Min,
} from 'class-validator';
import { Transform } from 'class-transformer';

export class ListChatQueryDto {
  @IsOptional()
  @Matches(/^\d{13}\.[a-fA-F0-9]{24}$/)
  cursor?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' && /^\d{1,3}$/.test(value)
      ? Number(value)
      : value,
  )
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class ChatSessionParamsDto {
  @IsMongoId()
  sessionId!: string;
}
