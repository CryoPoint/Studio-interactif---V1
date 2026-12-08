import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, Search, ArrowRight } from "lucide-react";
import type { Level, TargetLang } from "../data/curriculum";
import { getLanguagePack } from "../data/curriculumRegistry";
import { SpeakButton } from "./SpeakButton";
import { TenseTimeline } from "./TenseTimeline";

interface TensesLabProps {
  lang: TargetLang;
  onPracticeTense: (topic: string, level: Level) => void;
}

export function TensesLab({ lang, onPracticeTense }: TensesLabProps) {
  const pack = getLanguagePack(lang);
  const [subView, setSubView] = useState<"tenses" | "structures" | "irregulars">("tenses");
  const [selectedTenseId, setSelectedTenseId] = useState<string>(pack.tenses[0].id);
  const [selectedGrammarId, setSelectedGrammarId] = useState<string>(pack.grammarTopics[0].id);
  const [verbQuery, setVerbQuery] = useState("");

  useEffect(() => {
    const nextPack = getLanguagePack(lang);
    setSelectedTenseId(nextPack.tenses[0].id);
    setSelectedGrammarId(nextPack.grammarTopics[0].id);
    setVerbQuery("");
  }, [lang]);

  const activeTense = useMemo(
    () => pack.tenses.find((t) => t.id === selectedTenseId) ?? pack.tenses[0],
    [pack.tenses, selectedTenseId]
  );

  const activeGrammar = useMemo(
    () => pack.grammarTopics.find((g) => g.id === selectedGrammarId) ?? pack.grammarTopics[0],
    [pack.grammarTopics, selectedGrammarId]
  );

  const filteredVerbs = useMemo(() => {
    const q = verbQuery.trim().toLowerCase();
    if (!q) return pack.irregularVerbs;
    return pack.irregularVerbs.filter(
      (v) =>
        v.base.toLowerCase().includes(q) ||
        v.past.toLowerCase().includes(q) ||
        v.participle.toLowerCase().includes(q) ||
        v.french.toLowerCase().includes(q)
    );
  }, [pack.irregularVerbs, verbQuery]);

  return (
    <section className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Grammaire, temps verbaux &amp; structures ({pack.flagLabel})
          </h1>
          <p className="mt-1.5 text-sm sm:text-base text-slate-600 max-w-2xl">
            Maîtrisez quand utiliser chaque temps en {pack.nameFr}, les connecteurs, les quantificateurs et la construction des phrases simples et complexes.
          </p>
        </div>

        <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
          <button
            type="button"
            onClick={() => setSubView("tenses")}
            className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subView === "tenses"
                ? "bg-white text-slate-900 shadow-sm"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Temps verbaux ({pack.tenses.length})
          </button>
          <button
            type="button"
            onClick={() => setSubView("structures")}
            className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subView === "structures"
                ? "bg-white text-slate-900 shadow-sm"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Connecteurs &amp; Phrases ({pack.grammarTopics.length})
          </button>
          <button
            type="button"
            onClick={() => setSubView("irregulars")}
            className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subView === "irregulars"
                ? "bg-white text-slate-900 shadow-sm"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Verbes irréguliers ({pack.irregularVerbs.length})
          </button>
        </div>
      </div>

      {subView === "tenses" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <aside className="lg:col-span-4 space-y-2">
            {pack.tenses.map((tense) => {
              const selected = tense.id === activeTense.id;
              return (
                <button
                  key={tense.id}
                  type="button"
                  onClick={() => setSelectedTenseId(tense.id)}
                  className={`w-full text-left p-3.5 rounded-xl border transition-all ${
                    selected
                      ? "bg-white border-blue-600 shadow-sm ring-1 ring-blue-600/15"
                      : "bg-white border-slate-200 hover:border-slate-300"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-sm text-slate-900">
                      {tense.name}
                    </span>
                    <span className="text-xs font-mono text-slate-500 tabular-nums shrink-0">
                      {tense.level}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500 line-clamp-1">
                    {tense.frenchName}
                  </p>
                </button>
              );
            })}
          </aside>

          <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 p-6 sm:p-7 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <span>Niveau {activeTense.level}</span>
                  <span aria-hidden="true">·</span>
                  <span>{activeTense.frenchName}</span>
                </div>
                <h2 className="mt-1 text-2xl font-bold text-slate-900">
                  {activeTense.name}
                </h2>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                  {activeTense.summary}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onPracticeTense(activeTense.name, activeTense.level)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
              >
                <span>S'exercer sur ce temps</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <TenseTimeline
              kind={activeTense.timelineKind}
              tenseName={activeTense.name}
            />

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-1">
              <div className="space-y-3">
                <h3 className="text-sm font-semibold text-slate-900">
                  Quand l'utiliser ?
                </h3>
                <ul className="space-y-2.5">
                  {activeTense.whenToUse.map((rule) => (
                    <li key={rule} className="flex items-start gap-2.5 text-sm text-slate-700">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span>{rule}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="space-y-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    Mots indices à repérer
                  </h3>
                  <p className="mt-2 text-sm font-mono text-blue-700 leading-relaxed">
                    {activeTense.timeMarkers.join(" · ")}
                  </p>
                </div>

                <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4">
                  <div className="flex items-center gap-2 text-xs font-semibold text-amber-900">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>Piège fréquent pour francophones</span>
                  </div>
                  <p className="mt-1.5 text-sm text-amber-950/90 leading-relaxed">
                    {activeTense.frenchTrap}
                  </p>
                </div>
              </div>
            </div>

            <div className="border-t border-slate-200 pt-6 space-y-4">
              <h3 className="text-sm font-semibold text-slate-900">
                Structure &amp; conjugaison ({activeTense.conjugationVerb})
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
                  <span className="font-semibold text-emerald-700 block mb-1">
                    Affirmatif (+)
                  </span>
                  <span className="font-mono text-slate-700">
                    {activeTense.formulas.affirmative}
                  </span>
                </div>
                <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
                  <span className="font-semibold text-rose-700 block mb-1">
                    Négatif (-)
                  </span>
                  <span className="font-mono text-slate-700">
                    {activeTense.formulas.negative}
                  </span>
                </div>
                <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
                  <span className="font-semibold text-blue-700 block mb-1">
                    Question (?)
                  </span>
                  <span className="font-mono text-slate-700">
                    {activeTense.formulas.question}
                  </span>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs text-slate-500">
                      <th className="py-2.5 pr-4 font-medium">Pronom</th>
                      <th className="py-2.5 px-4 font-medium">Affirmatif</th>
                      <th className="py-2.5 px-4 font-medium">Négatif</th>
                      <th className="py-2.5 pl-4 font-medium">Question</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {activeTense.conjugations.map((row) => (
                      <tr key={row.pronoun}>
                        <td className="py-2.5 pr-4 font-medium text-slate-900 whitespace-nowrap">
                          {row.pronoun}
                        </td>
                        <td className="py-2.5 px-4 font-mono text-xs text-slate-800">
                          {row.affirmative}
                        </td>
                        <td className="py-2.5 px-4 font-mono text-xs text-slate-700">
                          {row.negative}
                        </td>
                        <td className="py-2.5 pl-4 font-mono text-xs text-blue-700">
                          {row.question}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="border-t border-slate-200 pt-6 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900">
                Exemples à écouter
              </h3>
              <div className="divide-y divide-slate-100">
                {activeTense.examples.map((ex) => (
                  <div
                    key={ex.en}
                    className="py-3 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        {ex.en}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {ex.fr} <span aria-hidden="true">·</span>{" "}
                        <span className="text-slate-600">{ex.note}</span>
                      </p>
                    </div>
                    <SpeakButton text={ex.en} lang={lang} compact />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {subView === "structures" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <aside className="lg:col-span-4 space-y-2">
            {pack.grammarTopics.map((topic) => {
              const selected = topic.id === activeGrammar.id;
              return (
                <button
                  key={topic.id}
                  type="button"
                  onClick={() => setSelectedGrammarId(topic.id)}
                  className={`w-full text-left p-3.5 rounded-xl border transition-all ${
                    selected
                      ? "bg-white border-blue-600 shadow-sm ring-1 ring-blue-600/15"
                      : "bg-white border-slate-200 hover:border-slate-300"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-sm text-slate-900">
                      {topic.title}
                    </span>
                    <span className="text-xs font-mono text-slate-500 tabular-nums shrink-0">
                      {topic.level}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500 line-clamp-1">
                    {topic.keyWords.slice(0, 4).join(" · ")}
                  </p>
                </button>
              );
            })}
          </aside>

          <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 p-6 sm:p-7 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div>
                <div className="text-xs text-slate-500">
                  Niveau recommandé {activeGrammar.level} · Structure essentielle
                </div>
                <h2 className="mt-1 text-2xl font-bold text-slate-900">
                  {activeGrammar.title}
                </h2>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                  {activeGrammar.summary}
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  onPracticeTense(activeGrammar.practiceTopic, activeGrammar.level)
                }
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
              >
                <span>Exercices sur ce thème</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div>
              <h3 className="text-xs font-semibold text-slate-500 mb-1.5">
                Mots-clés essentiels
              </h3>
              <p className="text-sm font-mono text-blue-700 leading-relaxed">
                {activeGrammar.keyWords.join(" · ")}
              </p>
            </div>

            <div className="space-y-3">
              <h3 className="text-sm font-semibold text-slate-900">
                Règles &amp; construction
              </h3>
              <div className="space-y-3">
                {activeGrammar.rules.map((rule) => (
                  <div
                    key={rule.label}
                    className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-1.5"
                  >
                    <p className="text-sm font-semibold text-slate-900">
                      {rule.label}
                    </p>
                    <p className="text-sm text-slate-700 leading-relaxed">
                      {rule.detail}
                    </p>
                    {rule.formula && (
                      <p className="text-xs font-mono text-blue-700 pt-1">
                        {rule.formula}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-amber-900">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>Piège fréquent pour francophones</span>
              </div>
              <p className="mt-1.5 text-sm text-amber-950/90 leading-relaxed">
                {activeGrammar.frenchTrap}
              </p>
            </div>

            <div className="border-t border-slate-200 pt-6 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900">
                Exemples à écouter
              </h3>
              <div className="divide-y divide-slate-100">
                {activeGrammar.examples.map((ex) => (
                  <div
                    key={ex.en}
                    className="py-3 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        {ex.en}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {ex.fr} <span aria-hidden="true">·</span>{" "}
                        <span className="text-slate-600">{ex.focus}</span>
                      </p>
                    </div>
                    <SpeakButton text={ex.en} lang={lang} compact />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {subView === "irregulars" && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Verbes irréguliers les plus utiles ({pack.flagLabel})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {pack.verbHeaders.subtitle}
              </p>
            </div>
            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={verbQuery}
                onChange={(e) => setVerbQuery(e.target.value)}
                placeholder={pack.verbHeaders.searchPlaceholder}
                className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500">
                  <th className="py-2.5 pr-3 font-medium">{pack.verbHeaders.col1}</th>
                  <th className="py-2.5 px-3 font-medium">{pack.verbHeaders.col2}</th>
                  <th className="py-2.5 px-3 font-medium">{pack.verbHeaders.col3}</th>
                  <th className="py-2.5 px-3 font-medium">Sens</th>
                  <th className="py-2.5 px-3 font-medium">Exemple</th>
                  <th className="py-2.5 pl-3 text-right font-medium">Audio</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredVerbs.map((verb) => (
                  <tr key={verb.base} className="hover:bg-slate-50/70">
                    <td className="py-3 pr-3 font-mono font-semibold text-slate-900">
                      {verb.base}
                    </td>
                    <td className="py-3 px-3 font-mono text-blue-700">
                      {verb.past}
                    </td>
                    <td className="py-3 px-3 font-mono text-emerald-700">
                      {verb.participle}
                    </td>
                    <td className="py-3 px-3 text-slate-600">{verb.french}</td>
                    <td className="py-3 px-3 text-slate-700 text-xs">
                      {verb.example}
                    </td>
                    <td className="py-3 pl-3 text-right">
                      <SpeakButton
                        lang={lang}
                        text={`${verb.base}. ${verb.example}`}
                        label="Écouter"
                        compact
                      />
                    </td>
                  </tr>
                ))}
                {filteredVerbs.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-sm text-slate-500">
                      Aucun verbe trouvé pour « {verbQuery} ».
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
