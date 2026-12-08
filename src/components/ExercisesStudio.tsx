import { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  XCircle,
  RotateCcw,
  Sparkles,
  Loader2,
  ArrowRight,
  Headphones,
  Shuffle,
} from "lucide-react";
import {
  LEVELS,
  shuffleArray,
  type ExerciseItem,
  type Level,
  type TargetLang,
} from "../data/curriculum";
import { getLanguagePack } from "../data/curriculumRegistry";
import { SpeakButton } from "./SpeakButton";

interface ExercisesStudioProps {
  lang: TargetLang;
  initialTopic?: string;
  initialLevel?: Level | "ALL";
}

type FormatFilter = "ALL" | "qcm" | "scramble" | "fill" | "audio";

interface WordTile {
  id: string;
  word: string;
}

export function ExercisesStudio({
  lang,
  initialTopic,
  initialLevel = "ALL",
}: ExercisesStudioProps) {
  const pack = getLanguagePack(lang);
  const [selectedLevel, setSelectedLevel] = useState<Level | "ALL">(initialLevel);
  const [formatFilter, setFormatFilter] = useState<FormatFilter>("ALL");
  const [deckShuffleSeed, setDeckShuffleSeed] = useState(0);
  const [customExercises, setCustomExercises] = useState<ExerciseItem[] | null>(null);
  const [customTopic, setCustomTopic] = useState(
    initialTopic || pack.exercisePresets[0]
  );
  const [aiLevel, setAiLevel] = useState<Level>(
    initialLevel === "ALL" ? "A2" : initialLevel
  );
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);

  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [typedAnswer, setTypedAnswer] = useState("");
  const [placedTiles, setPlacedTiles] = useState<WordTile[]>([]);
  const [scrambleNonce, setScrambleNonce] = useState(0);

  const [submitted, setSubmitted] = useState(false);
  const [isCorrect, setIsCorrect] = useState(false);
  const [score, setScore] = useState(0);
  const [answeredCount, setAnsweredCount] = useState(0);
  const [completed, setCompleted] = useState(false);

  useEffect(() => {
    const nextPack = getLanguagePack(lang);
    setCustomExercises(null);
    setFormatFilter("ALL");
    setSelectedLevel("ALL");
    setCustomTopic(nextPack.exercisePresets[0]);
    setGenError(null);
    setDeckShuffleSeed(0);
    resetProgress();
  }, [lang]);

  useEffect(() => {
    if (initialTopic) {
      setCustomTopic(initialTopic);
      setCustomExercises(null);
      setFormatFilter("ALL");
      resetProgress();
    }
    if (initialLevel && initialLevel !== "ALL") {
      setSelectedLevel(initialLevel);
      setAiLevel(initialLevel);
      setCustomExercises(null);
      setFormatFilter("ALL");
      resetProgress();
    }
  }, [initialTopic, initialLevel]);

  const activeDeck = useMemo(() => {
    const base =
      customExercises && customExercises.length > 0
        ? customExercises
        : selectedLevel === "ALL"
        ? pack.exercises
        : pack.exercises.filter((ex) => ex.level === selectedLevel);

    const filtered =
      formatFilter === "ALL"
        ? base
        : base.filter((ex) => ex.mode === formatFilter);

    const chosen = filtered.length > 0 ? filtered : base;
    return deckShuffleSeed === 0 ? chosen : shuffleArray(chosen);
  }, [customExercises, pack.exercises, selectedLevel, formatFilter, deckShuffleSeed]);

  const currentItem = activeDeck[currentIndex] ?? activeDeck[0];

  // Always shuffle QCM / Audio options AND Scramble word buttons in disorder!
  const shuffledOptions = useMemo(() => {
    if (!currentItem || !currentItem.options.length) return [];
    return shuffleArray(currentItem.options);
  }, [currentItem, scrambleNonce]);

  const scrambleTiles: WordTile[] = useMemo(() => {
    if (!currentItem || currentItem.mode !== "scramble") return [];
    const words =
      currentItem.options.length > 1
        ? currentItem.options
        : currentItem.answer.split(/\s+/);
    let shuffled = shuffleArray(words);
    // Guarantee the buttons are genuinely disordered if length > 1
    if (shuffled.length > 1 && shuffled.join(" ") === words.join(" ")) {
      shuffled = [...shuffled.slice(1), shuffled[0]];
    }
    return shuffled.map((word, idx) => ({
      id: `${currentItem.id}-${scrambleNonce}-${idx}-${word}`,
      word,
    }));
  }, [currentItem, scrambleNonce]);

  const availableScrambleTiles = useMemo(() => {
    const usedIds = new Set(placedTiles.map((t) => t.id));
    return scrambleTiles.filter((t) => !usedIds.has(t.id));
  }, [scrambleTiles, placedTiles]);

  function resetProgress() {
    setCurrentIndex(0);
    setSelectedOption(null);
    setTypedAnswer("");
    setPlacedTiles([]);
    setScrambleNonce((n) => n + 1);
    setSubmitted(false);
    setIsCorrect(false);
    setScore(0);
    setAnsweredCount(0);
    setCompleted(false);
  }

  const handleSelectLevel = (lvl: Level | "ALL") => {
    setCustomExercises(null);
    setSelectedLevel(lvl);
    if (lvl !== "ALL") setAiLevel(lvl);
    resetProgress();
  };

  const handleGenerateAiDeck = async () => {
    setGenerating(true);
    setGenError(null);
    try {
      const res = await fetch("/api/generate-exercises", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetLang: lang,
          level: aiLevel,
          topic: customTopic,
          count: 6,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Impossible de générer de nouveaux exercices.");
      }
      const mapped: ExerciseItem[] = (data.exercises || []).map(
        (item: Omit<ExerciseItem, "id" | "level">, idx: number) => ({
          ...item,
          id: `ai-${Date.now()}-${idx}`,
          level: aiLevel,
          mode:
            item.mode === "fill"
              ? "fill"
              : item.mode === "scramble"
              ? "scramble"
              : "qcm",
        })
      );
      if (mapped.length === 0) {
        throw new Error("Aucun exercice reçu. Réessayez.");
      }
      setFormatFilter("ALL");
      setCustomExercises(mapped);
      resetProgress();
    } catch (err) {
      setGenError(err instanceof Error ? err.message : "Erreur de génération.");
    } finally {
      setGenerating(false);
    }
  };

  const normalize = (s: string) =>
    s
      .trim()
      .toLowerCase()
      .replace(/[’']/g, "'")
      .replace(/\s+([?.!,])/g, "$1")
      .replace(/\s+/g, " ");

  const checkAnswer = (chosen?: string) => {
    if (!currentItem || submitted) return;

    let ok = false;
    if (currentItem.mode === "fill") {
      const userNorm = normalize(typedAnswer);
      if (!userNorm) return;
      const validSet = new Set([
        normalize(currentItem.answer),
        ...(currentItem.acceptedVariants || []).map(normalize),
      ]);
      ok = validSet.has(userNorm);
    } else if (currentItem.mode === "scramble") {
      if (placedTiles.length === 0) return;
      const built = placedTiles.map((t) => t.word).join(" ");
      ok = normalize(built) === normalize(currentItem.answer);
    } else {
      const pick = chosen ?? selectedOption;
      if (!pick) return;
      setSelectedOption(pick);
      ok = normalize(pick) === normalize(currentItem.answer);
    }

    setSubmitted(true);
    setIsCorrect(ok);
    setAnsweredCount((c) => c + 1);
    if (ok) setScore((s) => s + 1);
  };

  const handleNext = () => {
    if (currentIndex + 1 >= activeDeck.length) {
      setCompleted(true);
    } else {
      setCurrentIndex((i) => i + 1);
      setSelectedOption(null);
      setTypedAnswer("");
      setPlacedTiles([]);
      setScrambleNonce((n) => n + 1);
      setSubmitted(false);
      setIsCorrect(false);
    }
  };

  const modeLabel = (mode: ExerciseItem["mode"]) => {
    switch (mode) {
      case "qcm":
        return "Choix multiple (mélangé)";
      case "scramble":
        return "Mots en désordre";
      case "fill":
        return "Texte à trous";
      case "audio":
        return "Écoute & Choix multiple";
    }
  };

  return (
    <section className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Exercices progressifs multi-niveaux ({pack.flagLabel})
          </h1>
          <p className="mt-1.5 text-sm sm:text-base text-slate-600 max-w-2xl">
            QCM à choix mélangés, phrases à reconstruire, textes à trous et écoute en {pack.nameFr} sur les temps, connecteurs, quantificateurs et phrases complexes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => handleSelectLevel("ALL")}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                !customExercises && selectedLevel === "ALL"
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Tous ({pack.exercises.length})
            </button>
            {LEVELS.map((lvl) => (
              <button
                key={lvl.id}
                type="button"
                onClick={() => handleSelectLevel(lvl.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  !customExercises && selectedLevel === lvl.id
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
              resetProgress();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
          >
            <Shuffle className="w-3.5 h-3.5 text-blue-600" />
            <span>Mélanger</span>
          </button>
        </div>
      </div>

      {/* Format Filter + AI Generator Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
          <span className="text-xs font-semibold text-slate-600">
            Format d'exercice :
          </span>
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {[
              { id: "ALL" as const, label: "Tous les formats" },
              { id: "qcm" as const, label: "Choix multiple (QCM)" },
              { id: "scramble" as const, label: "Mots en désordre" },
              { id: "fill" as const, label: "Texte à trous" },
              { id: "audio" as const, label: "Écoute audio" },
            ].map((fmt) => (
              <button
                key={fmt.id}
                type="button"
                onClick={() => {
                  setFormatFilter(fmt.id);
                  resetProgress();
                }}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  formatFilter === fmt.id
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {fmt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col lg:flex-row lg:items-center gap-4 justify-between">
          <div className="space-y-0.5">
            <h2 className="text-sm font-semibold text-slate-900">
              Série illimitée sur mesure ({pack.nameFr})
            </h2>
            <p className="text-xs text-slate-500">
              Générez 6 nouveaux exercices (QCM mélangés + mots en désordre + trous) sur le thème de votre choix.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <select
              aria-label="Niveau des exercices générés"
              value={aiLevel}
              onChange={(e) => setAiLevel(e.target.value as Level)}
              className="px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 bg-slate-50 text-slate-800 focus:outline-none focus:border-blue-500 min-h-[40px]"
            >
              {LEVELS.map((lvl) => (
                <option key={lvl.id} value={lvl.id}>
                  {lvl.label} — {lvl.subtitle}
                </option>
              ))}
            </select>

            <select
              aria-label="Thème des exercices"
              value={pack.exercisePresets.includes(customTopic) ? customTopic : "custom"}
              onChange={(e) => {
                if (e.target.value !== "custom") setCustomTopic(e.target.value);
              }}
              className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-slate-50 text-slate-800 focus:outline-none focus:border-blue-500 min-h-[40px] max-w-xs"
            >
              {pack.exercisePresets.map((topic) => (
                <option key={topic} value={topic}>
                  {topic}
                </option>
              ))}
              {!pack.exercisePresets.includes(customTopic) && (
                <option value="custom">{customTopic}</option>
              )}
            </select>

            <button
              type="button"
              onClick={handleGenerateAiDeck}
              disabled={generating}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 min-h-[40px] disabled:opacity-60"
            >
              {generating ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>{generating ? "Création..." : "Nouvelle série (6)"}</span>
            </button>
          </div>
        </div>
      </div>

      {genError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {genError}
        </div>
      )}

      {/* Exercise Runner */}
      {completed ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center max-w-2xl mx-auto space-y-5">
          <div className="text-xs text-slate-500 font-medium">
            Série terminée · {customExercises ? `Série personnalisée ${aiLevel}` : `Niveau ${selectedLevel === "ALL" ? "Mixte" : selectedLevel}`}
          </div>
          <h2 className="text-3xl font-bold text-slate-900 tabular-nums">
            {score} / {activeDeck.length} bonnes réponses
          </h2>
          <p className="text-sm text-slate-600">
            {score === activeDeck.length
              ? "Excellent ! Tous les boutons mélangés et structures ont été maîtrisés."
              : score >= Math.ceil(activeDeck.length * 0.7)
              ? "Très bien ! Continuez avec une nouvelle série ou le Jeu de Traduction."
              : "Bon entraînement ! Revoyez les fiches dans Grammaire & Temps puis recommencez."}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={resetProgress}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 min-h-[40px]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Recommencer (réponses remélangées)</span>
            </button>
            <button
              type="button"
              onClick={handleGenerateAiDeck}
              disabled={generating}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 min-h-[40px]"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Générer 6 nouveaux exercices</span>
            </button>
          </div>
        </div>
      ) : currentItem ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 max-w-3xl mx-auto space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-slate-900">
                Niveau {currentItem.level}
              </span>
              <span aria-hidden="true">·</span>
              <span>{currentItem.category}</span>
              <span aria-hidden="true">·</span>
              <span className="text-blue-700 font-medium">
                {modeLabel(currentItem.mode)}
              </span>
            </div>
            <div className="font-mono tabular-nums">
              Question {currentIndex + 1}/{activeDeck.length} · Score {score}/{answeredCount}
            </div>
          </div>

          <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-blue-600 transition-all duration-300"
              style={{
                width: `${((currentIndex + (submitted ? 1 : 0)) / activeDeck.length) * 100}%`,
              }}
            />
          </div>

          <div className="space-y-3">
            <p className="text-xs font-medium text-slate-500">
              {currentItem.contextFr}
            </p>

            {currentItem.mode === "audio" && (
              <div className="flex items-center gap-3 p-4 rounded-xl bg-blue-50/70 border border-blue-200">
                <Headphones className="w-5 h-5 text-blue-600 shrink-0" />
                <div className="flex-1 text-sm text-slate-700">
                  Écoutez l'audio en {pack.nameFr} puis choisissez la bonne réponse.
                </div>
                <SpeakButton lang={lang} text={currentItem.fullSentenceEn} label="Écouter l'audio" />
              </div>
            )}

            <h2 className="text-xl sm:text-2xl font-bold text-slate-900 leading-snug">
              {currentItem.promptEn}
            </h2>
            {currentItem.hint && (
              <p className="text-xs text-slate-500">Indice : {currentItem.hint}</p>
            )}
          </div>

          {/* Mode: Fill in the blank */}
          {currentItem.mode === "fill" && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                checkAnswer();
              }}
              className="flex flex-col sm:flex-row gap-3"
            >
              <input
                type="text"
                value={typedAnswer}
                onChange={(e) => setTypedAnswer(e.target.value)}
                disabled={submitted}
                placeholder="Tapez le verbe ou mot exact..."
                className="flex-1 px-4 py-3 text-base font-mono rounded-xl border border-slate-300 focus:outline-none focus:border-blue-600 disabled:bg-slate-50"
                autoFocus
              />
              {!submitted && (
                <button
                  type="submit"
                  disabled={!typedAnswer.trim()}
                  className="px-5 py-3 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  Valider
                </button>
              )}
            </form>
          )}

          {/* Mode: Scramble (Mots en désordre) */}
          {currentItem.mode === "scramble" && (
            <div className="space-y-4">
              {/* Sentence construction tray */}
              <div className="min-h-[68px] rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/80 p-3 flex flex-wrap items-center gap-2">
                {placedTiles.length === 0 ? (
                  <span className="text-xs text-slate-400 px-1">
                    Cliquez sur les mots en désordre ci-dessous pour former la phrase...
                  </span>
                ) : (
                  placedTiles.map((tile) => (
                    <button
                      key={tile.id}
                      type="button"
                      disabled={submitted}
                      onClick={() =>
                        setPlacedTiles((prev) =>
                          prev.filter((t) => t.id !== tile.id)
                        )
                      }
                      className="px-3.5 py-2 rounded-lg border border-blue-300 bg-white text-sm font-medium text-slate-900 shadow-xs hover:border-rose-300 hover:text-rose-700 transition-colors disabled:opacity-90"
                    >
                      {tile.word}
                    </button>
                  ))
                )}
              </div>

              {/* Disordered word buttons */}
              <div className="flex flex-wrap gap-2">
                {availableScrambleTiles.map((tile) => (
                  <button
                    key={tile.id}
                    type="button"
                    disabled={submitted}
                    onClick={() => setPlacedTiles((prev) => [...prev, tile])}
                    className="px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-sm font-medium text-slate-800 hover:border-blue-400 hover:bg-blue-50/40 active:scale-[0.98] transition-all disabled:opacity-50"
                  >
                    {tile.word}
                  </button>
                ))}
              </div>

              {!submitted && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setPlacedTiles([]);
                        setScrambleNonce((n) => n + 1);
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
                      className="px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                    >
                      Tout effacer
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={placedTiles.length === 0}
                    onClick={() => checkAnswer()}
                    className="px-5 py-2.5 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 transition-colors disabled:opacity-50 min-h-[40px]"
                  >
                    Vérifier la phrase
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Mode: QCM or Audio (with shuffled answer buttons!) */}
          {(currentItem.mode === "qcm" || currentItem.mode === "audio") && (
            <div className="grid grid-cols-1 gap-2.5">
              {shuffledOptions.map((opt, optIdx) => {
                const isPicked = selectedOption === opt;
                const isAnswer = normalize(opt) === normalize(currentItem.answer);

                let styleClass =
                  "border-slate-200 bg-white text-slate-800 hover:border-blue-400 hover:bg-blue-50/30";
                if (submitted) {
                  if (isAnswer) {
                    styleClass = "border-emerald-500 bg-emerald-50 text-emerald-950 font-semibold";
                  } else if (isPicked && !isAnswer) {
                    styleClass = "border-rose-400 bg-rose-50 text-rose-950";
                  } else {
                    styleClass = "border-slate-200 bg-slate-50 text-slate-400";
                  }
                }

                return (
                  <button
                    key={`${currentItem.id}-${optIdx}-${opt}`}
                    type="button"
                    disabled={submitted}
                    onClick={() => checkAnswer(opt)}
                    className={`w-full text-left px-4 py-3.5 rounded-xl border text-sm sm:text-base transition-all flex items-center justify-between gap-3 ${styleClass}`}
                  >
                    <span>{opt}</span>
                    {submitted && isAnswer && (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    )}
                    {submitted && isPicked && !isAnswer && (
                      <XCircle className="w-4 h-4 text-rose-600 shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {/* Feedback */}
          {submitted && (
            <div
              className={`rounded-xl border p-4 space-y-3 ${
                isCorrect
                  ? "border-emerald-200 bg-emerald-50/70"
                  : "border-rose-200 bg-rose-50/70"
              }`}
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 font-semibold text-sm">
                  {isCorrect ? (
                    <>
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      <span className="text-emerald-900">Exact ! Bonne réponse</span>
                    </>
                  ) : (
                    <>
                      <XCircle className="w-4 h-4 text-rose-600" />
                      <span className="text-rose-900">
                        Réponse attendue :{" "}
                        <span className="font-mono">{currentItem.answer}</span>
                      </span>
                    </>
                  )}
                </div>
                <SpeakButton
                  lang={lang}
                  text={currentItem.fullSentenceEn}
                  label="Écouter la phrase"
                  compact
                />
              </div>

              <p className="text-sm text-slate-800 leading-relaxed">
                {currentItem.explanationFr}
              </p>

              <p className="text-xs font-mono text-slate-600">
                Phrase complète : {currentItem.fullSentenceEn}
              </p>

              <div className="pt-1 flex justify-end">
                <button
                  type="button"
                  onClick={handleNext}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition-colors min-h-[40px]"
                >
                  <span>
                    {currentIndex + 1 >= activeDeck.length
                      ? "Voir le bilan"
                      : "Exercice suivant"}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      ) : null}
    </section>
  );
}
