import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Schema as MongoSchema, Types } from 'mongoose';
import { ChatSession } from './chat-session.schema.js';
import { Document } from './document.schema.js';

export enum ChatMessageStatus {
  PENDING = 'pending',
  COMPLETED = 'completed',
  FAILED = 'failed',
  CANCELLED = 'cancelled',
}

@Schema({ _id: false })
export class ChatCitation {
  @Prop({
    type: MongoSchema.Types.ObjectId,
    ref: Document.name,
    required: true,
  })
  documentId!: Types.ObjectId;

  @Prop({ type: String })
  documentTitle?: string;

  @Prop({ required: true })
  versionNumber!: number;

  @Prop({ required: true })
  fileHash!: string;

  @Prop({ required: true })
  chunkId!: string;

  @Prop({ required: true })
  excerpt!: string;

  @Prop({ type: Number })
  startLine?: number;

  @Prop({ type: Number })
  endLine?: number;
}

@Schema({ timestamps: true, collection: 'chat_messages' })
export class ChatMessage {
  @Prop({
    type: MongoSchema.Types.ObjectId,
    ref: ChatSession.name,
    required: true,
  })
  sessionId!: Types.ObjectId;

  @Prop({ required: true })
  clientMessageId!: string;

  @Prop({ required: true, enum: ['user', 'assistant'] })
  role!: 'user' | 'assistant';

  @Prop({ type: String, default: '' })
  content!: string;

  @Prop({
    type: String,
    required: true,
    enum: Object.values(ChatMessageStatus),
  })
  status!: ChatMessageStatus;

  @Prop({ required: true })
  requestHash!: string;

  @Prop({ type: Date, required: true })
  leaseExpiresAt!: Date;

  @Prop({ type: [SchemaFactory.createForClass(ChatCitation)], default: [] })
  citations!: ChatCitation[];

  @Prop({ type: String })
  documentHash?: string;

  @Prop({ type: Number })
  documentVersion?: number;

  @Prop({ type: String })
  model?: string;

  @Prop({ type: MongoSchema.Types.Mixed })
  usage?: { inputTokens?: number; outputTokens?: number; totalTokens?: number };

  createdAt!: Date;
}

export const ChatMessageSchema = SchemaFactory.createForClass(ChatMessage);
ChatMessageSchema.index(
  { sessionId: 1, clientMessageId: 1, role: 1 },
  { unique: true },
);
ChatMessageSchema.index({ sessionId: 1, createdAt: -1, _id: -1 });
ChatMessageSchema.index({
  sessionId: 1,
  role: 1,
  status: 1,
  createdAt: -1,
  _id: -1,
});
