import { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  XCircle,
  Sparkles,
  Loader2,
  Shuffle,
  RotateCcw,
  ArrowRight,
  Brain,
} from "lucide-react";
import {
  LEVELS,
  shuffleArray,
  type DecisionChallenge,
  type Level,
  type TargetLang,
} from "../data/curriculum";
import { getLanguagePack } from "../data/curriculumRegistry";
import { SpeakButton } from "./SpeakButton";

interface WordTile {
  id: string;
  word: string;
}

const FOCUS_FILTERS: ("Tous" | DecisionChallenge["focus"])[] = [
  "Tous",
  "Choix du temps",
  "Connecteurs",
  "Quantificateurs",
  "Négation & Questions",
  "Phrases complexes",
];

export function DecisionGame({ lang }: { lang: TargetLang }) {
  const pack = getLanguagePack(lang);

  const [levelFilter, setLevelFilter] = useState<Level | "ALL">("ALL");
  const [focusFilter, setFocusFilter] = useState<"Tous" | DecisionChallenge["focus"]>("Tous");

  const [aiDeck, setAiDeck] = useState<DecisionChallenge[] | null>(null);
  const [aiLevel, setAiLevel] = useState<Level>("B1");
  const [aiFocus, setAiFocus] = useState<string>(pack.decisionPresets[0].value);
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);

  const [index, setIndex] = useState(0);
  const [deckShuffleSeed, setDeckShuffleSeed] = useState(0);
  const [shuffleSeed, setShuffleSeed] = useState(0);

  // Step 1: Think about Tense & Grammar Tool
  const [pickedTense, setPickedTense] = useState<string | null>(null);
  const [pickedTool, setPickedTool] = useState<string | null>(null);

  // Step 2: Assemble sentence from disordered words
  const [placedTiles, setPlacedTiles] = useState<WordTile[]>([]);
  const [sentenceSubmitted, setSentenceSubmitted] = useState(false);
  const [sentenceCorrect, setSentenceCorrect] = useState(false);

  // Counters
  const [points, setPoints] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);

  useEffect(() => {
    setAiDeck(null);
    setLevelFilter("ALL");
    setFocusFilter("Tous");
    setAiFocus(pack.decisionPresets[0].value);
    setIndex(0);
    setDeckShuffleSeed(0);
    setPickedTense(null);
    setPickedTool(null);
    setPlacedTiles([]);
    setSentenceSubmitted(false);
    setSentenceCorrect(false);
    setShuffleSeed((s) => s + 1);
    setGenError(null);
  }, [lang, pack]);

  const deck = useMemo(() => {
    const source = aiDeck && aiDeck.length > 0 ? aiDeck : pack.decisionChallenges;
    const byLevel =
      levelFilter === "ALL" || aiDeck
        ? source
        : source.filter((d) => d.level === levelFilter);
    const byFocus =
      focusFilter === "Tous" || aiDeck
        ? byLevel
        : byLevel.filter((d) => d.focus === focusFilter);
    const base = byFocus.length > 0 ? byFocus : source;
    return deckShuffleSeed === 0 ? base : shuffleArray(base);
  }, [aiDeck, pack.decisionChallenges, levelFilter, focusFilter, deckShuffleSeed]);

  const current = deck[index % deck.length] ?? pack.decisionChallenges[0];

  const shuffledTenseOptions = useMemo(
    () => shuffleArray(current.tenseOptions),
    [current, shuffleSeed]
  );

  const shuffledToolOptions = useMemo(
    () => shuffleArray(current.toolOptions),
    [current, shuffleSeed]
  );

  const disorderedWordTiles: WordTile[] = useMemo(() => {
    const words = current.targetEn.split(/\s+/).filter(Boolean);
    const combined = [...words, ...(current.distractorWords || [])];
    let shuffled = shuffleArray(combined);
    if (shuffled.length > 1 && shuffled.join(" ") === words.join(" ")) {
      shuffled = [...shuffled.slice(1), shuffled[0]];
    }
    return shuffled.map((word, idx) => ({
      id: `${current.id}-${shuffleSeed}-${idx}-${word}`,
      word,
    }));
  }, [current, shuffleSeed]);

  const availableTiles = useMemo(() => {
    const used = new Set(placedTiles.map((t) => t.id));
    return disorderedWordTiles.filter((t) => !used.has(t.id));
  }, [disorderedWordTiles, placedTiles]);

  const step1Done = Boolean(pickedTense && pickedTool);
  const step1BothCorrect =
    pickedTense === current.correctTense && pickedTool === current.correctTool;

  const resetChallengeState = () => {
    setPickedTense(null);
    setPickedTool(null);
    setPlacedTiles([]);
    setSentenceSubmitted(false);
    setSentenceCorrect(false);
    setShuffleSeed((s) => s + 1);
    setGenError(null);
  };

  const normalize = (s: string) =>
    s
      .trim()
      .toLowerCase()
      .replace(/[’']/g, "'")
      .replace(/\s+([?.!,])/g, "$1")
      .replace(/\s+/g, " ");

  const handleCheckSentence = () => {
    if (sentenceSubmitted || placedTiles.length === 0) return;
    const built = placedTiles.map((t) => t.word).join(" ");
    const ok = normalize(built) === normalize(current.targetEn);
    setSentenceSubmitted(true);
    setSentenceCorrect(ok);

    if (ok && step1BothCorrect) {
      const nextStreak = streak + 1;
      setStreak(nextStreak);
      setBestStreak((b) => Math.max(b, nextStreak));
      setPoints((p) => p + 20 + Math.min(nextStreak * 2, 10));
    } else if (ok) {
      const nextStreak = streak + 1;
      setStreak(nextStreak);
      setBestStreak((b) => Math.max(b, nextStreak));
      setPoints((p) => p + 10);
    } else {
      setStreak(0);
    }
  };

  const handleNext = () => {
    setIndex((i) => (i + 1) % deck.length);
    resetChallengeState();
  };

  const handleGenerateAi = async () => {
    setGenerating(true);
    setGenError(null);
    try {
      const res = await fetch("/api/generate-decision-challenges", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          level: aiLevel,
          focus: aiFocus,
          count: 5,
          targetLang: lang,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Impossible de générer les défis.");
      const created: DecisionChallenge[] = (data.challenges || []).map(
        (c: Omit<DecisionChallenge, "id" | "level">, idx: number) => ({
          ...c,
          id: `dec-ai-${Date.now()}-${idx}`,
          level: aiLevel,
        })
      );
      if (created.length === 0) throw new Error("Aucun défi reçu.");
      setAiDeck(created);
      setIndex(0);
      resetChallengeState();
    } catch (err) {
      setGenError(err instanceof Error ? err.message : "Erreur de génération.");
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Counters & Filters */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {FOCUS_FILTERS.map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => {
                  setAiDeck(null);
                  setFocusFilter(f);
                  setIndex(0);
                  resetChallengeState();
                }}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  !aiDeck && focusFilter === f
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {f}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-5 text-xs font-mono tabular-nums">
            <div>
              <span className="text-slate-500 block">Points</span>
              <span className="font-bold text-slate-900 text-base">{points}</span>
            </div>
            <div>
              <span className="text-slate-500 block">Série</span>
              <span className="font-bold text-blue-600 text-base">{streak}</span>
            </div>
            <div>
              <span className="text-slate-500 block">Record</span>
              <span className="font-bold text-emerald-600 text-base">{bestStreak}</span>
            </div>
          </div>
        </div>

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
              <button
                type="button"
                onClick={() => {
                  setAiDeck(null);
                  setLevelFilter("ALL");
                  setIndex(0);
                  resetChallengeState();
                }}
                className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                  !aiDeck && levelFilter === "ALL"
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Tous ({pack.decisionChallenges.length})
              </button>
              {LEVELS.map((lvl) => (
                <button
                  key={lvl.id}
                  type="button"
                  onClick={() => {
                    setAiDeck(null);
                    setLevelFilter(lvl.id);
                    setAiLevel(lvl.id);
                    setIndex(0);
                    resetChallengeState();
                  }}
                  className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                    !aiDeck && levelFilter === lvl.id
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
                setIndex(0);
                resetChallengeState();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
            >
              <Shuffle className="w-3.5 h-3.5 text-blue-600" />
              <span>Mélanger la série</span>
            </button>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <select
              aria-label="Niveau des défis IA"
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
              aria-label="Thème des défis IA"
              value={aiFocus}
              onChange={(e) => setAiFocus(e.target.value)}
              className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-slate-50 text-slate-800 min-h-[38px] max-w-xs"
            >
              {pack.decisionPresets.map((preset) => (
                <option key={preset.value} value={preset.value}>
                  {preset.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleGenerateAi}
              disabled={generating}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 transition-colors disabled:opacity-60 whitespace-nowrap min-h-[38px]"
            >
              {generating ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>{generating ? "Création..." : "Nouvelle série (5)"}</span>
            </button>
          </div>
        </div>
      </div>

      {genError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {genError}
        </div>
      )}

      {/* Main 2-Step Thinking Card */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 max-w-3xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <Brain className="w-4 h-4 text-blue-600" />
            <span className="font-semibold text-slate-900">{current.focus}</span>
            <span aria-hidden="true">·</span>
            <span>Niveau {current.level}</span>
          </div>
          <span className="font-mono tabular-nums">
            Défi {(index % deck.length) + 1}/{deck.length}
          </span>
        </div>

        {/* Situation */}
        <div className="rounded-xl bg-slate-50 border border-slate-200 p-5">
          <p className="text-xs font-semibold text-slate-500 mb-1.5">
            Situation à exprimer en {pack.nameFr}
          </p>
          <h2 className="text-lg sm:text-xl font-bold text-slate-900 leading-snug">
            {current.situationFr}
          </h2>
        </div>

        {/* Step 1: Think Tense + Tool */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* 1A: Tense / Structure */}
          <div className="space-y-2.5">
            <p className="text-xs font-semibold text-slate-700">
              1. {current.tenseQuestionFr}
            </p>
            <div className="grid grid-cols-1 gap-2">
              {shuffledTenseOptions.map((opt, optIdx) => {
                const picked = pickedTense === opt;
                const isRight = opt === current.correctTense;
                let cls =
                  "border-slate-200 bg-white text-slate-800 hover:border-blue-400";
                if (pickedTense) {
                  if (isRight) cls = "border-emerald-500 bg-emerald-50 text-emerald-950 font-semibold";
                  else if (picked) cls = "border-rose-400 bg-rose-50 text-rose-950";
                  else cls = "border-slate-200 bg-slate-50 text-slate-400";
                }
                return (
                  <button
                    key={`${current.id}-tense-${optIdx}-${opt}`}
                    type="button"
                    disabled={Boolean(pickedTense)}
                    onClick={() => setPickedTense(opt)}
                    className={`px-3.5 py-2.5 rounded-xl border text-left text-xs sm:text-sm transition-all flex items-center justify-between gap-2 ${cls}`}
                  >
                    <span>{opt}</span>
                    {pickedTense && isRight && (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    )}
                    {pickedTense && picked && !isRight && (
                      <XCircle className="w-4 h-4 text-rose-600 shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 1B: Grammar Tool / Word */}
          <div className="space-y-2.5">
            <p className="text-xs font-semibold text-slate-700">
              2. {current.toolQuestionFr}
            </p>
            <div className="grid grid-cols-1 gap-2">
              {shuffledToolOptions.map((opt, optIdx) => {
                const picked = pickedTool === opt;
                const isRight = opt === current.correctTool;
                let cls =
                  "border-slate-200 bg-white text-slate-800 hover:border-blue-400";
                if (pickedTool) {
                  if (isRight) cls = "border-emerald-500 bg-emerald-50 text-emerald-950 font-semibold";
                  else if (picked) cls = "border-rose-400 bg-rose-50 text-rose-950";
                  else cls = "border-slate-200 bg-slate-50 text-slate-400";
                }
                return (
                  <button
                    key={`${current.id}-tool-${optIdx}-${opt}`}
                    type="button"
                    disabled={Boolean(pickedTool)}
                    onClick={() => setPickedTool(opt)}
                    className={`px-3.5 py-2.5 rounded-xl border text-left text-xs sm:text-sm transition-all flex items-center justify-between gap-2 ${cls}`}
                  >
                    <span>{opt}</span>
                    {pickedTool && isRight && (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    )}
                    {pickedTool && picked && !isRight && (
                      <XCircle className="w-4 h-4 text-rose-600 shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Step 1 Explanation + Step 2 Word Construction */}
        {step1Done && (
          <div className="space-y-5 pt-4 border-t border-slate-200">
            <div className="rounded-xl bg-blue-50/60 border border-blue-200 p-4 space-y-1">
              <p className="text-xs font-semibold text-blue-900">
                Pourquoi ce choix ? ({current.correctTense} · {current.correctTool})
              </p>
              <p className="text-sm text-slate-800 leading-relaxed">
                {current.whyFr}
              </p>
            </div>

            <div className="space-y-3">
              <p className="text-xs font-semibold text-slate-700">
                3. Maintenant, construis la phrase en {pack.nameFr} avec les mots en désordre (attention aux mots pièges !) :
              </p>

              <div className="min-h-[64px] rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 p-3 flex flex-wrap items-center gap-2">
                {placedTiles.length === 0 ? (
                  <span className="text-xs text-slate-400 px-1">
                    Cliquez sur les mots ci-dessous dans l'ordre...
                  </span>
                ) : (
                  placedTiles.map((tile) => (
                    <button
                      key={tile.id}
                      type="button"
                      disabled={sentenceSubmitted}
                      onClick={() =>
                        setPlacedTiles((prev) =>
                          prev.filter((t) => t.id !== tile.id)
                        )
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
                    disabled={sentenceSubmitted}
                    onClick={() => setPlacedTiles((prev) => [...prev, tile])}
                    className="px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-sm font-medium text-slate-800 hover:border-blue-400 hover:bg-blue-50/40 active:scale-[0.98] transition-all disabled:opacity-50"
                  >
                    {tile.word}
                  </button>
                ))}
              </div>

              {!sentenceSubmitted ? (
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

                  <button
                    type="button"
                    disabled={placedTiles.length === 0}
                    onClick={handleCheckSentence}
                    className="px-5 py-2.5 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-50 min-h-[40px]"
                  >
                    Vérifier la phrase
                  </button>
                </div>
              ) : (
                <div
                  className={`rounded-xl border p-4 space-y-3 ${
                    sentenceCorrect
                      ? "border-emerald-200 bg-emerald-50/70"
                      : "border-rose-200 bg-rose-50/70"
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2 text-sm font-semibold">
                      {sentenceCorrect ? (
                        <>
                          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                          <span className="text-emerald-900">
                            {step1BothCorrect
                              ? "Sans faute complet ! +20 pts"
                              : "Phrase juste ! +10 pts"}
                          </span>
                        </>
                      ) : (
                        <>
                          <XCircle className="w-4 h-4 text-rose-600" />
                          <span className="text-rose-900">
                            Phrase attendue :{" "}
                            <span className="font-mono">{current.targetEn}</span>
                          </span>
                        </>
                      )}
                    </div>
                    <SpeakButton text={current.targetEn} lang={lang} label="Écouter" compact />
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={handleNext}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 min-h-[40px]"
                    >
                      <span>Défi suivant</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

