import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Schema as MongoSchema, Types } from 'mongoose';
import { Document } from './document.schema.js';
import { User } from './user.schema.js';

@Schema({ _id: false })
export class ChatTurnLease {
  @Prop({ required: true })
  clientMessageId!: string;

  @Prop({ required: true })
  requestHash!: string;

  @Prop({ type: Date, required: true })
  expiresAt!: Date;
}

@Schema({ timestamps: true, collection: 'chat_sessions' })
export class ChatSession {
  @Prop({ type: MongoSchema.Types.ObjectId, ref: User.name, required: true })
  userId!: Types.ObjectId;

  @Prop({
    type: MongoSchema.Types.ObjectId,
    ref: Document.name,
    immutable: true,
  })
  documentId?: Types.ObjectId;

  @Prop({ required: true })
  title!: string;

  @Prop({ type: Date, required: true, default: Date.now })
  lastMessageAt!: Date;

  @Prop({ type: Date, default: null })
  deletedAt!: Date | null;

  @Prop({ type: Date, default: null })
  purgedAt!: Date | null;

  @Prop({ type: SchemaFactory.createForClass(ChatTurnLease) })
  activeTurn?: ChatTurnLease;

  createdAt!: Date;
}

export const ChatSessionSchema = SchemaFactory.createForClass(ChatSession);
ChatSessionSchema.index({
  userId: 1,
  deletedAt: 1,
  lastMessageAt: -1,
  _id: -1,
});
ChatSessionSchema.index({ purgedAt: 1, deletedAt: 1 });
ChatSessionSchema.index({ 'activeTurn.expiresAt': 1 }, { sparse: true });
