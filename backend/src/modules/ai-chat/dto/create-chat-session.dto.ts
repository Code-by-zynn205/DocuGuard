import { Transform } from 'class-transformer';
import { IsMongoId, IsString, Length, ValidateIf } from 'class-validator';

export class CreateChatSessionDto {
  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @Length(1, 120)
  title?: string;

  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @IsMongoId()
  documentId?: string;
}
