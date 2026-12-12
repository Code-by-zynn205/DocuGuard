import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';
import { Document } from './document.schema.js';
import { User } from './user.schema.js';

export type DocumentChunkDocument = HydratedDocument<DocumentChunk>;

@Schema({
  timestamps: true,
  collection: 'document_chunks',
})
export class DocumentChunk {
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: Document.name,
    required: true,
    index: true,
  })
  documentId!: Types.ObjectId;

  @Prop({ required: true, trim: true })
  documentTitle!: string;

  @Prop({ required: true, trim: true })
  fileHash!: string;

  @Prop({ type: Number, default: 1, min: 1 })
  versionNumber!: number;

  @Prop({ type: Number, required: true, min: 0 })
  chunkIndex!: number;

  @Prop({ required: true, trim: true })
  chunkId!: string;

  @Prop({ required: true })
  text!: string;

  @Prop({ type: [String], default: [] })
  normalizedTokens!: string[];

  @Prop({ type: Number })
  startLine?: number;

  @Prop({ type: Number })
  endLine?: number;

  @Prop({ type: String, default: 'backend-rag-indexer', trim: true })
  source!: string;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: User.name, index: true })
  ownerId?: Types.ObjectId;

  @Prop({ type: String, trim: true, lowercase: true })
  ownerEmail?: string;
}

export const DocumentChunkSchema = SchemaFactory.createForClass(DocumentChunk);

DocumentChunkSchema.index({ documentId: 1, chunkIndex: 1 }, { unique: true });
DocumentChunkSchema.index({ normalizedTokens: 1 });
DocumentChunkSchema.index({ documentId: 1, fileHash: 1 });
