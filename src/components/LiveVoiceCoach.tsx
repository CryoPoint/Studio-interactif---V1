import { useEffect, useRef, useState } from "react";
import { Mic, PhoneOff, Volume2, MessageSquare, Send } from "lucide-react";
import { LEVELS, type Level, type TargetLang } from "../data/curriculum";
import { getLanguagePack } from "../data/curriculumRegistry";
import { float32ToPcm16Base64, PcmPlayer24k, resampleFloat32 } from "../utils/audio";

interface TranscriptEntry {
  id: string;
  speaker: "coach" | "user";
  text: string;
}

const SCENARIOS = [
  { id: "free", label: "Conversation libre" },
  { id: "cafe", label: "Au café / Restaurant" },
  { id: "work", label: "Réunion & Appel pro" },
  { id: "travel", label: "Voyage & Transport" },
  { id: "rapid", label: "Questions réflexes" },
];

const VOICES = [
  { id: "Zephyr", label: "Zephyr (claire)" },
  { id: "Kore", label: "Kore (posée)" },
  { id: "Puck", label: "Puck (dynamique)" },
  { id: "Charon", label: "Charon (grave)" },
];

export function LiveVoiceCoach({ lang }: { lang: TargetLang }) {
  const pack = getLanguagePack(lang);
  const [level, setLevel] = useState<Level>("B1");
  const [scenario, setScenario] = useState("free");
  const [voice, setVoice] = useState("Zephyr");

  const [status, setStatus] = useState<"idle" | "connecting" | "live">("idle");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [micVolume, setMicVolume] = useState(0);
  const [transcripts, setTranscripts] = useState<TranscriptEntry[]>([]);
  const [textNudge, setTextNudge] = useState("");

  const wsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const playerRef = useRef<PcmPlayer24k | null>(null);
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [transcripts]);

  const appendTranscript = (speaker: "coach" | "user", chunk: string) => {
    if (!chunk) return;
    setTranscripts((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.speaker === speaker) {
        return [
          ...prev.slice(0, -1),
          { ...last, text: `${last.text}${chunk}` },
        ];
      }
      return [...prev, { id: `${Date.now()}-${Math.random()}`, speaker, text: chunk }];
    });
  };

  const stopSession = () => {
    try {
      processorRef.current?.disconnect();
    } catch {
      // Ignore
    }
    processorRef.current = null;

    if (inputCtxRef.current && inputCtxRef.current.state !== "closed") {
      void inputCtxRef.current.close();
    }
    inputCtxRef.current = null;

    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;

    playerRef.current?.close();
    playerRef.current = null;

    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // Ignore
      }
      wsRef.current = null;
    }

    setMicVolume(0);
    setStatus("idle");
  };

  useEffect(() => {
    stopSession();
    setTranscripts([]);
    setErrorMsg(null);
  }, [lang]);

  useEffect(() => {
    return () => {
      stopSession();
    };
  }, []);

  const startSession = async () => {
    if (status !== "idle") return;
    setErrorMsg(null);
    setTranscripts([]);
    setStatus("connecting");

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      streamRef.current = stream;

      let inputCtx: AudioContext;
      try {
        inputCtx = new AudioContext({ sampleRate: 16000 });
      } catch {
        inputCtx = new AudioContext();
      }
      if (inputCtx.state === "suspended") {
        await inputCtx.resume();
      }
      inputCtxRef.current = inputCtx;

      const player = new PcmPlayer24k();
      await player.warmup();
      playerRef.current = player;

      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const wsUrl = `${protocol}//${window.location.host}/live?lang=${encodeURIComponent(
        lang
      )}&level=${encodeURIComponent(level)}&scenario=${encodeURIComponent(
        scenario
      )}&voice=${encodeURIComponent(voice)}`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      let micStarted = false;
      const startMicStreaming = () => {
        if (micStarted || !inputCtxRef.current || !streamRef.current) return;
        micStarted = true;
        const source = inputCtx.createMediaStreamSource(stream);
        const processor = inputCtx.createScriptProcessor(4096, 1, 1);
        processorRef.current = processor;

        processor.onaudioprocess = (event) => {
          if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
          const rawChannel = event.inputBuffer.getChannelData(0);

          // Compute real mic level for visual feedback
          let sum = 0;
          for (let i = 0; i < rawChannel.length; i++) {
            sum += rawChannel[i] * rawChannel[i];
          }
          const rms = Math.sqrt(sum / rawChannel.length);
          setMicVolume(Math.min(100, Math.round(rms * 420)));

          const pcm16k =
            inputCtx.sampleRate === 16000
              ? rawChannel
              : resampleFloat32(rawChannel, inputCtx.sampleRate, 16000);
          const base64 = float32ToPcm16Base64(pcm16k);
          wsRef.current.send(JSON.stringify({ audio: base64 }));
        };

        source.connect(processor);
        processor.connect(inputCtx.destination);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.error) {
            setErrorMsg(msg.error);
            stopSession();
            return;
          }
          if (msg.status === "connected") {
            setStatus("live");
            startMicStreaming();
          }
          if (msg.audio) {
            playerRef.current?.playBase64Chunk(msg.audio);
          }
          if (msg.interrupted) {
            playerRef.current?.interrupt();
          }
          if (msg.inputTranscript) {
            appendTranscript("user", msg.inputTranscript);
          }
          if (msg.outputTranscript) {
            appendTranscript("coach", msg.outputTranscript);
          }
        } catch {
          // Ignore malformed server frame
        }
      };

      ws.onerror = () => {
        setErrorMsg("La connexion vocale en direct a été interrompue.");
        stopSession();
      };

      ws.onclose = () => {
        stopSession();
      };
    } catch {
      setErrorMsg(
        "Impossible d'accéder au microphone. Autorisez le micro dans votre navigateur puis réessayez."
      );
      stopSession();
    }
  };

  const sendLiveNudge = (text: string) => {
    const clean = text.trim();
    if (!clean || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    wsRef.current.send(JSON.stringify({ text: clean }));
    appendTranscript("user", clean);
  };

  return (
    <section className="space-y-6">
      <div className="border-b border-slate-200 pb-5">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
          Coach vocal en direct — Écouter &amp; parler ({pack.flagLabel})
        </h1>
        <p className="mt-1.5 text-sm sm:text-base text-slate-600 max-w-2xl">
          Parlez librement dans votre micro : votre coach vous écoute en temps réel, vous répond à l'oral en {pack.nameFr} et vous corrige si besoin.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Controls & Live Mic */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-2">
                Votre niveau d'{pack.nameFr}
              </label>
              <div className="flex flex-wrap gap-1 p-1 bg-slate-100 rounded-lg">
                {LEVELS.map((lvl) => (
                  <button
                    key={lvl.id}
                    type="button"
                    disabled={status !== "idle"}
                    onClick={() => setLevel(lvl.id)}
                    className={`flex-1 px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors disabled:opacity-60 ${
                      level === lvl.id
                        ? "bg-white text-slate-900 shadow-sm"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {lvl.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label
                htmlFor="scenario-select"
                className="block text-xs font-semibold text-slate-600 mb-1.5"
              >
                Situation de conversation
              </label>
              <select
                id="scenario-select"
                value={scenario}
                disabled={status !== "idle"}
                onChange={(e) => setScenario(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 bg-slate-50 text-slate-800 focus:outline-none focus:border-blue-500 disabled:opacity-60"
              >
                {SCENARIOS.map((sc) => (
                  <option key={sc.id} value={sc.id}>
                    {sc.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="voice-select"
                className="block text-xs font-semibold text-slate-600 mb-1.5"
              >
                Voix du coach
              </label>
              <select
                id="voice-select"
                value={voice}
                disabled={status !== "idle"}
                onChange={(e) => setVoice(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 bg-slate-50 text-slate-800 focus:outline-none focus:border-blue-500 disabled:opacity-60"
              >
                {VOICES.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Live Mic Control */}
          <div className="pt-2 border-t border-slate-100 space-y-4">
            {status === "idle" ? (
              <button
                type="button"
                onClick={startSession}
                className="w-full inline-flex items-center justify-center gap-2.5 px-5 py-3.5 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 transition-colors min-h-[48px]"
              >
                <Mic className="w-4 h-4" />
                <span>Démarrer la conversation vocale</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={stopSession}
                className="w-full inline-flex items-center justify-center gap-2.5 px-5 py-3.5 rounded-xl bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700 transition-colors min-h-[48px]"
              >
                <PhoneOff className="w-4 h-4" />
                <span>
                  {status === "connecting"
                    ? "Connexion en cours..."
                    : "Terminer la session"}
                </span>
              </button>
            )}

            {status === "live" && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-600">
                  <span className="inline-flex items-center gap-2 font-medium text-emerald-700">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                    Micro actif — parlez naturellement
                  </span>
                  <span className="font-mono tabular-nums">{micVolume}%</span>
                </div>
                <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-blue-600 transition-all duration-75"
                    style={{ width: `${micVolume}%` }}
                  />
                </div>
              </div>
            )}

            {errorMsg && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 leading-relaxed">
                {errorMsg}
              </div>
            )}
          </div>

          {status === "live" && (
            <div className="space-y-2 pt-2 border-t border-slate-100">
              <p className="text-xs font-medium text-slate-500">
                Commandes rapides pendant l'appel :
              </p>
              <div className="flex flex-wrap gap-2">
                {pack.voiceQuickCommands.map((cmd) => (
                  <button
                    key={cmd}
                    type="button"
                    onClick={() => sendLiveNudge(cmd)}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-700 hover:bg-slate-50 text-left"
                  >
                    {cmd}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right: Live Transcript Feed */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 flex flex-col h-[500px]">
          <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Volume2 className="w-4 h-4 text-blue-600" />
              <span>Transcription en direct</span>
            </div>
            <span className="text-xs text-slate-500">
              {pack.flagLabel} · Niveau {level}
            </span>
          </div>

          <div className="flex-1 overflow-y-auto p-6 space-y-4">
            {transcripts.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center space-y-2 text-slate-500">
                <MessageSquare className="w-7 h-7 text-slate-300" />
                <p className="text-sm font-medium text-slate-700">
                  Prêt pour votre session orale ({pack.nameFr})
                </p>
                <p className="text-xs max-w-sm leading-relaxed">
                  Lancez la conversation vocale à gauche. Le coach commencera à vous parler en {pack.nameFr} et affichera ici ce qu'il dit et ce que vous dites.
                </p>
              </div>
            ) : (
              transcripts.map((item) => (
                <div
                  key={item.id}
                  className={`flex ${
                    item.speaker === "user" ? "justify-end" : "justify-start"
                  }`}
                >
                  <div
                    className={`max-w-[82%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                      item.speaker === "user"
                        ? "bg-blue-600 text-white"
                        : "bg-slate-100 text-slate-900"
                    }`}
                  >
                    <span className="block text-[11px] opacity-75 mb-0.5 font-medium">
                      {item.speaker === "user" ? "Vous" : "Coach"}
                    </span>
                    {item.text}
                  </div>
                </div>
              ))
            )}
            <div ref={transcriptEndRef} />
          </div>

          {status === "live" && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendLiveNudge(textNudge);
                setTextNudge("");
              }}
              className="p-4 border-t border-slate-100 flex gap-2"
            >
              <input
                type="text"
                value={textNudge}
                onChange={(e) => setTextNudge(e.target.value)}
                placeholder="Ou écrivez un message au coach pendant l'appel..."
                className="flex-1 px-3.5 py-2 text-sm rounded-xl border border-slate-200 focus:outline-none focus:border-blue-600"
              />
              <button
                type="submit"
                disabled={!textNudge.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Envoyer</span>
              </button>
            </form>
          )}
        </div>
      </div>
    </section>
  );
}
