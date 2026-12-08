import { useEffect, useMemo, useState } from "react";
import {
  Search,
  Loader2,
  Eye,
  EyeOff,
  CheckCircle2,
  XCircle,
  ArrowRight,
  Shuffle,
} from "lucide-react";
import {
  LEVELS,
  shuffleArray,
  type Level,
  type TargetLang,
  type VocabItem,
} from "../data/curriculum";
import { getLanguagePack } from "../data/curriculumRegistry";
import { SpeakButton } from "./SpeakButton";

interface WordAnalysis {
  word: string;
  phonetic: string;
  partOfSpeech: string;
  frenchMeaning: string;
  nuanceNote: string;
  synonyms: { word: string; nuance: string }[];
  examples: { en: string; fr: string }[];
}

export function VocabularyLab({ lang }: { lang: TargetLang }) {
  const pack = getLanguagePack(lang);

  const [query, setQuery] = useState("");
  const [lookupLevel, setLookupLevel] = useState<Level>("B1");
  const [lookingUp, setLookingUp] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<WordAnalysis | null>(null);

  const [category, setCategory] = useState<"Tous" | VocabItem["category"]>("Tous");
  const [studyMode, setStudyMode] = useState<"cards" | "quiz">("cards");
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});

  // Mini-quiz state
  const [quizIndex, setQuizIndex] = useState(0);
  const [quizChoice, setQuizChoice] = useState<string | null>(null);
  const [quizShuffleSeed, setQuizShuffleSeed] = useState(0);
  const [quizScore, setQuizScore] = useState(0);
  const [quizStreak, setQuizStreak] = useState(0);

  useEffect(() => {
    setQuery("");
    setAnalysis(null);
    setLookupError(null);
    setCategory("Tous");
    setRevealedIds({});
    setQuizIndex(0);
    setQuizChoice(null);
    setQuizShuffleSeed(0);
  }, [lang]);

  const filteredItems = useMemo(() => {
    const base =
      category === "Tous"
        ? pack.vocabItems
        : pack.vocabItems.filter((v) => v.category === category);
    const list = base.length > 0 ? base : pack.vocabItems;
    return quizShuffleSeed === 0 ? list : shuffleArray(list);
  }, [pack.vocabItems, category, quizShuffleSeed]);

  const handleSearchWord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim() || lookingUp) return;
    setLookingUp(true);
    setLookupError(null);
    try {
      const res = await fetch("/api/word-explorer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: query.trim(),
          level: lookupLevel,
          targetLang: lang,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Impossible d'analyser ce mot.");
      }
      setAnalysis(data as WordAnalysis);
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : "Erreur de recherche.");
    } finally {
      setLookingUp(false);
    }
  };

  const toggleReveal = (id: string) => {
    setRevealedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  // Build genuinely shuffled 4 options for current quiz item
  const currentQuizItem = filteredItems[quizIndex % filteredItems.length];
  const quizOptions = useMemo(() => {
    if (!currentQuizItem) return [];
    const others = shuffleArray(
      pack.vocabItems.filter((v) => v.id !== currentQuizItem.id)
    ).slice(0, 3);
    return shuffleArray([
      currentQuizItem.frenchMeaning,
      ...others.map((d) => d.frenchMeaning),
    ]);
  }, [pack.vocabItems, currentQuizItem, quizIndex]);

  return (
    <section className="space-y-8">
      <div className="border-b border-slate-200 pb-5">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
          Sens des mots, nuances &amp; faux amis ({pack.flagLabel})
        </h1>
        <p className="mt-1.5 text-sm sm:text-base text-slate-600 max-w-2xl">
          Comprenez le vrai sens des mots en {pack.nameFr}, déjouez les faux amis {pack.nameFr}-français et cherchez n'importe quelle expression à la volée.
        </p>
      </div>

      {/* Live Word Explorer */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Explorateur de mots &amp; traduction contextuelle
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Tapez un mot en {pack.nameFr} ou une expression française pour voir son sens exact, les faux amis et l'écouter.
          </p>
        </div>

        <form onSubmit={handleSearchWord} className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={pack.vocabPlaceholder}
              className="w-full pl-10 pr-4 py-2.5 text-sm rounded-xl border border-slate-200 focus:outline-none focus:border-blue-600"
            />
          </div>
          <select
            aria-label="Niveau des exemples"
            value={lookupLevel}
            onChange={(e) => setLookupLevel(e.target.value as Level)}
            className="px-3 py-2.5 text-xs font-semibold rounded-xl border border-slate-200 bg-slate-50 text-slate-800"
          >
            {LEVELS.map((lvl) => (
              <option key={lvl.id} value={lvl.id}>
                Exemples {lvl.label}
              </option>
            ))}
          </select>
          <button
            type="submit"
            disabled={lookingUp || !query.trim()}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 min-h-[42px]"
          >
            {lookingUp && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>{lookingUp ? "Analyse..." : "Expliquer ce mot"}</span>
          </button>
        </form>

        {lookupError && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
            {lookupError}
          </div>
        )}

        {analysis && (
          <div className="border-t border-slate-200 pt-5 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <span>{analysis.partOfSpeech}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">{analysis.phonetic}</span>
                </div>
                <h3 className="text-2xl font-bold text-slate-900 mt-0.5">
                  {analysis.word}
                </h3>
                <p className="text-base font-semibold text-blue-700 mt-1">
                  {analysis.frenchMeaning}
                </p>
              </div>
              <SpeakButton text={analysis.word} lang={lang} label="Écouter le mot" />
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 text-sm text-slate-700 leading-relaxed">
              <span className="font-semibold text-slate-900">Nuance &amp; usage : </span>
              {analysis.nuanceNote}
            </div>

            {analysis.synonyms?.length > 0 && (
              <div className="space-y-2">
                <h4 className="text-xs font-semibold text-slate-500">
                  Mots proches &amp; alternatives
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {analysis.synonyms.map((syn) => (
                    <div
                      key={syn.word}
                      className="rounded-xl border border-slate-200 p-3 flex items-start justify-between gap-2"
                    >
                      <div>
                        <p className="text-sm font-semibold text-slate-900">
                          {syn.word}
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5">{syn.nuance}</p>
                      </div>
                      <SpeakButton text={syn.word} lang={lang} label="Son" compact />
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-2">
              <h4 className="text-xs font-semibold text-slate-500">
                Exemples en contexte
              </h4>
              <div className="divide-y divide-slate-100">
                {analysis.examples?.map((ex) => (
                  <div
                    key={ex.en}
                    className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div>
                      <p className="text-sm font-medium text-slate-900">{ex.en}</p>
                      <p className="text-xs text-slate-500">{ex.fr}</p>
                    </div>
                    <SpeakButton text={ex.en} lang={lang} compact />
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Curated Decks & Mini Quiz */}
      <div className="space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
            {pack.vocabCategories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => {
                  setCategory(cat);
                  setQuizIndex(0);
                  setQuizChoice(null);
                }}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  category === cat
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
            <button
              type="button"
              onClick={() => setStudyMode("cards")}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                studyMode === "cards"
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Cartes mémoire ({filteredItems.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setStudyMode("quiz");
                setQuizChoice(null);
              }}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                studyMode === "quiz"
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Quiz rapide du sens
            </button>
          </div>
        </div>

        {studyMode === "cards" ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredItems.map((item) => {
              const revealed = Boolean(revealedIds[item.id]);
              return (
                <article
                  key={item.id}
                  className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                      <span>
                        {item.category} <span aria-hidden="true">·</span> {item.level}
                      </span>
                      <span className="font-mono">{item.phonetic}</span>
                    </div>

                    <div className="flex items-center justify-between gap-3">
                      <h3 className="text-lg font-bold text-slate-900">
                        {item.term}
                      </h3>
                      <SpeakButton text={item.term} lang={lang} compact />
                    </div>

                    {revealed ? (
                      <div className="pt-2 space-y-2 border-t border-slate-100">
                        <p className="text-sm font-semibold text-blue-700">
                          {item.frenchMeaning}
                        </p>
                        <p className="text-xs text-slate-600 leading-relaxed">
                          {item.trapOrNuance}
                        </p>
                        <div className="pt-1 flex items-center justify-between gap-2">
                          <div>
                            <p className="text-xs font-medium text-slate-900">
                              {item.exampleEn}
                            </p>
                            <p className="text-xs text-slate-500">
                              {item.exampleFr}
                            </p>
                          </div>
                          <SpeakButton text={item.exampleEn} lang={lang} label="Phrase" compact />
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs text-slate-400 pt-1">
                        Cliquez ci-dessous pour vérifier le vrai sens et l'exemple.
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => toggleReveal(item.id)}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors self-start"
                  >
                    {revealed ? (
                      <>
                        <EyeOff className="w-3.5 h-3.5" />
                        <span>Masquer le sens</span>
                      </>
                    ) : (
                      <>
                        <Eye className="w-3.5 h-3.5" />
                        <span>Voir le sens &amp; piège</span>
                      </>
                    )}
                  </button>
                </article>
              );
            })}
          </div>
        ) : currentQuizItem ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 max-w-2xl mx-auto space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
              <span>
                {currentQuizItem.category} · {currentQuizItem.level}
              </span>
              <div className="flex items-center gap-3 font-mono tabular-nums">
                <span className="text-blue-700 font-semibold">
                  Score {quizScore} · Série {quizStreak}
                </span>
                <span>
                  Mot {(quizIndex % filteredItems.length) + 1}/{filteredItems.length}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setQuizShuffleSeed((s) => s + 1);
                    setQuizIndex(0);
                    setQuizChoice(null);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 bg-white font-sans font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Shuffle className="w-3 h-3 text-blue-600" />
                  <span>Mélanger</span>
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-4">
              <div>
                <h3 className="text-2xl font-bold text-slate-900">
                  {currentQuizItem.term}
                </h3>
                <p className="text-xs font-mono text-slate-500 mt-0.5">
                  {currentQuizItem.phonetic}
                </p>
              </div>
              <SpeakButton text={currentQuizItem.term} lang={lang} />
            </div>

            <p className="text-sm text-slate-600">
              Que signifie exactement ce mot ou cette expression ?
            </p>

            <div className="grid grid-cols-1 gap-2.5">
              {quizOptions.map((opt, optIdx) => {
                const picked = quizChoice === opt;
                const correct = opt === currentQuizItem.frenchMeaning;
                let cls =
                  "border-slate-200 bg-white text-slate-800 hover:border-blue-400";
                if (quizChoice) {
                  if (correct) cls = "border-emerald-500 bg-emerald-50 text-emerald-950 font-semibold";
                  else if (picked) cls = "border-rose-400 bg-rose-50 text-rose-950";
                  else cls = "border-slate-200 bg-slate-50 text-slate-400";
                }
                return (
                  <button
                    key={`${currentQuizItem.id}-opt-${optIdx}`}
                    type="button"
                    disabled={Boolean(quizChoice)}
                    onClick={() => {
                      setQuizChoice(opt);
                      if (correct) {
                        setQuizScore((s) => s + 1);
                        setQuizStreak((st) => st + 1);
                      } else {
                        setQuizStreak(0);
                      }
                    }}
                    className={`px-4 py-3 rounded-xl border text-left text-sm transition-all flex items-center justify-between gap-3 ${cls}`}
                  >
                    <span>{opt}</span>
                    {quizChoice && correct && (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    )}
                    {quizChoice && picked && !correct && (
                      <XCircle className="w-4 h-4 text-rose-600 shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>

            {quizChoice && (
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2.5">
                <p className="text-sm text-slate-700">{currentQuizItem.trapOrNuance}</p>
                <div className="flex items-center justify-between gap-3 pt-1">
                  <p className="text-xs font-mono text-slate-600">
                    {currentQuizItem.exampleEn}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setQuizChoice(null);
                      setQuizIndex((i) => (i + 1) % filteredItems.length);
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 whitespace-nowrap shrink-0"
                  >
                    <span>Mot suivant</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : null}
      </div>
    </section>
  );
}

