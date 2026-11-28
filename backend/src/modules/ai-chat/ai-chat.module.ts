import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import {
  ChatMessage,
  ChatMessageSchema,
} from '../../database/schemas/chat-message.schema.js';
import {
  ChatSession,
  ChatSessionSchema,
} from '../../database/schemas/chat-session.schema.js';
import { AuthModule } from '../auth/auth.module.js';
import { AiChatController } from './ai-chat.controller.js';
import { AiChatService } from './ai-chat.service.js';
import { DocumentContextService } from './document-context.service.js';
import { GeminiService } from './gemini.service.js';

@Module({
  imports: [
    AuthModule,
    ConfigModule.forRoot({ ignoreEnvFile: true }),
    MongooseModule.forFeature([
      { name: ChatSession.name, schema: ChatSessionSchema },
      { name: ChatMessage.name, schema: ChatMessageSchema },
    ]),
  ],
  controllers: [AiChatController],
  providers: [AiChatService, DocumentContextService, GeminiService],
})
export class AiChatModule {}
