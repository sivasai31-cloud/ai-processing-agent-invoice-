import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Copy,
  Languages,
  Mic,
  MicOff,
  RotateCcw,
  Volume2,
} from 'lucide-react';

const TARGET_LANGUAGES = [
  { code: 'es-ES', label: 'Spanish (es-ES)' },
  { code: 'fr-FR', label: 'French (fr-FR)' },
  { code: 'de-DE', label: 'German (de-DE)' },
  { code: 'hi-IN', label: 'Hindi (hi-IN)' },
  { code: 'ja-JP', label: 'Japanese (ja-JP)' },
  { code: 'zh-CN', label: 'Mandarin Chinese (zh-CN)' },
  { code: 'pt-BR', label: 'Portuguese (pt-BR)' },
  { code: 'ko-KR', label: 'Korean (ko-KR)' },
  { code: 'ar-XA', label: 'Arabic (ar-XA)' },
  { code: 'en-US', label: 'English (en-US)' },
];

const PRESET_VOICES = [
  { id: '', label: 'Mirror Speaker (Auto)' },
  { id: 'Zephyr', label: 'Zephyr' },
  { id: 'Kore', label: 'Kore' },
  { id: 'Puck', label: 'Puck' },
  { id: 'Charon', label: 'Charon' },
  { id: 'Fenrir', label: 'Fenrir' },
];

type ConnectionStatus = 'idle' | 'connecting' | 'live' | 'error';

function float32ToPcm16Base64(samples: Float32Array): string {
  const pcm = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    pcm[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
  }
  const bytes = new Uint8Array(pcm.buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64Pcm16ToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const sampleCount = Math.floor(bytes.byteLength / 2);
  const floatSamples = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    floatSamples[i] = view.getInt16(i * 2, true) / 32768;
  }
  return floatSamples;
}

export function LiveTranslationView() {
  const [targetLang, setTargetLang] = useState('es-ES');
  const [voiceName, setVoiceName] = useState('');
  const [status, setStatus] = useState<ConnectionStatus>('idle');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [micLevel, setMicLevel] = useState(0);
  const [inputTranscript, setInputTranscript] = useState('');
  const [outputTranscript, setOutputTranscript] = useState('');
  const [copiedSide, setCopiedSide] = useState<'in' | 'out' | null>(null);

  const activeRef = useRef(false);
  const wsRef = useRef<WebSocket | null>(null);
  const captureCtxRef = useRef<AudioContext | null>(null);
  const playbackCtxRef = useRef<AudioContext | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const scheduledSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());

  const clearScheduledPlayback = () => {
    scheduledSourcesRef.current.forEach((src) => {
      try {
        src.stop();
      } catch {
        // Ignore already-stopped source
      }
    });
    scheduledSourcesRef.current.clear();
    if (playbackCtxRef.current) {
      nextStartTimeRef.current = playbackCtxRef.current.currentTime;
    } else {
      nextStartTimeRef.current = 0;
    }
  };

  const stopSession = () => {
    activeRef.current = false;
    setMicLevel(0);

    try {
      processorRef.current?.disconnect();
    } catch {
      // ignore
    }
    processorRef.current = null;

    mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
    mediaStreamRef.current = null;

    if (captureCtxRef.current) {
      void captureCtxRef.current.close().catch(() => {});
      captureCtxRef.current = null;
    }

    clearScheduledPlayback();
    if (playbackCtxRef.current) {
      void playbackCtxRef.current.close().catch(() => {});
      playbackCtxRef.current = null;
    }

    if (wsRef.current) {
      try {
        if (wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: 'stop' }));
        }
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }

    setStatus((prev) => (prev === 'error' ? 'error' : 'idle'));
  };

  useEffect(() => {
    return () => {
      stopSession();
    };
  }, []);

  const scheduleAudioChunk = (base64Data: string) => {
    const ctx = playbackCtxRef.current;
    if (!ctx) return;

    const floatSamples = base64Pcm16ToFloat32(base64Data);
    if (floatSamples.length === 0) return;

    const buffer = ctx.createBuffer(1, floatSamples.length, 24000);
    buffer.getChannelData(0).set(floatSamples);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);

    const startTime = Math.max(ctx.currentTime + 0.02, nextStartTimeRef.current);
    source.start(startTime);
    nextStartTimeRef.current = startTime + buffer.duration;

    scheduledSourcesRef.current.add(source);
    source.onended = () => {
      scheduledSourcesRef.current.delete(source);
    };
  };

  const startSession = async () => {
    if (status === 'connecting' || status === 'live') return;
    setErrorMsg(null);
    setStatus('connecting');

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Microphone capture is not supported in this browser context.');
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
        },
      });
      mediaStreamRef.current = stream;

      const captureCtx = new AudioContext({ sampleRate: 16000 });
      const playbackCtx = new AudioContext({ sampleRate: 24000 });
      await captureCtx.resume();
      await playbackCtx.resume();
      captureCtxRef.current = captureCtx;
      playbackCtxRef.current = playbackCtx;
      nextStartTimeRef.current = playbackCtx.currentTime;

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const query = new URLSearchParams({
        lang: targetLang,
        ...(voiceName ? { voice: voiceName } : {}),
      });
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws/live-translate?${query.toString()}`);
      wsRef.current = ws;

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data as string) as {
            type: string;
            text?: string;
            data?: string;
            error?: string;
          };

          if (msg.type === 'ready') {
            activeRef.current = true;
            setStatus('live');

            const source = captureCtx.createMediaStreamSource(stream);
            const processor = captureCtx.createScriptProcessor(4096, 1, 1);
            processorRef.current = processor;

            processor.onaudioprocess = (audioEvent) => {
              if (!activeRef.current || wsRef.current?.readyState !== WebSocket.OPEN) {
                return;
              }
              const inputData = audioEvent.inputBuffer.getChannelData(0);
              let sumSq = 0;
              for (let i = 0; i < inputData.length; i++) {
                sumSq += inputData[i] * inputData[i];
              }
              const rms = Math.sqrt(sumSq / inputData.length);
              setMicLevel(Math.min(100, Math.round(rms * 320)));

              const base64Pcm = float32ToPcm16Base64(inputData);
              wsRef.current.send(JSON.stringify({ type: 'audio', data: base64Pcm }));
            };

            source.connect(processor);
            processor.connect(captureCtx.destination);
          } else if (msg.type === 'input_transcript' && msg.text) {
            setInputTranscript((prev) => (prev ? `${prev} ${msg.text}` : msg.text!));
          } else if (msg.type === 'output_transcript' && msg.text) {
            setOutputTranscript((prev) => (prev ? `${prev} ${msg.text}` : msg.text!));
          } else if (msg.type === 'audio' && msg.data) {
            scheduleAudioChunk(msg.data);
          } else if (msg.type === 'interrupted') {
            clearScheduledPlayback();
          } else if (msg.type === 'error') {
            setErrorMsg(msg.error || 'Live translation stream error.');
            setStatus('error');
            stopSession();
          } else if (msg.type === 'closed') {
            stopSession();
          }
        } catch {
          // Ignore malformed WS message
        }
      };

      ws.onerror = () => {
        setErrorMsg('WebSocket connection to translation bridge failed.');
        setStatus('error');
        stopSession();
      };

      ws.onclose = () => {
        if (activeRef.current) {
          stopSession();
        }
      };
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not start live translation.');
      setStatus('error');
      stopSession();
    }
  };

  const copyText = (side: 'in' | 'out') => {
    const text = side === 'in' ? inputTranscript : outputTranscript;
    if (!text) return;
    void navigator.clipboard.writeText(text);
    setCopiedSide(side);
    setTimeout(() => setCopiedSide(null), 1500);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/[0.08] pb-5">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-[0.2em] text-[#D5FF32]">
            Real-Time Audio Interpreter
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[#F7F8F5] mt-1">
            Live Speech Translation
          </h1>
          <p className="text-sm text-[#A1A69C] mt-1">
            Stream vendor calls or finance briefings through low-latency duplex audio translation
            with simultaneous source and target transcripts.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs font-mono px-3 py-1.5 rounded-lg border border-white/[0.1] bg-[#11130F]">
          <span
            className={`w-2 h-2 rounded-full ${
              status === 'live'
                ? 'bg-[#D5FF32]'
                : status === 'connecting'
                ? 'bg-[#A1A69C]'
                : 'bg-[#6E736A]'
            }`}
          />
          <span className="text-[#F7F8F5] uppercase tracking-wider">
            {status === 'live'
              ? 'Session Active'
              : status === 'connecting'
              ? 'Connecting'
              : status === 'error'
              ? 'Error'
              : 'Standby'}
          </span>
        </div>
      </div>

      {/* Controls */}
      <div className="rounded-xl border border-white/[0.08] bg-[#11130F] p-5 sm:p-6">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          <div className="md:col-span-4">
            <label
              htmlFor="target-lang"
              className="block text-[11px] font-mono uppercase tracking-[0.14em] text-[#A1A69C] mb-1.5"
            >
              Target Language
            </label>
            <select
              id="target-lang"
              value={targetLang}
              disabled={status === 'live' || status === 'connecting'}
              onChange={(e) => setTargetLang(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-white/[0.12] bg-[#090B08] text-sm text-[#F7F8F5] focus:outline-none focus:border-[#D5FF32] disabled:opacity-50"
            >
              {TARGET_LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.label}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-4">
            <label
              htmlFor="voice-preset"
              className="block text-[11px] font-mono uppercase tracking-[0.14em] text-[#A1A69C] mb-1.5"
            >
              Output Voice
            </label>
            <select
              id="voice-preset"
              value={voiceName}
              disabled={status === 'live' || status === 'connecting'}
              onChange={(e) => setVoiceName(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-white/[0.12] bg-[#090B08] text-sm text-[#F7F8F5] focus:outline-none focus:border-[#D5FF32] disabled:opacity-50"
            >
              {PRESET_VOICES.map((v) => (
                <option key={v.id || 'mirror'} value={v.id}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-4 flex items-center gap-2">
            {status === 'live' || status === 'connecting' ? (
              <button
                type="button"
                onClick={stopSession}
                className="flex-1 h-10 px-4 rounded-lg border border-[#D5FF32] bg-[#090B08] text-[#D5FF32] font-semibold text-sm flex items-center justify-center gap-2 hover:bg-[#D5FF32]/10 transition-colors cursor-pointer"
              >
                <MicOff className="w-4 h-4" aria-hidden="true" />
                <span>Stop Session</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={startSession}
                className="flex-1 h-10 px-4 rounded-lg bg-[#D5FF32] text-[#090B08] font-semibold text-sm flex items-center justify-center gap-2 hover:bg-[#e1ff63] transition-colors cursor-pointer"
              >
                <Mic className="w-4 h-4" aria-hidden="true" />
                <span>Start Microphone</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setInputTranscript('');
                setOutputTranscript('');
              }}
              title="Clear transcripts"
              className="h-10 px-3 rounded-lg border border-white/[0.12] bg-[#090B08] text-[#A1A69C] hover:text-[#F7F8F5] hover:border-white/25 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Live Microphone Gain Bar */}
        <div className="mt-4 pt-4 border-t border-white/[0.08] flex items-center gap-3">
          <span className="text-[11px] font-mono uppercase tracking-wider text-[#A1A69C] shrink-0">
            Mic Input
          </span>
          <div className="flex-1 h-2 rounded-full bg-[#090B08] border border-white/[0.08] overflow-hidden">
            <div
              className="h-full bg-[#D5FF32] transition-[width] duration-75"
              style={{ width: `${micLevel}%` }}
            />
          </div>
          <span className="text-[11px] font-mono text-[#6E736A] tabular-nums w-16 text-right">
            16 kHz
          </span>
        </div>

        {errorMsg && (
          <div className="mt-4 p-3 rounded-lg border border-white/[0.16] bg-[#090B08] text-xs text-[#F7F8F5] flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-[#D5FF32] shrink-0" aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
        )}
      </div>

      {/* Transcript Panels */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-white/[0.08] bg-[#11130F] p-5 flex flex-col min-h-[280px]">
          <div className="flex items-center justify-between border-b border-white/[0.08] pb-3 mb-3">
            <div className="flex items-center gap-2">
              <Languages className="w-4 h-4 text-[#A1A69C]" aria-hidden="true" />
              <span className="text-xs font-mono uppercase tracking-[0.14em] text-[#A1A69C]">
                Source Audio Transcript
              </span>
            </div>
            <button
              type="button"
              disabled={!inputTranscript}
              onClick={() => copyText('in')}
              className="text-xs font-mono text-[#A1A69C] hover:text-[#D5FF32] disabled:opacity-40 flex items-center gap-1 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{copiedSide === 'in' ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
          <div className="flex-1 text-sm text-[#F7F8F5]/90 leading-relaxed whitespace-pre-wrap">
            {inputTranscript || (
              <span className="text-[#6E736A]">
                Start the microphone and speak naturally. Transcribed source speech appears here in
                real time.
              </span>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-[#D5FF32]/25 bg-[#11130F] p-5 flex flex-col min-h-[280px]">
          <div className="flex items-center justify-between border-b border-white/[0.08] pb-3 mb-3">
            <div className="flex items-center gap-2">
              <Volume2 className="w-4 h-4 text-[#D5FF32]" aria-hidden="true" />
              <span className="text-xs font-mono uppercase tracking-[0.14em] text-[#D5FF32]">
                Translated Output ({targetLang})
              </span>
            </div>
            <button
              type="button"
              disabled={!outputTranscript}
              onClick={() => copyText('out')}
              className="text-xs font-mono text-[#A1A69C] hover:text-[#D5FF32] disabled:opacity-40 flex items-center gap-1 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{copiedSide === 'out' ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
          <div className="flex-1 text-sm text-[#F7F8F5] leading-relaxed whitespace-pre-wrap">
            {outputTranscript || (
              <span className="text-[#6E736A]">
                Translated 24 kHz speech plays automatically through your speakers while its
                transcript streams here.
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
