import { useEffect, useState } from "react";
import type { Level, TargetLang } from "./data/curriculum";
import { stopSpeakingAudio } from "./utils/audio";
import { TensesLab } from "./components/TensesLab";
import { ExercisesStudio } from "./components/ExercisesStudio";
import { TranslationGame } from "./components/TranslationGame";
import { VocabularyLab } from "./components/VocabularyLab";
import { RapidReplyArena } from "./components/RapidReplyArena";
import { LiveVoiceCoach } from "./components/LiveVoiceCoach";

type TabId = "tenses" | "exercises" | "translation" | "vocabulary" | "rapid" | "voice";

const NAV_ITEMS: { id: TabId; label: string }[] = [
  { id: "tenses", label: "Grammaire & Temps" },
  { id: "exercises", label: "Exercices" },
  { id: "translation", label: "Jeux & Traduction" },
  { id: "vocabulary", label: "Sens des mots" },
  { id: "rapid", label: "Réponse rapide" },
];

function getInitialLang(): TargetLang {
  if (typeof window === "undefined") return "en";
  try {
    const saved = window.localStorage.getItem("fluentcraft_lang");
    return saved === "it" ? "it" : "en";
  } catch {
    return "en";
  }
}

export default function App() {
  const [targetLang, setTargetLang] = useState<TargetLang>(getInitialLang);
  const [activeTab, setActiveTab] = useState<TabId>("tenses");
  const [exerciseSeedTopic, setExerciseSeedTopic] = useState<string | undefined>(
    undefined
  );
  const [exerciseSeedLevel, setExerciseSeedLevel] = useState<Level | "ALL">(
    "ALL"
  );

  useEffect(() => {
    try {
      window.localStorage.setItem("fluentcraft_lang", targetLang);
    } catch {
      // Ignore storage failures
    }
  }, [targetLang]);

  const handleChangeLang = (lang: TargetLang) => {
    if (lang === targetLang) return;
    stopSpeakingAudio();
    setExerciseSeedTopic(undefined);
    setExerciseSeedLevel("ALL");
    setTargetLang(lang);
  };

  const handlePracticeTopic = (topic: string, level: Level) => {
    setExerciseSeedTopic(topic);
    setExerciseSeedLevel(level);
    setActiveTab("exercises");
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-slate-900">
      {/* Top Bar Contract: 3 zones */}
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4 lg:gap-8">
          {/* Zone 1: Brand wordmark + Language switcher (Anglais / Italien) */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab("tenses")}
              className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-600 rounded"
            >
              FluentCraft
            </button>

            <div
              role="group"
              aria-label="Langue étudiée"
              className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg border border-slate-200/70 shrink-0"
            >
              <button
                type="button"
                onClick={() => handleChangeLang("en")}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  targetLang === "en"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Anglais
              </button>
              <button
                type="button"
                onClick={() => handleChangeLang("it")}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  targetLang === "it"
                    ? "bg-white text-emerald-800 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Italien
              </button>
            </div>
          </div>

          {/* Zone 2: 5 concise single-line nav links */}
          <nav
            aria-label="Navigation principale"
            className="hidden md:flex items-center gap-5 lg:gap-6 text-sm font-medium"
          >
            {NAV_ITEMS.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                    isActive
                      ? "text-slate-900 border-blue-600 font-semibold"
                      : "text-slate-600 border-transparent hover:text-slate-900 hover:border-slate-300"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab("voice")}
              className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[38px] ${
                activeTab === "voice"
                  ? "bg-slate-900 text-white"
                  : "bg-blue-600 text-white hover:bg-blue-700"
              }`}
            >
              Coach vocal
            </button>
          </div>
        </div>

        {/* Mobile navigation row */}
        <nav
          aria-label="Navigation mobile"
          className="md:hidden border-t border-slate-100 px-4 py-2 flex items-center gap-4 overflow-x-auto"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`py-1 text-xs font-medium whitespace-nowrap shrink-0 border-b-2 ${
                  isActive
                    ? "text-blue-700 border-blue-600 font-semibold"
                    : "text-slate-600 border-transparent"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {activeTab === "tenses" && (
          <TensesLab lang={targetLang} onPracticeTense={handlePracticeTopic} />
        )}
        {activeTab === "exercises" && (
          <ExercisesStudio
            lang={targetLang}
            initialTopic={exerciseSeedTopic}
            initialLevel={exerciseSeedLevel}
          />
        )}
        {activeTab === "translation" && <TranslationGame lang={targetLang} />}
        {activeTab === "vocabulary" && <VocabularyLab lang={targetLang} />}
        {activeTab === "rapid" && <RapidReplyArena lang={targetLang} />}
        {activeTab === "voice" && <LiveVoiceCoach lang={targetLang} />}
      </main>

      <footer className="border-t border-slate-200 bg-white mt-12">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <span>FluentCraft · Anglais &amp; Italien pour francophones</span>
          <span>A1 à C1 · Temps, grammaire, traduction, exercices et oral</span>
        </div>
      </footer>
    </div>
  );
}
