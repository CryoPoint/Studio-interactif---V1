import "dotenv/config";
import http from "node:http";
import path from "node:path";
import express from "express";
import { WebSocketServer, WebSocket } from "ws";
import {
  GoogleGenAI,
  LiveServerMessage,
  Modality,
  ThinkingLevel,
  Type,
} from "@google/genai";

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === "production";

function createGeminiClient(apiVersion?: string) {
  return new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY || "",
    ...(apiVersion ? { apiVersion } : {}),
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

// Module-scope clients: v1beta supports gemini-4-hydrogen JSON schema/systemInstruction, TTS, and Live API.
const ai = createGeminiClient("v1beta");
const ttsAi = createGeminiClient("v1beta");
const liveAi = createGeminiClient("v1beta");

const ALLOWED_LEVELS = new Set(["A1", "A2", "B1", "B2", "C1"]);
const ALLOWED_VOICES = new Set(["Zephyr", "Kore", "Puck", "Charon", "Fenrir"]);
const ALLOWED_AUDIO_MIMES = new Set([
  "audio/webm",
  "audio/mp4",
  "audio/wav",
  "audio/mpeg",
  "audio/mp3",
  "audio/ogg",
]);

const ALLOWED_LANGS = new Set(["en", "it"]);

function resolveTargetLang(raw: unknown): "en" | "it" {
  return raw === "it" ? "it" : "en";
}

function getLangMeta(lang: "en" | "it") {
  if (lang === "it") {
    return {
      code: "it" as const,
      nameFr: "italien",
      adjFr: "italienne",
      nameEn: "Italian",
      teacherStyle: "Clear, natural Italian teacher pronunciation",
      grammarNotes:
        "passato prossimo (essere vs avere + accord), imperfetto, stare + gerundio, futuro semplice, condizionale, congiuntivo presente, double négation (non... niente/mai/nessuno), quantificateurs (qualche + singulier, molto/troppo sans 'di', ne), prépositions (a/in/da/sul/nel), connecteurs (perché, però, nonostante, invece, appena, affinché), pronoms relatifs (che, cui, chi) et pronoms combinés.",
    };
  }
  return {
    code: "en" as const,
    nameFr: "anglais",
    adjFr: "anglaise",
    nameEn: "English",
    teacherStyle: "Clear, natural English teacher pronunciation",
    grammarNotes:
      "Present Simple/Continuous, Past Simple/Continuous, Present Perfect, Future Will/Going to, conditionals, connecteurs (although, despite, because, unless, however), quantificateurs (some, any, much, many, a few, a little, enough), phrases affirmatives, négatives (zéro double négation), interrogatives (QASI) et phrases complexes.",
  };
}

const SCENARIO_INSTRUCTIONS_EN: Record<string, string> = {
  free: "Free-flowing everyday English conversation. Keep replies natural, encouraging, and concise (2 to 4 sentences). Gently point out one tense or vocabulary improvement in French when helpful, then ask a follow-up question in English.",
  cafe: "Roleplay as a friendly barista in a busy London café. Help the learner practice ordering drinks, asking questions, and responding quickly. Speak naturally and keep turns short.",
  work: "Roleplay as an international colleague in a quick English stand-up or Slack call. Practice clear, fast professional replies, Present Perfect updates, and polite requests.",
  travel: "Roleplay as an airport check-in agent or hotel receptionist. Help the learner handle practical travel questions, directions, and unexpected changes.",
  rapid: "Rapid-fire speaking drill! Ask short, everyday English questions one after another so the learner practices answering quickly. Praise natural phrasing and suggest faster native alternatives.",
};

const SCENARIO_INSTRUCTIONS_IT: Record<string, string> = {
  free: "Free-flowing everyday Italian conversation. Keep replies warm, natural, and concise (2 to 4 sentences). Gently point out one tense (passato prossimo/imperfetto, essere/avere, congiuntivo) or vocabulary improvement in French when helpful, then ask a follow-up question in Italian.",
  cafe: "Roleplay as a friendly barista in a lively café in Milan or Rome. Help the learner practice ordering coffee, cornetti, choosing al banco vs al tavolo, and paying naturally in Italian.",
  work: "Roleplay as an Italian colleague on a quick work call. Practice clear, polite professional Italian (condizionale di cortesia, updates au passato prossimo, scheduling).",
  travel: "Roleplay as an Italian train station agent, hotel receptionist, or friendly local. Help the learner handle directions, tickets, check-in, and practical travel changes in Italian.",
  rapid: "Rapid-fire Italian speaking drill! Ask short, everyday Italian questions one after another so the learner practices reacting quickly. Praise natural phrasing and suggest faster native Italian alternatives.",
};

// Simple bounded in-memory TTS audio cache to make repeated example playback instant.
const ttsCache = new Map<string, string>();
const MAX_TTS_CACHE = 180;
let ttsQuotaBlockedUntil = 0;

function isDailyQuotaError(msg: string): boolean {
  return msg.includes("PerDay") || msg.includes("GenerateRequestsPerDay");
}

function isQuotaOrRateError(msg: string): boolean {
  return (
    msg.includes("429") ||
    msg.includes("RESOURCE_EXHAUSTED") ||
    msg.includes("QuotaFailure")
  );
}

async function withRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      if (isDailyQuotaError(msg)) {
        throw err;
      }
      const isRateLimit = isQuotaOrRateError(msg);
      const isTransient =
        isRateLimit ||
        msg.includes("503") ||
        msg.includes("500") ||
        msg.includes("UNAVAILABLE");
      if (!isTransient || attempt === maxRetries) {
        throw err;
      }
      const delayMs = isRateLimit ? 1100 * (attempt + 1) : 450 * (attempt + 1);
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
  throw lastErr;
}

async function generateStructuredWithFallback(params: {
  contents: string;
  config: Record<string, unknown>;
}) {
  try {
    return await withRetry(() =>
      ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: params.contents,
        config: params.config,
      })
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const shouldFallback =
      msg.includes("429") ||
      msg.includes("RESOURCE_EXHAUSTED") ||
      msg.includes("503") ||
      msg.includes("UNAVAILABLE");
    if (!shouldFallback) throw err;

    const { thinkingConfig: _omitThinking, ...liteConfig } = params.config;
    return await withRetry(() =>
      ai.models.generateContent({
        model: "gemini-3.1-flash-lite",
        contents: params.contents,
        config: liteConfig,
      })
    );
  }
}

function formatApiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  console.error("[FluentCraft API Error]", raw);
  if (!process.env.GEMINI_API_KEY) {
    return {
      status: 503,
      message:
        "Clé API Gemini absente. Configurez GEMINI_API_KEY dans le panneau Settings > Secrets.",
    };
  }
  if (raw.includes("429") || raw.includes("RESOURCE_EXHAUSTED")) {
    return {
      status: 429,
      message:
        "Limite de requêtes atteinte temporairement. Réessayez dans quelques secondes.",
    };
  }
  if (raw.includes("403") || raw.includes("PERMISSION_DENIED") || raw.includes("API_KEY_INVALID")) {
    return {
      status: 403,
      message:
        "Accès API refusé. Vérifiez votre clé dans le panneau Settings > Secrets.",
    };
  }
  return {
    status: 500,
    message: "Le service IA n'a pas pu répondre pour le moment. Réessayez.",
  };
}

function shuffleServerArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "8mb" }));

  // Health check
  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, hasKey: Boolean(process.env.GEMINI_API_KEY) });
  });

  // Text-to-Speech via gemini-3.8-flash-lite-tts (returns WAV base64)
  app.post("/api/tts", async (req, res) => {
    try {
      const text = typeof req.body?.text === "string" ? req.body.text.trim() : "";
      const lang = resolveTargetLang(req.body?.lang);
      const langMeta = getLangMeta(lang);
      const style =
        typeof req.body?.style === "string" && req.body.style.trim()
          ? req.body.style.trim().slice(0, 120)
          : langMeta.teacherStyle;
      const requestedVoice = typeof req.body?.voiceName === "string" ? req.body.voiceName : "Kore";
      const voiceName = ALLOWED_VOICES.has(requestedVoice) ? requestedVoice : "Kore";

      if (!text || text.length > 600) {
        res.status(400).json({ error: "Le texte à prononcer doit contenir entre 1 et 600 caractères." });
        return;
      }

      const cacheKey = `${lang}::${voiceName}::${style}::${text}`;
      const cached = ttsCache.get(cacheKey);
      if (cached) {
        res.json({ audioBase64: cached, mimeType: "audio/wav" });
        return;
      }

      if (!process.env.GEMINI_API_KEY || Date.now() < ttsQuotaBlockedUntil) {
        res.json({ useBrowserFallback: true, reason: "quota" });
        return;
      }

      const synthesizeWithModel = (model: string) =>
        withRetry(() =>
          ttsAi.models.generateContent({
            model,
            contents: [
              {
                role: "user",
                parts: [
                  {
                    text,
                    speechMetadata: { style },
                  },
                ],
              },
            ],
            config: {
              responseModalities: ["AUDIO"],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName },
                },
              },
            },
          })
        );

      let response;
      try {
        response = await synthesizeWithModel("gemini-3.8-flash-lite-tts");
      } catch (primaryErr) {
        const primaryMsg = primaryErr instanceof Error ? primaryErr.message : String(primaryErr);
        if (!isQuotaOrRateError(primaryMsg)) {
          throw primaryErr;
        }
        try {
          response = await synthesizeWithModel("gemini-3.8-flash-tts");
        } catch (fallbackErr) {
          const fallbackMsg = fallbackErr instanceof Error ? fallbackErr.message : String(fallbackErr);
          if (isQuotaOrRateError(fallbackMsg)) {
            ttsQuotaBlockedUntil = Date.now() + (isDailyQuotaError(fallbackMsg) ? 60 * 60 * 1000 : 10 * 60 * 1000);
            console.warn("[FluentCraft TTS] Quota atteint, bascule vers la synthèse vocale du navigateur.");
            res.json({ useBrowserFallback: true, reason: "quota" });
            return;
          }
          throw fallbackErr;
        }
      }

      const parts = response.candidates?.[0]?.content?.parts ?? [];
      const base64Audio = parts.find((p) => p.inlineData?.data)?.inlineData?.data;

      if (!base64Audio) {
        res.json({ useBrowserFallback: true, reason: "empty" });
        return;
      }

      if (ttsCache.size >= MAX_TTS_CACHE) {
        const oldestKey = ttsCache.keys().next().value;
        if (oldestKey) ttsCache.delete(oldestKey);
      }
      ttsCache.set(cacheKey, base64Audio);

      res.json({ audioBase64: base64Audio, mimeType: "audio/wav" });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (isQuotaOrRateError(msg)) {
        ttsQuotaBlockedUntil = Date.now() + 15 * 60 * 1000;
      }
      console.warn("[FluentCraft TTS Fallback]", msg.slice(0, 180));
      res.json({ useBrowserFallback: true, reason: "fallback" });
    }
  });

  // Audio Transcription via gemini-3.5-transcribe
  app.post("/api/transcribe", async (req, res) => {
    try {
      const audioBase64 = typeof req.body?.audioBase64 === "string" ? req.body.audioBase64 : "";
      const rawMime = typeof req.body?.mimeType === "string" ? req.body.mimeType.split(";")[0].trim() : "audio/webm";
      const mimeType = ALLOWED_AUDIO_MIMES.has(rawMime) ? rawMime : "audio/webm";
      const rawHint = typeof req.body?.langHint === "string" ? req.body.langHint.toLowerCase() : "";
      const hintLine =
        rawHint === "it"
          ? " The speaker is likely speaking Italian."
          : rawHint === "en"
          ? " The speaker is likely speaking English."
          : rawHint === "fr"
          ? " The speaker is likely speaking French."
          : "";

      if (!audioBase64 || audioBase64.length > 7_000_000) {
        res.status(400).json({ error: "Enregistrement audio invalide ou trop volumineux." });
        return;
      }

      const response = await withRetry(() =>
        ai.models.generateContent({
          model: "gemini-3.5-transcribe",
          contents: {
            parts: [
              { inlineData: { mimeType, data: audioBase64 } },
              {
                text: `Transcribe the spoken audio accurately verbatim.${hintLine} Return only the transcribed words without commentary.`,
              },
            ],
          },
        })
      );

      res.json({ transcript: (response.text ?? "").trim() });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Generate Fresh Multi-Level Exercises via gemini-4-hydrogen (QCM, fill, scramble)
  app.post("/api/generate-exercises", async (req, res) => {
    try {
      const targetLang = resolveTargetLang(req.body?.targetLang);
      const langMeta = getLangMeta(targetLang);
      const rawLevel = typeof req.body?.level === "string" ? req.body.level.toUpperCase() : "A2";
      const level = ALLOWED_LEVELS.has(rawLevel) ? rawLevel : "A2";
      const topic =
        typeof req.body?.topic === "string" && req.body.topic.trim()
          ? req.body.topic.trim().slice(0, 140)
          : "Temps verbaux, connecteurs et phrases";
      const count = Math.min(Math.max(Number(req.body?.count) || 5, 3), 8);

      const response = await generateStructuredWithFallback({
        contents: `Génère ${count} exercices de langue ${langMeta.adjFr} (${langMeta.nameFr}) variés pour un apprenant francophone de niveau CECR ${level} sur le thème : "${topic}".
Points prioritaires pour le ${langMeta.nameFr} : ${langMeta.grammarNotes}
Varie les formats en incluant OBLIGATOIREMENT des QCM ("qcm") ET au moins un exercice de remise en ordre de mots ("scramble") et un texte à trous ("fill") :
- Pour mode "qcm" : 4 choix plausibles dans "options" (mets toujours des distracteurs intelligents pour que la bonne réponse ne soit pas évidente).
- Pour mode "fill" : phrase en ${langMeta.nameFr} avec "___" dans "promptEn", "options" vide [], bonne réponse dans "answer", variantes acceptées dans "acceptedVariants".
- Pour mode "scramble" : "promptEn" contient la phrase en français à construire en ${langMeta.nameFr}, "options" contient les mots en ${langMeta.nameFr} de la phrase (plus 1 mot intrus optionnel) dans un ordre mélangé, "answer" contient la phrase exacte en ${langMeta.nameFr}, "fullSentenceEn" identique à "answer".

Pour chaque exercice :
- "category" : libellé court en français (ex: 'Connecteurs', 'Quantificateurs', 'Phrases interrogatives', 'Phrases complexes', 'Temps verbaux', 'Mots en désordre').
- "contextFr" : consigne ou contexte court en français.
- "hint" : indice court (verbe, règle ou mot-clé).
- "explanationFr" : explication claire en français.
- "fullSentenceEn" : phrase complète et correcte en ${langMeta.nameFr} pour l'écoute audio.`,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            systemInstruction:
              `Tu es un professeur de langue ${langMeta.adjFr} expert pour francophones. Couvre avec précision temps verbaux, connecteurs, quantificateurs, phrases affirmatives, négatives, interrogatives et complexes.`,
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  mode: { type: Type.STRING, description: "'qcm', 'fill', or 'scramble'" },
                  category: { type: Type.STRING },
                  contextFr: { type: Type.STRING },
                  promptEn: { type: Type.STRING },
                  hint: { type: Type.STRING },
                  options: { type: Type.ARRAY, items: { type: Type.STRING } },
                  answer: { type: Type.STRING },
                  acceptedVariants: { type: Type.ARRAY, items: { type: Type.STRING } },
                  explanationFr: { type: Type.STRING },
                  fullSentenceEn: { type: Type.STRING },
                },
                required: [
                  "mode",
                  "category",
                  "contextFr",
                  "promptEn",
                  "hint",
                  "options",
                  "answer",
                  "acceptedVariants",
                  "explanationFr",
                  "fullSentenceEn",
                ],
              },
            },
          },
        });

      const parsed = JSON.parse((response.text ?? "[]").trim());
      const exercises = Array.isArray(parsed)
        ? parsed
            .filter((ex) => ex && typeof ex.promptEn === "string" && typeof ex.answer === "string")
            .map((ex) => {
              const mode =
                ex.mode === "fill" ? "fill" : ex.mode === "scramble" ? "scramble" : "qcm";
              const answer = String(ex.answer).trim();
              let options: string[] = Array.isArray(ex.options)
                ? ex.options.map((o: unknown) => String(o).trim()).filter(Boolean)
                : [];

              if (mode === "qcm") {
                const unique = Array.from(new Set(options));
                if (!unique.includes(answer) && answer) {
                  if (unique.length >= 4) unique[unique.length - 1] = answer;
                  else unique.push(answer);
                }
                options = shuffleServerArray(unique);
              } else if (mode === "scramble") {
                const answerWords = answer.split(/\s+/).filter(Boolean);
                if (options.length < answerWords.length) {
                  options = [...answerWords];
                }
                options = shuffleServerArray(options);
              } else {
                options = [];
              }

              const acceptedVariants = Array.isArray(ex.acceptedVariants)
                ? Array.from(
                    new Set([
                      answer,
                      ...ex.acceptedVariants.map((v: unknown) => String(v).trim()).filter(Boolean),
                    ])
                  )
                : [answer];

              return {
                mode,
                category: String(ex.category || "Grammaire").trim(),
                contextFr: String(ex.contextFr || "").trim(),
                promptEn: String(ex.promptEn).trim(),
                hint: String(ex.hint || "").trim(),
                options,
                answer,
                acceptedVariants,
                explanationFr: String(ex.explanationFr || "").trim(),
                fullSentenceEn: String(ex.fullSentenceEn || answer).trim(),
              };
            })
        : [];
      res.json({ level, topic, exercises });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Generate Fresh Translation Game Rounds via gemini-4-hydrogen
  app.post("/api/generate-translations", async (req, res) => {
    try {
      const targetLang = resolveTargetLang(req.body?.targetLang);
      const langMeta = getLangMeta(targetLang);
      const rawLevel = typeof req.body?.level === "string" ? req.body.level.toUpperCase() : "A2";
      const level = ALLOWED_LEVELS.has(rawLevel) ? rawLevel : "A2";
      const topic =
        typeof req.body?.topic === "string" && req.body.topic.trim()
          ? req.body.topic.trim().slice(0, 120)
          : "Mélange complet (temps, connecteurs, quantificateurs, phrases complexes)";
      const count = Math.min(Math.max(Number(req.body?.count) || 6, 3), 8);

      const dirToTarget = targetLang === "it" ? "fr-to-it" : "fr-to-en";
      const dirToFr = targetLang === "it" ? "it-to-fr" : "en-to-fr";

      const response = await generateStructuredWithFallback({
        contents: `Génère ${count} défis de jeu de traduction Français <-> ${langMeta.nameFr} de niveau ${level} sur : "${topic}".
Spécificités du ${langMeta.nameFr} à travailler : ${langMeta.grammarNotes}
Pour chaque défi :
- "direction": alterne "${dirToTarget}" et "${dirToFr}"
- "grammarFocus": le point travaillé en français
- "sourceFr": la phrase naturelle en français
- "sourceEn": la phrase naturelle en ${langMeta.nameFr}
- "distractorWords": 2 mots pièges (en ${langMeta.nameFr} si "${dirToTarget}", en français si "${dirToFr}") pour corser l'assemblage des mots en désordre
- "hintFr": petit indice grammatical en français.`,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  direction: { type: Type.STRING, description: `'${dirToTarget}' or '${dirToFr}'` },
                  grammarFocus: { type: Type.STRING },
                  sourceFr: { type: Type.STRING },
                  sourceEn: { type: Type.STRING },
                  distractorWords: { type: Type.ARRAY, items: { type: Type.STRING } },
                  hintFr: { type: Type.STRING },
                },
                required: [
                  "direction",
                  "grammarFocus",
                  "sourceFr",
                  "sourceEn",
                  "distractorWords",
                  "hintFr",
                ],
              },
            },
          },
        });

      const parsed = JSON.parse((response.text ?? "[]").trim());
      const challenges = Array.isArray(parsed)
        ? parsed
            .filter((c) => c && typeof c.sourceFr === "string" && typeof c.sourceEn === "string")
            .map((c) => {
              const isToFr = c.direction === "en-to-fr" || c.direction === "it-to-fr";
              return {
                direction: isToFr ? dirToFr : dirToTarget,
                grammarFocus: String(c.grammarFocus || "Traduction").trim(),
                sourceFr: String(c.sourceFr).trim(),
                sourceEn: String(c.sourceEn).trim(),
                distractorWords: Array.isArray(c.distractorWords)
                  ? c.distractorWords.map((w: unknown) => String(w).trim()).filter(Boolean).slice(0, 3)
                  : [],
                hintFr: String(c.hintFr || "").trim(),
              };
            })
        : [];
      res.json({ level, topic, challenges });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Generate 2-step "Quel temps & quel outil utiliser ?" Thinking Challenges
  app.post("/api/generate-decision-challenges", async (req, res) => {
    try {
      const targetLang = resolveTargetLang(req.body?.targetLang);
      const langMeta = getLangMeta(targetLang);
      const rawLevel = typeof req.body?.level === "string" ? req.body.level.toUpperCase() : "B1";
      const level = ALLOWED_LEVELS.has(rawLevel) ? rawLevel : "B1";
      const focus =
        typeof req.body?.focus === "string" && req.body.focus.trim()
          ? req.body.focus.trim().slice(0, 120)
          : "Temps verbaux, connecteurs, quantificateurs et types de phrases";
      const count = Math.min(Math.max(Number(req.body?.count) || 5, 3), 8);

      const response = await generateStructuredWithFallback({
        contents: `Génère ${count} défis en 2 étapes pour apprendre à RÉFLÉCHIR au bon temps verbal et au bon outil grammatical en ${langMeta.nameFr} (niveau CECR ${level}, thème : "${focus}").
Règles à tester : ${langMeta.grammarNotes}
Pour chaque défi :
- "focus" : catégorie courte ('Choix du temps', 'Connecteurs', 'Quantificateurs', 'Négation & Questions', ou 'Phrases complexes')
- "situationFr" : situation concrète + phrase en français à exprimer en ${langMeta.nameFr}
- "tenseQuestionFr" : question courte demandant quel temps ou mode utiliser
- "tenseOptions" : 4 noms de temps ou structures possibles
- "correctTense" : la bonne réponse exacte présente dans tenseOptions
- "toolQuestionFr" : question courte demandant quel mot/connecteur/quantificateur/auxiliaire utiliser
- "toolOptions" : 4 options proches dont 3 pièges
- "correctTool" : la bonne réponse exacte présente dans toolOptions
- "whyFr" : explication claire en français expliquant POURQUOI ce temps et cet outil s'imposent ici
- "targetEn" : la phrase complète correspondante en ${langMeta.nameFr}
- "distractorWords" : 2 ou 3 mots pièges en ${langMeta.nameFr} à mêler aux blocs de la phrase.`,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  focus: { type: Type.STRING },
                  situationFr: { type: Type.STRING },
                  tenseQuestionFr: { type: Type.STRING },
                  tenseOptions: { type: Type.ARRAY, items: { type: Type.STRING } },
                  correctTense: { type: Type.STRING },
                  toolQuestionFr: { type: Type.STRING },
                  toolOptions: { type: Type.ARRAY, items: { type: Type.STRING } },
                  correctTool: { type: Type.STRING },
                  whyFr: { type: Type.STRING },
                  targetEn: { type: Type.STRING },
                  distractorWords: { type: Type.ARRAY, items: { type: Type.STRING } },
                },
                required: [
                  "focus",
                  "situationFr",
                  "tenseQuestionFr",
                  "tenseOptions",
                  "correctTense",
                  "toolQuestionFr",
                  "toolOptions",
                  "correctTool",
                  "whyFr",
                  "targetEn",
                  "distractorWords",
                ],
              },
            },
          },
        });

      const parsed = JSON.parse((response.text ?? "[]").trim());
      const challenges = Array.isArray(parsed)
        ? parsed
            .filter((c) => c && typeof c.situationFr === "string" && typeof c.targetEn === "string")
            .map((c) => {
              const correctTense = String(c.correctTense || "").trim();
              const rawTenses = Array.isArray(c.tenseOptions)
                ? Array.from(new Set(c.tenseOptions.map((o: unknown) => String(o).trim()).filter(Boolean)))
                : [];
              if (correctTense && !rawTenses.includes(correctTense)) {
                if (rawTenses.length >= 4) rawTenses[rawTenses.length - 1] = correctTense;
                else rawTenses.push(correctTense);
              }

              const correctTool = String(c.correctTool || "").trim();
              const rawTools = Array.isArray(c.toolOptions)
                ? Array.from(new Set(c.toolOptions.map((o: unknown) => String(o).trim()).filter(Boolean)))
                : [];
              if (correctTool && !rawTools.includes(correctTool)) {
                if (rawTools.length >= 4) rawTools[rawTools.length - 1] = correctTool;
                else rawTools.push(correctTool);
              }

              return {
                focus: String(c.focus || "Choix du temps").trim(),
                situationFr: String(c.situationFr).trim(),
                tenseQuestionFr: String(c.tenseQuestionFr || "Quel temps utiliser ?").trim(),
                tenseOptions: shuffleServerArray(rawTenses),
                correctTense,
                toolQuestionFr: String(c.toolQuestionFr || "Quel outil utiliser ?").trim(),
                toolOptions: shuffleServerArray(rawTools),
                correctTool,
                whyFr: String(c.whyFr || "").trim(),
                targetEn: String(c.targetEn).trim(),
                distractorWords: Array.isArray(c.distractorWords)
                  ? c.distractorWords.map((w: unknown) => String(w).trim()).filter(Boolean).slice(0, 3)
                  : [],
              };
            })
        : [];
      res.json({ level, focus, challenges });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Evaluate User Translation (written or spoken) via gemini-4-hydrogen
  app.post("/api/evaluate-translation", async (req, res) => {
    try {
      const targetLang = resolveTargetLang(req.body?.targetLang);
      const langMeta = getLangMeta(targetLang);
      const sourceText = typeof req.body?.sourceText === "string" ? req.body.sourceText.trim().slice(0, 400) : "";
      const referenceTranslation =
        typeof req.body?.referenceTranslation === "string"
          ? req.body.referenceTranslation.trim().slice(0, 400)
          : "";
      const userTranslation =
        typeof req.body?.userTranslation === "string"
          ? req.body.userTranslation.trim().slice(0, 400)
          : "";
      const isToFr = req.body?.direction === "en-to-fr" || req.body?.direction === "it-to-fr";
      const direction = isToFr ? `${targetLang}-to-fr` : `fr-to-${targetLang}`;
      const rawLevel = typeof req.body?.level === "string" ? req.body.level.toUpperCase() : "B1";
      const level = ALLOWED_LEVELS.has(rawLevel) ? rawLevel : "B1";

      if (!sourceText || !userTranslation) {
        res.status(400).json({ error: "Phrase source ou traduction manquante." });
        return;
      }

      const targetLangLabel = isToFr ? "français" : langMeta.nameFr;

      const response = await generateStructuredWithFallback({
        contents: `Jeu de traduction (${direction}, niveau ${level}).
Phrase à traduire : "${sourceText}"
Traduction de référence : "${referenceTranslation}"
Proposition du joueur (en ${targetLangLabel}) : "${userTranslation}"

Évalue avec bienveillance et précision :
- "isCorrect" : true si le sens, la grammaire (temps, accords, négation, connecteurs, quantificateurs) et l'ordre des mots sont justes, même avec des synonymes ou élisions/contractions valides.
- "score" : note de 0 à 100.
- "bestTranslation" : la meilleure traduction naturelle en ${targetLangLabel}.
- "alternativeTranslations" : 2 autres façons naturelles de traduire.
- "feedbackFr" : explication courte en français (ce qui est réussi, ou l'erreur précise sur le temps, l'accord, le connecteur ou la structure).`,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                isCorrect: { type: Type.BOOLEAN },
                score: { type: Type.INTEGER },
                bestTranslation: { type: Type.STRING },
                alternativeTranslations: { type: Type.ARRAY, items: { type: Type.STRING } },
                feedbackFr: { type: Type.STRING },
              },
              required: [
                "isCorrect",
                "score",
                "bestTranslation",
                "alternativeTranslations",
                "feedbackFr",
              ],
            },
          },
        });

      const data = JSON.parse((response.text ?? "{}").trim());
      res.json({
        isCorrect: Boolean(data?.isCorrect),
        score: Math.min(100, Math.max(0, Number(data?.score) || 0)),
        bestTranslation: String(data?.bestTranslation || referenceTranslation).trim(),
        alternativeTranslations: Array.isArray(data?.alternativeTranslations)
          ? data.alternativeTranslations.map((s: unknown) => String(s).trim()).filter(Boolean)
          : [],
        feedbackFr: String(data?.feedbackFr || "").trim(),
      });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Word & Nuance Explorer via gemini-4-hydrogen
  app.post("/api/word-explorer", async (req, res) => {
    try {
      const targetLang = resolveTargetLang(req.body?.targetLang);
      const langMeta = getLangMeta(targetLang);
      const query = typeof req.body?.query === "string" ? req.body.query.trim() : "";
      const rawLevel = typeof req.body?.level === "string" ? req.body.level.toUpperCase() : "B1";
      const level = ALLOWED_LEVELS.has(rawLevel) ? rawLevel : "B1";

      if (!query || query.length > 100) {
        res.status(400).json({ error: "Entrez un mot ou une expression (100 caractères max)." });
        return;
      }

      const response = await generateStructuredWithFallback({
        contents: `Analyse le mot ou l'expression "${query}" (en ${langMeta.nameFr} ou traduit depuis le français vers l'${langMeta.nameFr}) pour un apprenant francophone de niveau ${level}.
Donne le mot principal en ${langMeta.nameFr}, sa transcription phonétique IPA simple, sa nature grammaticale en français, ses sens exacts en français, les nuances ou pièges/faux-amis fréquents pour un francophone, 3 synonymes ou alternatives rapides avec leur nuance, et 3 exemples réalistes en ${langMeta.nameFr} (dans le champ "en") avec traduction française (dans le champ "fr").`,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                word: { type: Type.STRING },
                phonetic: { type: Type.STRING },
                partOfSpeech: { type: Type.STRING },
                frenchMeaning: { type: Type.STRING },
                nuanceNote: { type: Type.STRING },
                synonyms: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      word: { type: Type.STRING },
                      nuance: { type: Type.STRING },
                    },
                    required: ["word", "nuance"],
                  },
                },
                examples: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      en: { type: Type.STRING },
                      fr: { type: Type.STRING },
                    },
                    required: ["en", "fr"],
                  },
                },
              },
              required: [
                "word",
                "phonetic",
                "partOfSpeech",
                "frenchMeaning",
                "nuanceNote",
                "synonyms",
                "examples",
              ],
            },
          },
        });

      const data = JSON.parse((response.text ?? "{}").trim());
      res.json({
        word: String(data?.word || query).trim(),
        phonetic: String(data?.phonetic || "").trim(),
        partOfSpeech: String(data?.partOfSpeech || "").trim(),
        frenchMeaning: String(data?.frenchMeaning || "").trim(),
        nuanceNote: String(data?.nuanceNote || "").trim(),
        synonyms: Array.isArray(data?.synonyms) ? data.synonyms : [],
        examples: Array.isArray(data?.examples) ? data.examples : [],
      });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Rapid Reply Evaluator via gemini-4-hydrogen
  app.post("/api/evaluate-reply", async (req, res) => {
    try {
      const targetLang = resolveTargetLang(req.body?.targetLang);
      const langMeta = getLangMeta(targetLang);
      const scenario = typeof req.body?.scenario === "string" ? req.body.scenario.slice(0, 200) : "";
      const promptEnglish = typeof req.body?.promptEnglish === "string" ? req.body.promptEnglish.slice(0, 400) : "";
      const userReply = typeof req.body?.userReply === "string" ? req.body.userReply.trim().slice(0, 400) : "";
      const rawLevel = typeof req.body?.level === "string" ? req.body.level.toUpperCase() : "B1";
      const level = ALLOWED_LEVELS.has(rawLevel) ? rawLevel : "B1";

      if (!userReply || !promptEnglish) {
        res.status(400).json({ error: "Réponse ou message manquant." });
        return;
      }

      const response = await generateStructuredWithFallback({
        contents: `Contexte (${scenario}) - Langue cible : ${langMeta.nameFr} - Niveau ${level}.
Message reçu en ${langMeta.nameFr} : "${promptEnglish}"
Réponse rapide de l'apprenant : "${userReply}"

Évalue la réponse en français :
1. Est-elle compréhensible et naturelle en ${langMeta.nameFr} ? ("isNatural")
2. Score de naturel et justesse grammaticale sur 100 ("score")
3. Version corrigée ou plus fluide en ${langMeta.nameFr} ("correctedReply")
4. Feedback court en français sur le temps verbal, le vocabulaire et la rapidité ("feedbackFrench")
5. Propose 3 réponses rapides prêtes à envoyer/dire en ${langMeta.nameFr} (champ "english" = phrase en ${langMeta.nameFr}, champ "french" = traduction française) : une courte & naturelle, une polie / pro, une décontractée.`,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                isNatural: { type: Type.BOOLEAN },
                score: { type: Type.INTEGER },
                correctedReply: { type: Type.STRING },
                feedbackFrench: { type: Type.STRING },
                fastAlternatives: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      label: { type: Type.STRING },
                      english: { type: Type.STRING },
                      french: { type: Type.STRING },
                    },
                    required: ["label", "english", "french"],
                  },
                },
              },
              required: [
                "isNatural",
                "score",
                "correctedReply",
                "feedbackFrench",
                "fastAlternatives",
              ],
            },
          },
        });

      const data = JSON.parse((response.text ?? "{}").trim());
      res.json({
        isNatural: Boolean(data?.isNatural),
        score: Math.min(100, Math.max(0, Number(data?.score) || 0)),
        correctedReply: String(data?.correctedReply || userReply).trim(),
        feedbackFrench: String(data?.feedbackFrench || "").trim(),
        fastAlternatives: Array.isArray(data?.fastAlternatives) ? data.fastAlternatives : [],
      });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  const server = http.createServer(app);

  // Vite dev middleware or production static build
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server },
        hmr: false,
      },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  // WebSocket bridge for Gemini Live API (/live) — noServer avoids breaking Vite's upgrade listener
  const wss = new WebSocketServer({ noServer: true });

  server.on("upgrade", (request, socket, head) => {
    const pathname = new URL(request.url || "/", `http://localhost:${PORT}`).pathname;
    if (pathname === "/live") {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit("connection", ws, request);
      });
    }
  });

  wss.on("connection", async (clientWs, req) => {
    const url = new URL(req.url || "/live", `http://localhost:${PORT}`);
    const rawLang = (url.searchParams.get("lang") || "en").toLowerCase();
    const targetLang = ALLOWED_LANGS.has(rawLang) ? (rawLang as "en" | "it") : "en";
    const rawLevel = (url.searchParams.get("level") || "B1").toUpperCase();
    const level = ALLOWED_LEVELS.has(rawLevel) ? rawLevel : "B1";
    const scenarioMap =
      targetLang === "it" ? SCENARIO_INSTRUCTIONS_IT : SCENARIO_INSTRUCTIONS_EN;
    const rawScenario = url.searchParams.get("scenario") || "free";
    const scenarioKey = Object.prototype.hasOwnProperty.call(scenarioMap, rawScenario)
      ? rawScenario
      : "free";
    const rawVoice = url.searchParams.get("voice") || "Zephyr";
    const voiceName = ALLOWED_VOICES.has(rawVoice) ? rawVoice : "Zephyr";

    const systemInstruction =
      targetLang === "it"
        ? `You are FluentCraft, a warm, natural-sounding Italian speaking coach for a French-speaking learner at CEFR level ${level}.
Scenario focus: ${scenarioMap[scenarioKey]}
Rules:
- Speak primarily in clear, natural Italian adapted to level ${level} (slower and simpler for A1/A2, richer and using congiuntivo/idioms for B2/C1).
- Keep your spoken replies concise (1 to 3 sentences) so the conversation feels brisk and responsive.
- If the learner makes an important mistake (passato prossimo vs imperfetto, essere vs avere, double negation, preposition a/in/da, or faux-ami French/Italian), briefly give a helpful tip in French, then continue naturally in Italian.
- Start immediately by greeting the learner warmly in Italian according to the chosen scenario and asking an easy opening question.`
        : `You are FluentCraft, an encouraging, natural-sounding English speaking coach for a French-speaking learner at CEFR level ${level}.
Scenario focus: ${scenarioMap[scenarioKey]}
Rules:
- Speak primarily in clear, natural English adapted to level ${level} (slower and simpler for A1/A2, more idiomatic for B2/C1).
- Keep your spoken replies concise (1 to 3 sentences) so the conversation feels brisk and responsive.
- If the learner makes an important verb tense, connector, quantifier, or negation mistake, briefly give a helpful tip or translation in French, then continue naturally in English.
- Start immediately by greeting the learner warmly in English according to the chosen scenario and asking an easy opening question.`;

    let session: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;
    let isClosed = false;

    try {
      session = await liveAi.live.connect({
        model: "gemini-4-live",
        config: {
          responseModalities: [Modality.AUDIO],
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName },
            },
          },
          systemInstruction,
        },
        callbacks: {
          onopen: () => {
            if (!isClosed && clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(JSON.stringify({ status: "connected" }));
            }
          },
          onmessage: (message: LiveServerMessage) => {
            if (isClosed || clientWs.readyState !== WebSocket.OPEN) return;
            const content = message.serverContent;
            if (content?.inputTranscription?.text) {
              clientWs.send(
                JSON.stringify({ inputTranscript: content.inputTranscription.text })
              );
            }
            if (content?.outputTranscription?.text) {
              clientWs.send(
                JSON.stringify({ outputTranscript: content.outputTranscription.text })
              );
            }
            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                clientWs.send(JSON.stringify({ audio: part.inlineData.data }));
              }
            }
            if (content?.interrupted) {
              clientWs.send(JSON.stringify({ interrupted: true }));
            }
            if (content?.turnComplete) {
              clientWs.send(JSON.stringify({ turnComplete: true }));
            }
          },
          onerror: (e: unknown) => {
            if (!isClosed && clientWs.readyState === WebSocket.OPEN) {
              const msg = e instanceof Error ? e.message : "Erreur de connexion vocale.";
              clientWs.send(JSON.stringify({ error: msg }));
            }
          },
          onclose: () => {
            if (!isClosed && clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(JSON.stringify({ status: "closed" }));
              clientWs.close();
            }
          },
        },
      });

      if (!isClosed && session) {
        session.sendRealtimeInput({
          text:
            targetLang === "it"
              ? `Ciao! Iniziamo la nostra sessione di conversazione in italiano (${scenarioKey}) al livello ${level}. Salutami e fammi la prima domanda.`
              : `Hello! Let's start our ${scenarioKey} English practice session at level ${level}. Please greet me and ask the first question.`,
        });
      }
    } catch (err) {
      const formatted = formatApiError(err);
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify({ error: formatted.message }));
        clientWs.close();
      }
      return;
    }

    clientWs.on("message", (raw) => {
      if (isClosed || !session) return;
      try {
        const msg = JSON.parse(raw.toString());
        if (typeof msg.audio === "string" && msg.audio.length > 0) {
          session.sendRealtimeInput({
            audio: { data: msg.audio, mimeType: "audio/pcm;rate=16000" },
          });
        } else if (typeof msg.text === "string" && msg.text.trim().length > 0) {
          session.sendRealtimeInput({
            text: msg.text.trim().slice(0, 500),
          });
        }
      } catch {
        // Ignore malformed client frames
      }
    });

    clientWs.on("close", () => {
      isClosed = true;
      try {
        session?.close();
      } catch {
        // Ignore close error
      }
    });
  });

  server.listen(PORT, "0.0.0.0", () => {
    console.log(`FluentCraft server listening on http://localhost:${PORT}`);
  });
}

startServer();
