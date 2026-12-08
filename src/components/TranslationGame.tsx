import { useEffect, useMemo, useRef, useState } from "react";
import {
  Sparkles,
  Loader2,
  CheckCircle2,
  XCircle,
  Shuffle,
  Mic,
  Square,
  Send,
  ArrowRight,
  RotateCcw,
  Eye,
} from "lucide-react";
import {
  LEVELS,
  shuffleArray,
  type Level,
  type TargetLang,
  type TranslationChallenge,
} from "../data/curriculum";
import { getLanguagePack } from "../data/curriculumRegistry";
import { blobToBase64 } from "../utils/audio";
import { DecisionGame } from "./DecisionGame";
import { SpeakButton } from "./SpeakButton";

interface TranslationEval {
  isCorrect: boolean;
  score: number;
  bestTranslation: string;
  alternativeTranslations: string[];
  feedbackFr: string;
}

interface WordTile {
  id: string;
  word: string;
}

const isToTargetDirection = (dir: TranslationChallenge["direction"]) =>
  dir === "fr-to-en" || dir === "fr-to-it";

export function TranslationGame({ lang }: { lang: TargetLang }) {
  const pack = getLanguagePack(lang);

  const [gameTab, setGameTab] = useState<"translate" | "decision">("translate");
  const [levelFilter, setLevelFilter] = useState<Level | "ALL">("ALL");
  const [directionFilter, setDirectionFilter] = useState<"ALL" | "to-target" | "to-fr">("ALL");
  const [playMode, setPlayMode] = useState<"tiles" | "free">("tiles");

  const [aiChallenges, setAiChallenges] = useState<TranslationChallenge[] | null>(null);
  const [aiLevel, setAiLevel] = useState<Level>("B1");
  const [aiTopic, setAiTopic] = useState(pack.translationPresets[0]);
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);

  const [roundIndex, setRoundIndex] = useState(0);
  const [deckShuffleSeed, setDeckShuffleSeed] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [points, setPoints] = useState(0);
  const [showHint, setShowHint] = useState(false);

  // Tile scramble state
  const [placedTiles, setPlacedTiles] = useState<WordTile[]>([]);
  const [shuffleSeed, setShuffleSeed] = useState(0);
  const [tileSubmitted, setTileSubmitted] = useState(false);
  const [tileCorrect, setTileCorrect] = useState(false);

  // Free translation (type or speak) state
  const [freeInput, setFreeInput] = useState("");
  const [evaluating, setEvaluating] = useState(false);
  const [freeEval, setFreeEval] = useState<TranslationEval | null>(null);
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  useEffect(() => {
    setAiChallenges(null);
    setLevelFilter("ALL");
    setDirectionFilter("ALL");
    setAiTopic(pack.translationPresets[0]);
    setRoundIndex(0);
    setDeckShuffleSeed(0);
    setPlacedTiles([]);
    setShuffleSeed((s) => s + 1);
    setTileSubmitted(false);
    setTileCorrect(false);
    setFreeInput("");
    setFreeEval(null);
    setShowHint(false);
    setGenError(null);
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // Ignore
      }
    }
    micStreamRef.current?.getTracks().forEach((t) => t.stop());
    setRecording(false);
  }, [lang, pack]);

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

  const deck = useMemo(() => {
    const source =
      aiChallenges && aiChallenges.length > 0 ? aiChallenges : pack.translationChallenges;
    const byLevel =
      levelFilter === "ALL" || aiChallenges
        ? source
        : source.filter((c) => c.level === levelFilter);
    const byDir =
      directionFilter === "ALL"
        ? byLevel
        : directionFilter === "to-target"
        ? byLevel.filter((c) => isToTargetDirection(c.direction))
        : byLevel.filter((c) => !isToTargetDirection(c.direction));
    const base = byDir.length > 0 ? byDir : source;
    return deckShuffleSeed === 0 ? base : shuffleArray(base);
  }, [aiChallenges, pack.translationChallenges, levelFilter, directionFilter, deckShuffleSeed]);

  const currentRound = deck[roundIndex % deck.length] ?? pack.translationChallenges[0];
  const isToTarget = isToTargetDirection(currentRound.direction);

  const sourceSentence = isToTarget ? currentRound.sourceFr : currentRound.sourceEn;
  const targetSentence = isToTarget ? currentRound.sourceEn : currentRound.sourceFr;

  // Disordered word buttons (target words + distractors)
  const disorderedTiles: WordTile[] = useMemo(() => {
    const targetWords = targetSentence.split(/\s+/).filter(Boolean);
    const combined = [...targetWords, ...(currentRound.distractorWords || [])];
    let shuffled = shuffleArray(combined);
    if (shuffled.length > 1 && shuffled.join(" ") === targetWords.join(" ")) {
      shuffled = [...shuffled.slice(1), shuffled[0]];
    }
    return shuffled.map((word, idx) => ({
      id: `${currentRound.id}-${shuffleSeed}-${idx}-${word}`,
      word,
    }));
  }, [currentRound, targetSentence, shuffleSeed]);

  const availableTiles = useMemo(() => {
    const used = new Set(placedTiles.map((t) => t.id));
    return disorderedTiles.filter((t) => !used.has(t.id));
  }, [disorderedTiles, placedTiles]);

  const resetRoundInputs = () => {
    setPlacedTiles([]);
    setShuffleSeed((s) => s + 1);
    setTileSubmitted(false);
    setTileCorrect(false);
    setFreeInput("");
    setFreeEval(null);
    setShowHint(false);
    setGenError(null);
  };

  const normalize = (s: string) =>
    s
      .trim()
      .toLowerCase()
      .replace(/[’']/g, "'")
      .replace(/\s+([?.!,])/g, "$1")
      .replace(/\s+/g, " ");

  const checkTiles = () => {
    if (tileSubmitted || placedTiles.length === 0) return;
    const built = placedTiles.map((t) => t.word).join(" ");
    const ok = normalize(built) === normalize(targetSentence);
    setTileSubmitted(true);
    setTileCorrect(ok);
    if (ok) {
      const nextStreak = streak + 1;
      setStreak(nextStreak);
      setBestStreak((b) => Math.max(b, nextStreak));
      setPoints((p) => p + 10 + Math.min(nextStreak * 2, 10));
    } else {
      setStreak(0);
    }
  };

  const handleEvaluateFree = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!freeInput.trim() || evaluating) return;
    setEvaluating(true);
    setGenError(null);
    try {
      const res = await fetch("/api/evaluate-translation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceText: sourceSentence,
          referenceTranslation: targetSentence,
          userTranslation: freeInput.trim(),
          direction: currentRound.direction,
          level: currentRound.level,
          targetLang: lang,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Erreur d'évaluation.");
      const parsed = data as TranslationEval;
      setFreeEval(parsed);
      if (parsed.isCorrect) {
        const nextStreak = streak + 1;
        setStreak(nextStreak);
        setBestStreak((b) => Math.max(b, nextStreak));
        setPoints((p) => p + 15);
      } else {
        setStreak(0);
      }
    } catch (err) {
      setGenError(err instanceof Error ? err.message : "Erreur de correction.");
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
    setGenError(null);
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
          setGenError("Enregistrement trop court. Maintenez le micro actif 1 à 2 secondes.");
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
              langHint: isToTarget ? lang : "fr",
            }),
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || "Erreur de transcription.");
          if (data.transcript) {
            setFreeInput(data.transcript);
          } else {
            setGenError("Aucune parole détectée. Réessayez près du micro.");
          }
        } catch (err) {
          setGenError(err instanceof Error ? err.message : "Erreur micro.");
        } finally {
          setTranscribing(false);
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch {
      setGenError("Accès au microphone refusé.");
    }
  };

  const handleGenerateGame = async () => {
    setGenerating(true);
    setGenError(null);
    try {
      const res = await fetch("/api/generate-translations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          level: aiLevel,
          topic: aiTopic,
          count: 6,
          targetLang: lang,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Impossible de créer la partie.");
      const created: TranslationChallenge[] = (data.challenges || []).map(
        (c: Omit<TranslationChallenge, "id" | "level">, idx: number) => {
          const dir: TranslationChallenge["direction"] =
            c.direction === "en-to-fr" || c.direction === "it-to-fr"
              ? c.direction
              : lang === "it"
              ? "fr-to-it"
              : "fr-to-en";
          return {
            ...c,
            id: `tr-ai-${Date.now()}-${idx}`,
            level: aiLevel,
            direction: dir,
          };
        }
      );
      if (created.length === 0) throw new Error("Aucune phrase reçue.");
      setAiChallenges(created);
      setRoundIndex(0);
      resetRoundInputs();
    } catch (err) {
      setGenError(err instanceof Error ? err.message : "Erreur de génération.");
    } finally {
      setGenerating(false);
    }
  };

  const nextRound = () => {
    setRoundIndex((i) => (i + 1) % deck.length);
    resetRoundInputs();
  };

  return (
    <section className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            {gameTab === "translate"
              ? `Jeu de traduction (FR ↔ ${pack.shortCode})`
              : `Défi Réflexe : Temps & Outils (${pack.flagLabel})`}
          </h1>
          <p className="mt-1.5 text-sm sm:text-base text-slate-600 max-w-2xl">
            {gameTab === "translate"
              ? `Traduisez ${pack.translationChallenges.length}+ phrases en ${pack.nameFr} avec des blocs de mots en désordre ou en écrivant / parlant librement.`
              : `Choisissez d'abord le bon temps verbal et le bon outil grammatical en ${pack.nameFr}, puis construisez la phrase.`}
          </p>
        </div>

        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
          <button
            type="button"
            onClick={() => setGameTab("translate")}
            className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              gameTab === "translate"
                ? "bg-white text-slate-900 shadow-sm"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Jeu de traduction ({pack.translationChallenges.length})
          </button>
          <button
            type="button"
            onClick={() => setGameTab("decision")}
            className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              gameTab === "decision"
                ? "bg-white text-slate-900 shadow-sm"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Défi Temps &amp; Outils ({pack.decisionChallenges.length})
          </button>
        </div>
      </div>

      {gameTab === "decision" ? (
        <DecisionGame lang={lang} />
      ) : (
        <>
          <div className="flex items-center justify-end gap-6 text-sm font-mono tabular-nums">
            <div>
              <span className="text-slate-500 text-xs block">Points</span>
              <span className="font-bold text-slate-900 text-lg">{points}</span>
            </div>
            <div>
              <span className="text-slate-500 text-xs block">Série actuelle</span>
              <span className="font-bold text-blue-600 text-lg">{streak}</span>
            </div>
            <div>
              <span className="text-slate-500 text-xs block">Record</span>
              <span className="font-bold text-emerald-600 text-lg">{bestStreak}</span>
            </div>
          </div>

          {/* Controls & AI Round Generator */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
              <div className="flex flex-wrap items-center gap-2">
                {/* Play Mode */}
                <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => {
                      setPlayMode("tiles");
                      resetRoundInputs();
                    }}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                      playMode === "tiles"
                        ? "bg-white text-slate-900 shadow-sm"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    Blocs en désordre
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPlayMode("free");
                      resetRoundInputs();
                    }}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                      playMode === "free"
                        ? "bg-white text-slate-900 shadow-sm"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    Écrire / Parler libre
                  </button>
                </div>

                {/* Direction */}
                <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  {[
                    { id: "ALL" as const, label: `FR ↔ ${pack.shortCode}` },
                    { id: "to-target" as const, label: `FR → ${pack.shortCode}` },
                    { id: "to-fr" as const, label: `${pack.shortCode} → FR` },
                  ].map((dir) => (
                    <button
                      key={dir.id}
                      type="button"
                      onClick={() => {
                        setDirectionFilter(dir.id);
                        setRoundIndex(0);
                        resetRoundInputs();
                      }}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                        directionFilter === dir.id
                          ? "bg-white text-slate-900 shadow-sm"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      {dir.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Level Filter & Deck Shuffle */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => {
                      setAiChallenges(null);
                      setLevelFilter("ALL");
                      setRoundIndex(0);
                      resetRoundInputs();
                    }}
                    className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                      !aiChallenges && levelFilter === "ALL"
                        ? "bg-white text-slate-900 shadow-sm"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    Tous
                  </button>
                  {LEVELS.map((lvl) => (
                    <button
                      key={lvl.id}
                      type="button"
                      onClick={() => {
                        setAiChallenges(null);
                        setLevelFilter(lvl.id);
                        setAiLevel(lvl.id);
                        setRoundIndex(0);
                        resetRoundInputs();
                      }}
                      className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                        !aiChallenges && levelFilter === lvl.id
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
                    setDeckShuffleSeed((s) => s + 1);
                    setRoundIndex(0);
                    resetRoundInputs();
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
                >
                  <Shuffle className="w-3.5 h-3.5 text-blue-600" />
                  <span>Mélanger la série</span>
                </button>
              </div>
            </div>

            {/* AI generator */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <p className="text-xs text-slate-500">
                Envie de nouvelles phrases ciblées ? Générez une partie de 6 défis en {pack.nameFr} :
              </p>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <select
                  aria-label="Niveau de la partie"
                  value={aiLevel}
                  onChange={(e) => setAiLevel(e.target.value as Level)}
                  className="px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 bg-slate-50 text-slate-800 min-h-[38px]"
                >
                  {LEVELS.map((lvl) => (
                    <option key={lvl.id} value={lvl.id}>
                      Niveau {lvl.label}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Thème de traduction"
                  value={aiTopic}
                  onChange={(e) => setAiTopic(e.target.value)}
                  className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-slate-50 text-slate-800 min-h-[38px] max-w-xs"
                >
                  {pack.translationPresets.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleGenerateGame}
                  disabled={generating}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 transition-colors disabled:opacity-60 whitespace-nowrap min-h-[38px]"
                >
                  {generating ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  <span>{generating ? "Création..." : "Nouvelle partie (6)"}</span>
                </button>
              </div>
            </div>
          </div>

          {genError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
              {genError}
            </div>
          )}

          {/* Main Game Card */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 max-w-3xl mx-auto space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-slate-900">
                  {isToTarget ? `Traduisez en ${pack.nameFr}` : "Traduisez en français"}
                </span>
                <span aria-hidden="true">·</span>
                <span>Niveau {currentRound.level}</span>
                <span aria-hidden="true">·</span>
                <span className="text-blue-700 font-medium">
                  {currentRound.grammarFocus}
                </span>
              </div>
              <span className="font-mono tabular-nums">
                Phrase {(roundIndex % deck.length) + 1}/{deck.length}
              </span>
            </div>

            {/* Source Phrase */}
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-5 space-y-3">
              <h2 className="text-xl sm:text-2xl font-bold text-slate-900 leading-snug">
                {sourceSentence}
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                {!isToTarget && (
                  <SpeakButton
                    text={currentRound.sourceEn}
                    lang={lang}
                    label="Écouter la phrase"
                    compact
                  />
                )}
                <button
                  type="button"
                  onClick={() => setShowHint((h) => !h)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-600 hover:text-slate-900 min-h-[36px]"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>{showHint ? "Masquer l'indice" : "Voir un indice"}</span>
                </button>
              </div>
              {showHint && (
                <p className="text-xs text-blue-800 pt-1">
                  Indice : {currentRound.hintFr}
                </p>
              )}
            </div>

            {/* Mode 1: Disordered Word Tiles */}
            {playMode === "tiles" ? (
              <div className="space-y-4">
                <div className="min-h-[68px] rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 p-3 flex flex-wrap items-center gap-2">
                  {placedTiles.length === 0 ? (
                    <span className="text-xs text-slate-400 px-1">
                      Cliquez sur les boutons de mots ci-dessous dans le bon ordre (attention aux mots pièges !)...
                    </span>
                  ) : (
                    placedTiles.map((tile) => (
                      <button
                        key={tile.id}
                        type="button"
                        disabled={tileSubmitted}
                        onClick={() =>
                          setPlacedTiles((prev) => prev.filter((t) => t.id !== tile.id))
                        }
                        className="px-3.5 py-2 rounded-lg border border-blue-300 bg-white text-sm font-medium text-slate-900 shadow-xs hover:border-rose-300 hover:text-rose-700 transition-colors"
                      >
                        {tile.word}
                      </button>
                    ))
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  {availableTiles.map((tile) => (
                    <button
                      key={tile.id}
                      type="button"
                      disabled={tileSubmitted}
                      onClick={() => setPlacedTiles((prev) => [...prev, tile])}
                      className="px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-sm font-medium text-slate-800 hover:border-blue-400 hover:bg-blue-50/40 active:scale-[0.98] transition-all disabled:opacity-50"
                    >
                      {tile.word}
                    </button>
                  ))}
                </div>

                {!tileSubmitted ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setPlacedTiles([]);
                          setShuffleSeed((s) => s + 1);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50"
                      >
                        <Shuffle className="w-3.5 h-3.5" />
                        <span>Mélanger</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPlacedTiles([])}
                        disabled={placedTiles.length === 0}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Effacer</span>
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={nextRound}
                        className="px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50"
                      >
                        Passer
                      </button>
                      <button
                        type="button"
                        disabled={placedTiles.length === 0}
                        onClick={checkTiles}
                        className="px-5 py-2.5 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-50 min-h-[40px]"
                      >
                        Vérifier
                      </button>
                    </div>
                  </div>
                ) : (
                  <div
                    className={`rounded-xl border p-4 space-y-3 ${
                      tileCorrect
                        ? "border-emerald-200 bg-emerald-50/70"
                        : "border-rose-200 bg-rose-50/70"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2 text-sm font-semibold">
                        {tileCorrect ? (
                          <>
                            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                            <span className="text-emerald-900">
                              Parfait ! +10 pts · Série {streak}
                            </span>
                          </>
                        ) : (
                          <>
                            <XCircle className="w-4 h-4 text-rose-600" />
                            <span className="text-rose-900">
                              Traduction attendue :{" "}
                              <span className="font-mono">{targetSentence}</span>
                            </span>
                          </>
                        )}
                      </div>
                      <SpeakButton
                        text={currentRound.sourceEn}
                        lang={lang}
                        label={`Écouter en ${pack.nameFr}`}
                        compact
                      />
                    </div>
                    <p className="text-xs text-slate-700">{currentRound.hintFr}</p>
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={nextRound}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 min-h-[40px]"
                      >
                        <span>Phrase suivante</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              /* Mode 2: Free Translation (Type or Speak) */
              <div className="space-y-4">
                <form onSubmit={handleEvaluateFree} className="space-y-3">
                  <textarea
                    rows={3}
                    value={freeInput}
                    onChange={(e) => setFreeInput(e.target.value)}
                    disabled={Boolean(freeEval)}
                    placeholder={
                      isToTarget
                        ? `Écrivez ou dictez votre traduction en ${pack.nameFr}...`
                        : "Écrivez ou dictez votre traduction en français..."
                    }
                    className="w-full px-4 py-3 text-sm sm:text-base rounded-xl border border-slate-300 focus:outline-none focus:border-blue-600 resize-none disabled:bg-slate-50"
                  />

                  {!freeEval && (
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
                              ? "Stopper micro"
                              : "Traduire à l'oral"}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={nextRound}
                          className="px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50"
                        >
                          Passer
                        </button>
                      </div>

                      <button
                        type="submit"
                        disabled={evaluating || !freeInput.trim()}
                        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-50 min-h-[40px]"
                      >
                        {evaluating ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Send className="w-3.5 h-3.5" />
                        )}
                        <span>{evaluating ? "Vérification..." : "Vérifier ma traduction"}</span>
                      </button>
                    </div>
                  )}
                </form>

                {freeEval && (
                  <div
                    className={`rounded-xl border p-4 space-y-3 ${
                      freeEval.isCorrect
                        ? "border-emerald-200 bg-emerald-50/70"
                        : "border-amber-200 bg-amber-50/70"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2 text-sm font-semibold">
                        {freeEval.isCorrect ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                        ) : (
                          <XCircle className="w-4 h-4 text-amber-600" />
                        )}
                        <span className="text-slate-900">
                          {freeEval.isCorrect ? "Bonne traduction !" : "À ajuster"} ·{" "}
                          <span className="font-mono">{freeEval.score}/100</span>
                        </span>
                      </div>
                      <SpeakButton
                        text={currentRound.sourceEn}
                        lang={lang}
                        label={`Écouter en ${pack.nameFr}`}
                        compact
                      />
                    </div>

                    <p className="text-sm text-slate-800">{freeEval.feedbackFr}</p>

                    <div className="rounded-lg bg-white border border-slate-200 p-3 space-y-1">
                      <span className="text-xs font-semibold text-slate-500 block">
                        Traduction recommandée
                      </span>
                      <p className="text-sm font-semibold text-slate-900">
                        {freeEval.bestTranslation}
                      </p>
                      {freeEval.alternativeTranslations?.length > 0 && (
                        <p className="text-xs text-slate-500 pt-1">
                          Autres formulations : {freeEval.alternativeTranslations.join(" · ")}
                        </p>
                      )}
                    </div>

                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={nextRound}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 min-h-[40px]"
                      >
                        <span>Phrase suivante</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}

