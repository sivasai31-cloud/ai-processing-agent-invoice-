import type { Server as HttpServer, IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { GoogleGenAI, Modality, type LiveServerMessage } from '@google/genai';
import { WebSocket, WebSocketServer } from 'ws';

const LIVE_TRANSLATE_MODEL = 'gemini-4-live-translate';

const ALLOWED_TARGET_LANGUAGES = new Set([
  'en-US',
  'es-ES',
  'fr-FR',
  'de-DE',
  'hi-IN',
  'ja-JP',
  'zh-CN',
  'pt-BR',
  'ko-KR',
  'ar-XA',
]);

const ALLOWED_VOICES = new Set(['Zephyr', 'Kore', 'Puck', 'Charon', 'Fenrir']);

function getLiveClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey.trim() === '' || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function safeSend(ws: WebSocket, payload: unknown) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

export function attachLiveTranslationWss(httpServer: HttpServer) {
  const wss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    const rawUrl = req.url ?? '/';
    if (!rawUrl.startsWith('/ws/live-translate')) {
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  });

  wss.on('connection', async (ws: WebSocket, req: IncomingMessage) => {
    let closedByClient = false;
    let session: Awaited<ReturnType<GoogleGenAI['live']['connect']>> | null = null;

    const url = new URL(req.url ?? '/ws/live-translate', 'http://localhost');
    const requestedLang = url.searchParams.get('lang') ?? 'es-ES';
    const requestedVoice = url.searchParams.get('voice') ?? '';

    const targetLanguageCode = ALLOWED_TARGET_LANGUAGES.has(requestedLang)
      ? requestedLang
      : 'es-ES';
    const voiceName = ALLOWED_VOICES.has(requestedVoice) ? requestedVoice : '';

    try {
      const liveAi = getLiveClient();

      // Build Live Translate config strictly per live_api.md (no tools, no thinkingConfig)
      const liveConfig: Record<string, unknown> = {
        responseModalities: [Modality.AUDIO],
        inputAudioTranscription: {},
        outputAudioTranscription: {},
        translationConfig: {
          targetLanguageCode,
          echoTargetLanguage: false,
        },
      };

      if (voiceName) {
        liveConfig.speechConfig = {
          voiceConfig: {
            prebuiltVoiceConfig: {
              voiceName,
            },
          },
        };
      }

      session = await liveAi.live.connect({
        model: LIVE_TRANSLATE_MODEL,
        config: liveConfig as Parameters<GoogleGenAI['live']['connect']>[0]['config'],
        callbacks: {
          onopen: () => {
            safeSend(ws, {
              type: 'ready',
              targetLanguageCode,
              voiceName: voiceName || 'mirror',
            });
          },
          onmessage: (message: LiveServerMessage) => {
            const serverContent = message.serverContent;
            if (!serverContent) return;

            if (serverContent.interrupted) {
              safeSend(ws, { type: 'interrupted' });
            }

            if (serverContent.inputTranscription?.text) {
              safeSend(ws, {
                type: 'input_transcript',
                text: serverContent.inputTranscription.text,
              });
            }

            if (serverContent.outputTranscription?.text) {
              safeSend(ws, {
                type: 'output_transcript',
                text: serverContent.outputTranscription.text,
              });
            }

            const parts = serverContent.modelTurn?.parts ?? [];
            for (const part of parts) {
              if (
                part.inlineData?.data &&
                (!part.inlineData.mimeType || part.inlineData.mimeType.startsWith('audio/'))
              ) {
                safeSend(ws, {
                  type: 'audio',
                  data: part.inlineData.data,
                  mimeType: part.inlineData.mimeType ?? 'audio/pcm;rate=24000',
                });
              }
            }

            if (serverContent.turnComplete) {
              safeSend(ws, { type: 'turn_complete' });
            }
          },
          onerror: (err: unknown) => {
            const msg = err instanceof Error ? err.message : 'Live translation stream error.';
            safeSend(ws, { type: 'error', error: msg });
          },
          onclose: () => {
            if (!closedByClient) {
              safeSend(ws, { type: 'closed' });
              if (ws.readyState === WebSocket.OPEN) {
                ws.close();
              }
            }
          },
        },
      });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to establish Gemini Live translation session.';
      safeSend(ws, { type: 'error', error: msg });
      ws.close();
      return;
    }

    ws.on('message', (raw) => {
      if (!session) return;
      try {
        const msg = JSON.parse(raw.toString()) as { type?: string; data?: string };
        if (msg.type === 'audio' && typeof msg.data === 'string' && msg.data.length > 0) {
          session.sendRealtimeInput({
            audio: {
              data: msg.data,
              mimeType: 'audio/pcm;rate=16000',
            },
          });
        } else if (msg.type === 'stop') {
          closedByClient = true;
          session.close();
          ws.close();
        }
      } catch {
        // Ignore malformed client audio frame
      }
    });

    ws.on('close', () => {
      closedByClient = true;
      try {
        session?.close();
      } catch {
        // Already closed
      }
    });
  });
}
