import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpException,
  InternalServerErrorException,
  Param,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { once } from 'node:events';
import type { Request, Response } from 'express';
import {
  CurrentUser,
  type AuthenticatedUser,
} from '../auth/decorators/current-user.decorator.js';
import { AiChatService } from './ai-chat.service.js';
import { CreateChatSessionDto } from './dto/create-chat-session.dto.js';
import {
  ChatSessionParamsDto,
  ListChatQueryDto,
} from './dto/list-chat-query.dto.js';
import { SendChatMessageDto } from './dto/send-chat-message.dto.js';
import { GeminiRateLimitException } from './gemini.service.js';

@Controller('ai-chat')
@UseGuards(AuthGuard('jwt'))
@UsePipes(
  new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
  }),
)
export class AiChatController {
  constructor(private readonly chat: AiChatService) {}

  @Post('sessions')
  createSession(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateChatSessionDto,
  ) {
    return this.chat.createSession(user.id, dto);
  }

  @Get('sessions')
  listSessions(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListChatQueryDto,
  ) {
    return this.chat.listSessions(user.id, query);
  }

  @Get('sessions/:sessionId/messages')
  listMessages(
    @CurrentUser() user: AuthenticatedUser,
    @Param() params: ChatSessionParamsDto,
    @Query() query: ListChatQueryDto,
  ) {
    return this.chat.listMessages(user.id, params.sessionId, query);
  }

  @Delete('sessions/:sessionId')
  deleteSession(
    @CurrentUser() user: AuthenticatedUser,
    @Param() params: ChatSessionParamsDto,
  ) {
    return this.chat.deleteSession(user.id, params.sessionId);
  }

  @Post('messages')
  @HttpCode(200)
  async sendMessage(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: SendChatMessageDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { signal, dispose } = this.observeDisconnect(req, res);
    try {
      return await this.chat.send(user.id, dto, { signal });
    } catch (error) {
      this.setRetryAfter(res, error);
      throw error;
    } finally {
      dispose();
    }
  }

  @Post('messages/stream')
  async streamMessage(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: SendChatMessageDto,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const { signal, dispose } = this.observeDisconnect(req, res);
    const start = (data: object) => {
      signal.throwIfAborted();
      res.status(200).set({
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        'X-Accel-Buffering': 'no',
      });
      res.flushHeaders();
      res.write(this.event('meta', data));
    };
    try {
      const result = await this.chat.send(user.id, dto, {
        signal,
        stream: {
          start,
          delta: async (content) => {
            signal.throwIfAborted();
            if (!res.write(this.event('delta', { content })))
              await once(res, 'drain', { signal });
          },
        },
      });
      if (signal.aborted) return;
      const ids = {
        sessionId: result.sessionId,
        userMessageId: result.userMessage?.id ?? null,
        assistantMessageId: result.assistantMessage.id,
      };
      if (!res.headersSent) start(ids);
      res.end(this.event('done', { ...ids, ...result.assistantMessage }));
    } catch (error) {
      if (signal.aborted) return;
      const exception =
        error instanceof HttpException
          ? error
          : new InternalServerErrorException();
      if (!res.headersSent) {
        this.setRetryAfter(res, error);
        throw exception;
      }
      res.end(
        this.event('error', {
          statusCode: exception.getStatus(),
          message: exception.message,
          retryAfterSeconds:
            error instanceof GeminiRateLimitException
              ? error.retryAfterSeconds
              : undefined,
        }),
      );
    } finally {
      dispose();
    }
  }

  private setRetryAfter(res: Response, error: unknown) {
    if (
      error instanceof GeminiRateLimitException &&
      error.retryAfterSeconds !== undefined
    ) {
      res.setHeader('Retry-After', String(error.retryAfterSeconds));
    }
  }

  private event(name: string, data: object) {
    return `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`;
  }

  private observeDisconnect(req: Request, res: Response) {
    const controller = new AbortController();
    const abort = () => {
      if (!res.writableEnded) controller.abort();
    };
    // IncomingMessage 'close' can fire on successful completion of the POST body.
    req.once('aborted', abort);
    res.once('close', abort);
    if (res.destroyed || req.aborted) abort();
    return {
      signal: controller.signal,
      dispose: () => {
        req.off('aborted', abort);
        res.off('close', abort);
      },
    };
  }
}
