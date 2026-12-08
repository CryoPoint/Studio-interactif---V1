import { useEffect, useMemo, useRef, useState } from "react";
import {
  Send,
  Mic,
  Square,
  Timer,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Copy,
  Check,
  ArrowRight,
  Eye,
  Shuffle,
} from "lucide-react";
import {
  LEVELS,
  shuffleArray,
  type Level,
  type RapidPrompt,
  type TargetLang,
} from "../data/curriculum";
import { getLanguagePack } from "../data/curriculumRegistry";
import { blobToBase64 } from "../utils/audio";
import { SpeakButton } from "./SpeakButton";

interface EvaluationResult {
  isNatural: boolean;
  score: number;
  correctedReply: string;
  feedbackFrench: string;
  fastAlternatives: {
    label: string;
    english: string;
    french: string;
  }[];
}

const CHANNELS: ("Tous" | RapidPrompt["channel"])[] = [
  "Tous",
  "Au café",
  "SMS ami",
  "Message pro",
  "Voyage",
  "Appel vocal",
];

export function RapidReplyArena({ lang }: { lang: TargetLang }) {
  const pack = getLanguagePack(lang);

  const [levelFilter, setLevelFilter] = useState<Level | "ALL">("ALL");
  const [channelFilter, setChannelFilter] = useState<"Tous" | RapidPrompt["channel"]>("Tous");
  const [shuffleSeed, setShuffleSeed] = useState(0);
  const [promptIdx, setPromptIdx] = useState(0);
  const [timerLimit, setTimerLimit] = useState<0 | 15 | 30>(15);
  const [secondsLeft, setSecondsLeft] = useState<number>(15);
  const [showFrenchHint, setShowFrenchHint] = useState(false);

  const [replyText, setReplyText] = useState("");
  const [evaluating, setEvaluating] = useState(false);
  const [evaluation, setEvaluation] = useState<EvaluationResult | null>(null);
  const [evalError, setEvalError] = useState<string | null>(null);

  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  useEffect(() => {
    setLevelFilter("ALL");
    setChannelFilter("Tous");
    setShuffleSeed(0);
    setPromptIdx(0);
    setShowFrenchHint(false);
    setReplyText("");
    setEvaluation(null);
    setEvalError(null);
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // Ignore
      }
    }
    micStreamRef.current?.getTracks().forEach((t) => t.stop());
    setRecording(false);
  }, [lang]);

  useEffect(() => {
    return () => {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // Ignore
        }
      }
      micStreamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const filteredPrompts = useMemo(() => {
    const byLevel =
      levelFilter === "ALL"
        ? pack.rapidPrompts
        : pack.rapidPrompts.filter((p) => p.level === levelFilter);
    const byChannel =
      channelFilter === "Tous"
        ? byLevel
        : byLevel.filter((p) => p.channel === channelFilter);
    const base = byChannel.length > 0 ? byChannel : byLevel.length > 0 ? byLevel : pack.rapidPrompts;
    return shuffleSeed === 0 ? base : shuffleArray(base);
  }, [pack.rapidPrompts, levelFilter, channelFilter, shuffleSeed]);

  const safeIdx = filteredPrompts.length > 0 ? promptIdx % filteredPrompts.length : 0;
  const currentPrompt = filteredPrompts[safeIdx] ?? pack.rapidPrompts[0];

  // Reset timer when prompt or timerLimit changes
  useEffect(() => {
    if (timerLimit === 0 || evaluation) {
      setSecondsLeft(0);
      return;
    }
    setSecondsLeft(timerLimit);
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, [currentPrompt.id, timerLimit, evaluation]);

  const handleEvaluate = async (textOverride?: string) => {
    const textToSend = (textOverride ?? replyText).trim();
    if (!textToSend || evaluating) return;
    setEvaluating(true);
    setEvalError(null);

    try {
      const res = await fetch("/api/evaluate-reply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scenario: `${currentPrompt.channel} — ${currentPrompt.sender}`,
          promptEnglish: currentPrompt.promptEn,
          userReply: textToSend,
          level: currentPrompt.level,
          targetLang: lang,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Impossible d'évaluer votre réponse.");
      }
      setEvaluation(data as EvaluationResult);
    } catch (err) {
      setEvalError(err instanceof Error ? err.message : "Erreur d'évaluation.");
    } finally {
      setEvaluating(false);
    }
  };

  const toggleRecording = async () => {
    if (recording) {
      mediaRecorderRef.current?.stop();
      setRecording(false);
      return;
    }
    setEvalError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micStreamRef.current = stream;
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        micStreamRef.current = null;
        const blob = new Blob(audioChunksRef.current, {
          type: recorder.mimeType || "audio/webm",
        });
        if (blob.size < 200) {
          setEvalError("Enregistrement trop court. Maintenez le micro actif 1 à 2 secondes.");
          return;
        }
        setTranscribing(true);
        try {
          const audioBase64 = await blobToBase64(blob);
          const res = await fetch("/api/transcribe", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              audioBase64,
              mimeType: blob.type || "audio/webm",
              langHint: lang,
            }),
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || "Erreur de transcription.");
          if (data.transcript) {
            setReplyText(data.transcript);
          } else {
            setEvalError("Aucune parole détectée. Réessayez près du micro.");
          }
        } catch (err) {
          setEvalError(
            err instanceof Error ? err.message : "Erreur lors de l'écoute."
          );
        } finally {
          setTranscribing(false);
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch {
      setEvalError("Accès au microphone refusé. Vérifiez les permissions du navigateur.");
    }
  };

  const nextScenario = () => {
    setEvaluation(null);
    setEvalError(null);
    setReplyText("");
    setShowFrenchHint(false);
    setPromptIdx((i) => (i + 1) % filteredPrompts.length);
  };

  const handleCopy = async (text: string, idx: number) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedIdx(idx);
      setTimeout(() => setCopiedIdx(null), 1500);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <section className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Réponse rapide &amp; messages réflexes ({pack.flagLabel})
          </h1>
          <p className="mt-1.5 text-sm sm:text-base text-slate-600 max-w-2xl">
            Habituez votre cerveau à comprendre un message ou une question en {pack.nameFr} et à répondre vite par écrit ou au micro.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Timer selector */}
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {[
              { val: 15 as const, label: "15s" },
              { val: 30 as const, label: "30s" },
              { val: 0 as const, label: "Libre" },
            ].map((t) => (
              <button
                key={t.label}
                type="button"
                onClick={() => setTimerLimit(t.val)}
                className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  timerLimit === t.val
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* Level selector */}
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => {
                setLevelFilter("ALL");
                setPromptIdx(0);
                setEvaluation(null);
              }}
              className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                levelFilter === "ALL"
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Tous ({pack.rapidPrompts.length})
            </button>
            {LEVELS.map((lvl) => (
              <button
                key={lvl.id}
                type="button"
                onClick={() => {
                  setLevelFilter(lvl.id);
                  setPromptIdx(0);
                  setEvaluation(null);
                }}
                className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                  levelFilter === lvl.id
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {lvl.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              setShuffleSeed((s) => s + 1);
              setPromptIdx(0);
              setEvaluation(null);
              setEvalError(null);
              setReplyText("");
              setShowFrenchHint(false);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
          >
            <Shuffle className="w-3.5 h-3.5 text-blue-600" />
            <span>Mélanger</span>
          </button>
        </div>
      </div>

      {/* Channel filter */}
      <div className="flex flex-wrap items-center gap-1.5">
        {CHANNELS.map((ch) => (
          <button
            key={ch}
            type="button"
            onClick={() => {
              setChannelFilter(ch);
              setPromptIdx(0);
              setEvaluation(null);
              setEvalError(null);
              setReplyText("");
            }}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
              channelFilter === ch
                ? "border-blue-600 bg-blue-50 text-blue-800"
                : "border-slate-200 bg-white text-slate-600 hover:text-slate-900"
            }`}
          >
            {ch}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Incoming message + reply composer */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
          <div className="flex items-center justify-between gap-3">
            <div className="text-xs text-slate-500">
              <span className="font-semibold text-slate-900">
                {currentPrompt.channel}
              </span>{" "}
              <span aria-hidden="true">·</span> {currentPrompt.sender}{" "}
              <span aria-hidden="true">·</span> Niveau {currentPrompt.level}{" "}
              <span aria-hidden="true">·</span>{" "}
              <span className="font-mono tabular-nums">
                {safeIdx + 1}/{filteredPrompts.length}
              </span>
            </div>

            {timerLimit > 0 && !evaluation && (
              <div
                className={`inline-flex items-center gap-1.5 text-xs font-mono font-semibold tabular-nums ${
                  secondsLeft === 0
                    ? "text-rose-700"
                    : secondsLeft <= 5
                    ? "text-rose-600"
                    : "text-slate-600"
                }`}
              >
                <Timer className="w-3.5 h-3.5" />
                <span>{secondsLeft === 0 ? "Temps écoulé !" : `${secondsLeft}s`}</span>
              </div>
            )}
          </div>

          {/* Incoming bubble */}
          <div className="rounded-2xl bg-slate-50 border border-slate-200 p-5 space-y-3">
            <p className="text-lg sm:text-xl font-semibold text-slate-900 leading-snug">
              “{currentPrompt.promptEn}”
            </p>
            {showFrenchHint && (
              <p className="text-sm text-slate-600">{currentPrompt.promptFr}</p>
            )}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <SpeakButton
                text={currentPrompt.promptEn}
                lang={lang}
                label="Écouter le message"
                compact
              />
              <button
                type="button"
                onClick={() => setShowFrenchHint((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-600 hover:text-slate-900 min-h-[36px]"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>{showFrenchHint ? "Masquer traduction" : "Aide en français"}</span>
              </button>
            </div>
          </div>

          {/* Quick Starters */}
          <div className="space-y-2">
            <p className="text-xs font-medium text-slate-500">
              Modèles rapides (cliquez pour pré-remplir, ou écrivez / parlez votre propre réponse) :
            </p>
            <div className="flex flex-wrap gap-2">
              {currentPrompt.quickStarters.map((starter) => (
                <button
                  key={starter}
                  type="button"
                  onClick={() => setReplyText(starter)}
                  className="text-left px-3 py-2 rounded-lg border border-slate-200 bg-white hover:border-blue-400 hover:bg-blue-50/40 text-xs text-slate-700 transition-colors"
                >
                  {starter}
                </button>
              ))}
            </div>
          </div>

          {/* Reply composer (Type or Speak) */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleEvaluate();
            }}
            className="space-y-3"
          >
            <textarea
              rows={3}
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              placeholder={`Tapez ou dictez votre réponse rapide en ${pack.nameFr}...`}
              className="w-full px-4 py-3 text-sm sm:text-base rounded-xl border border-slate-300 focus:outline-none focus:border-blue-600 resize-none"
            />

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={toggleRecording}
                  disabled={transcribing}
                  className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border text-xs font-semibold transition-colors min-h-[40px] ${
                    recording
                      ? "border-rose-500 bg-rose-50 text-rose-700"
                      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  {transcribing ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : recording ? (
                    <Square className="w-3.5 h-3.5 fill-rose-600 text-rose-600" />
                  ) : (
                    <Mic className="w-4 h-4 text-blue-600" />
                  )}
                  <span>
                    {transcribing
                      ? "Transcription..."
                      : recording
                      ? "Stopper le micro"
                      : "Répondre à l'oral"}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={nextScenario}
                  className="px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-50 min-h-[40px]"
                >
                  Passer au suivant
                </button>
              </div>

              <button
                type="submit"
                disabled={evaluating || !replyText.trim()}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 transition-colors disabled:opacity-50 min-h-[40px]"
              >
                {evaluating ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                <span>{evaluating ? "Analyse..." : "Envoyer & corriger"}</span>
              </button>
            </div>
          </form>

          {evalError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
              {evalError}
            </div>
          )}
        </div>

        {/* Right: Evaluation & Fast Native Alternatives */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
          {evaluation ? (
            <>
              <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-4">
                <div className="flex items-center gap-2">
                  {evaluation.isNatural ? (
                    <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                  ) : (
                    <AlertCircle className="w-5 h-5 text-amber-600" />
                  )}
                  <span className="font-bold text-slate-900 text-base">
                    {evaluation.isNatural
                      ? "Réponse naturelle !"
                      : "Compréhensible, améliorable"}
                  </span>
                </div>
                <span className="font-mono text-sm font-semibold text-blue-700 tabular-nums">
                  {evaluation.score}/100
                </span>
              </div>

              <div className="space-y-2">
                <span className="text-xs font-medium text-slate-500">
                  Version recommandée
                </span>
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 flex items-center justify-between gap-3">
                  <p className="text-sm font-semibold text-slate-900">
                    {evaluation.correctedReply}
                  </p>
                  <SpeakButton text={evaluation.correctedReply} lang={lang} compact />
                </div>
              </div>

              <p className="text-sm text-slate-700 leading-relaxed">
                {evaluation.feedbackFrench}
              </p>

              <div className="space-y-2.5 pt-2 border-t border-slate-100">
                <h3 className="text-xs font-semibold text-slate-500">
                  3 réponses rapides à retenir
                </h3>
                {evaluation.fastAlternatives.map((alt, i) => (
                  <div
                    key={alt.label}
                    className="rounded-xl border border-slate-200 p-3.5 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-blue-700">
                        {alt.label}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <SpeakButton text={alt.english} lang={lang} label="Son" compact />
                        <button
                          type="button"
                          onClick={() => handleCopy(alt.english, i)}
                          aria-label="Copier cette réponse"
                          className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
                        >
                          {copiedIdx === i ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                    <p className="text-sm font-medium text-slate-900">
                      {alt.english}
                    </p>
                    <p className="text-xs text-slate-500">{alt.french}</p>
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={nextScenario}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition-colors min-h-[42px]"
              >
                <span>Message suivant</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </>
          ) : (
            <div className="py-10 text-center space-y-3">
              <p className="text-sm font-semibold text-slate-900">
                Correction instantanée &amp; variantes rapides
              </p>
              <p className="text-xs text-slate-500 max-w-xs mx-auto leading-relaxed">
                Envoyez votre réponse par écrit ou dictez-la au micro en {pack.nameFr}. Vous recevrez votre correction en français et 3 façons plus rapides de répondre.
              </p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

