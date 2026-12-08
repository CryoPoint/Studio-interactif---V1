import {
  BUILTIN_EXERCISES,
  DECISION_CHALLENGES,
  GRAMMAR_TOPICS,
  IRREGULAR_VERBS,
  RAPID_PROMPTS,
  TENSES,
  TRANSLATION_CHALLENGES,
  VOCAB_ITEMS,
  type DecisionChallenge,
  type ExerciseItem,
  type GrammarTopic,
  type IrregularVerb,
  type RapidPrompt,
  type TargetLang,
  type TenseGuide,
  type TranslationChallenge,
  type VocabItem,
} from "./curriculum";
import {
  IT_BUILTIN_EXERCISES,
  IT_DECISION_CHALLENGES,
  IT_GRAMMAR_TOPICS,
  IT_IRREGULAR_VERBS,
  IT_RAPID_PROMPTS,
  IT_TENSES,
  IT_TRANSLATION_CHALLENGES,
  IT_VOCAB_ITEMS,
} from "./italianCurriculum";

export interface LanguagePack {
  id: TargetLang;
  shortCode: "EN" | "IT";
  nameFr: string;
  adjectiveFr: string;
  flagLabel: string;
  tenses: TenseGuide[];
  grammarTopics: GrammarTopic[];
  irregularVerbs: IrregularVerb[];
  exercises: ExerciseItem[];
  vocabItems: VocabItem[];
  vocabCategories: ("Tous" | VocabItem["category"])[];
  translationChallenges: TranslationChallenge[];
  decisionChallenges: DecisionChallenge[];
  rapidPrompts: RapidPrompt[];
  exercisePresets: string[];
  translationPresets: string[];
  decisionPresets: { value: string; label: string }[];
  verbHeaders: {
    col1: string;
    col2: string;
    col3: string;
    subtitle: string;
    searchPlaceholder: string;
  };
  vocabPlaceholder: string;
  voiceQuickCommands: string[];
}

const LANGUAGE_PACKS: Record<TargetLang, LanguagePack> = {
  en: {
    id: "en",
    shortCode: "EN",
    nameFr: "anglais",
    adjectiveFr: "anglaise",
    flagLabel: "Anglais (EN)",
    tenses: TENSES,
    grammarTopics: GRAMMAR_TOPICS,
    irregularVerbs: IRREGULAR_VERBS,
    exercises: BUILTIN_EXERCISES,
    vocabItems: VOCAB_ITEMS,
    vocabCategories: [
      "Tous",
      "Faux amis",
      "Phrasal verbs",
      "Mots pièges",
      "Réponses rapides",
    ],
    translationChallenges: TRANSLATION_CHALLENGES,
    decisionChallenges: DECISION_CHALLENGES,
    rapidPrompts: RAPID_PROMPTS,
    exercisePresets: [
      "Mélange complet (temps, connecteurs, quantificateurs, phrases)",
      "Connecteurs logiques (although, despite, because, unless, however)",
      "Quantificateurs (some, any, much, many, a few, a little, enough)",
      "Phrases affirmatives et négatives (zéro double négation)",
      "Phrases interrogatives (Wh-questions, QASI, questions indirectes)",
      "Phrases complexes et à plusieurs propositions",
      "Temps verbaux et quand les utiliser",
      "Present Perfect vs Past Simple",
      "Past Perfect, Future Perfect & Conditionals (B2-C1)",
      "Verbes irréguliers",
      "Sens des mots et faux amis",
    ],
    translationPresets: [
      "Mélange complet (temps, connecteurs, quantificateurs, phrases complexes)",
      "Connecteurs logiques (although, despite, because, unless)",
      "Quantificateurs (some, any, much, many, a few, enough)",
      "Phrases affirmatives, négatives et interrogatives",
      "Phrases complexes et à plusieurs propositions",
      "Messages rapides et anglais du quotidien",
    ],
    decisionPresets: [
      {
        value: "Temps verbaux, connecteurs, quantificateurs et types de phrases",
        label: "Mélange complet (Temps & Outils)",
      },
      {
        value: "Quand utiliser Present Perfect vs Past Simple vs Present Continuous",
        label: "Choix du temps verbal",
      },
      {
        value: "Connecteurs logiques (although, despite, unless, whereas, therefore)",
        label: "Connecteurs logiques",
      },
      {
        value: "Quantificateurs (some, any, much, many, a few, a little, enough)",
        label: "Quantificateurs",
      },
      {
        value: "Phrases négatives et interrogatives sans piège",
        label: "Négation & Questions",
      },
      {
        value: "Phrases complexes et discours indirect",
        label: "Phrases complexes",
      },
    ],
    verbHeaders: {
      col1: "Base",
      col2: "Past Simple",
      col3: "Participe passé",
      subtitle: "Base verbale (infinitif) · Past Simple (passé) · Past Participle (Present Perfect)",
      searchPlaceholder: "Chercher un verbe (go, envoyer...)",
    },
    vocabPlaceholder: "Ex : eventually, figure out, du coup, rendre service...",
    voiceQuickCommands: [
      "Please speak a bit slower.",
      "Correct my last sentence in French please.",
      "Ask me a rapid-fire question!",
    ],
  },
  it: {
    id: "it",
    shortCode: "IT",
    nameFr: "italien",
    adjectiveFr: "italienne",
    flagLabel: "Italien (IT)",
    tenses: IT_TENSES,
    grammarTopics: IT_GRAMMAR_TOPICS,
    irregularVerbs: IT_IRREGULAR_VERBS,
    exercises: IT_BUILTIN_EXERCISES,
    vocabItems: IT_VOCAB_ITEMS,
    vocabCategories: [
      "Tous",
      "Faux amis",
      "Verbes & particules",
      "Mots pièges",
      "Réponses rapides",
    ],
    translationChallenges: IT_TRANSLATION_CHALLENGES,
    decisionChallenges: IT_DECISION_CHALLENGES,
    rapidPrompts: IT_RAPID_PROMPTS,
    exercisePresets: [
      "Mélange complet (temps, connecteurs, quantificateurs, phrases)",
      "Connecteurs logiques (perché, però, nonostante, invece, appena)",
      "Quantificateurs (qualche, alcuni, molto, troppo, abbastanza, un po' di)",
      "Phrases affirmatives et négatives (double négation non... mai/niente)",
      "Phrases interrogatives (Che cosa, Qual è, Quanti/Quante, A che ora)",
      "Phrases complexes, pronoms relatifs (cui) et hypothèses (se + congiuntivo)",
      "Passato prossimo (essere vs avere) vs Imperfetto",
      "Congiuntivo presente et verbes d'opinion",
      "Prépositions simples et articulées (a/in/da/sul/nel)",
      "Sens des mots et faux amis (salire, camera, subito, bravo)",
    ],
    translationPresets: [
      "Mélange complet (temps, connecteurs, quantificateurs, phrases complexes)",
      "Connecteurs logiques italiens (perché, nonostante, invece, appena)",
      "Quantificateurs (qualche, alcuni, troppo, abbastanza, ne)",
      "Phrases affirmatives, double négation et questions",
      "Phrases complexes, cui et congiuntivo",
      "Messages rapides et italien du quotidien",
    ],
    decisionPresets: [
      {
        value: "Temps verbaux italiens, connecteurs, quantificateurs et types de phrases",
        label: "Mélange complet (Temps & Outils)",
      },
      {
        value: "Passato prossimo (essere vs avere) vs Imperfetto vs Stare + gerundio vs Congiuntivo",
        label: "Choix du temps verbal",
      },
      {
        value: "Connecteurs logiques italiens (perché, nonostante, anche se, invece, quindi, affinché)",
        label: "Connecteurs logiques",
      },
      {
        value: "Quantificateurs italiens (qualche vs alcuni, molto/troppo sans di, abbastanza, ne)",
        label: "Quantificateurs",
      },
      {
        value: "Double négation italienne (non... nessuno/niente/mai), impératif négatif et questions (Qual è)",
        label: "Négation & Questions",
      },
      {
        value: "Phrases complexes italiennes (cui, chi, se + congiuntivo imperfetto)",
        label: "Phrases complexes",
      },
    ],
    verbHeaders: {
      col1: "Infinitif",
      col2: "Passato prossimo",
      col3: "Présent / Forme clé",
      subtitle: "Infinitif · Auxiliaire (essere/avere) + participe · Conjugaison irrégulière clé",
      searchPlaceholder: "Chercher un verbe (andare, aller, prendere...)",
    },
    vocabPlaceholder: "Ex : magari, salire, infatti, du coup, tout de suite...",
    voiceQuickCommands: [
      "Puoi parlare un po' più lentamente, per favore?",
      "Correggi la mia ultima frase in francese, per favore.",
      "Fammi una domanda veloce!",
    ],
  },
};

export function getLanguagePack(lang: TargetLang): LanguagePack {
  return LANGUAGE_PACKS[lang] ?? LANGUAGE_PACKS.en;
}
