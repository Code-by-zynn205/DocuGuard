import { Transform } from 'class-transformer';
import { IsMongoId, IsString, Length, Matches } from 'class-validator';

export class SendChatMessageDto {
  @IsMongoId()
  sessionId!: string;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @Length(1, 4000)
  content!: string;

  @IsString()
  @Matches(/^[a-zA-Z0-9_-]{1,128}$/)
  clientMessageId!: string;
}
