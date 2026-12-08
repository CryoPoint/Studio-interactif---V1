# FluentCraft

Studio interactif d'apprentissage de l'**anglais** et de l'**italien** (niveaux **A1 à C1**) conçu pour les francophones : cours structurés avec ligne du temps, exercices variés, jeux de traduction et pratique orale en temps réel.

## Aperçu

### Grammaire, temps verbaux & ligne du temps (Anglais)
![Grammaire et temps verbaux en anglais](docs/screenshots/grammaire-temps.png)

### Exercices multi-niveaux (A1–C1)
![Exercices progressifs multi-niveaux](docs/screenshots/exercices.png)

### Jeux de traduction & Défi Temps & Outils
![Jeu de traduction avec blocs de mots](docs/screenshots/jeux-traduction.png)

### Sens des mots, nuances & faux amis
![Vocabulaire et faux amis](docs/screenshots/vocabulaire.png)

### Parcours Italien intégré
![Parcours italien grammaire et temps](docs/screenshots/italien.png)

### Coach vocal en direct (écouter & parler)
![Coach vocal en temps réel](docs/screenshots/coach-vocal.png)

## Fonctionnalités

- **Parcours bilingue (Anglais & Italien)** avec bascule instantanée dans la barre supérieure :
  - **Grammaire & Temps** : explication des temps avec ligne du temps visuelle, quand les utiliser, pièges pour francophones, connecteurs logiques, quantificateurs, formes affirmatives/négatives/interrogatives, phrases complexes et verbes irréguliers.
  - **Exercices (A1–C1)** : QCM à choix mélangés, texte à trous, remise en ordre de mots, dictée/écoute audio et génération de séries sur mesure.
  - **Jeux & Traduction** : traduction bidirectionnelle par blocs de mots en désordre ou saisie/voix libre, ainsi que le mode *Défi Temps & Outils* pour choisir le bon temps ou connecteur selon le contexte.
  - **Sens des mots** : cartes mémoire interactives avec phonétique, faux amis, quiz rapide et explorateur contextuel.
  - **Réponse rapide** : entraînement chronométré aux réflexes du quotidien avec correction instantanée.
  - **Coach vocal en direct** : conversation bidirectionnelle temps réel par micro avec transcription et retour pédagogique.
- **Audio résilient** : synthèse vocale serveur avec bascule transparente sur la synthèse vocale du navigateur (`Web Speech API`) en cas de quota atteint ou hors ligne.

## Prérequis

- **Node.js** 20+
- Une clé API **Gemini** (`GEMINI_API_KEY`) pour les fonctionnalités IA (génération d'exercices, corrections, TTS serveur et conversation vocale).

## Installation locale

```bash
npm install
cp .env.example .env
```

Renseignez ensuite votre clé dans `.env` (ce fichier est ignoré par Git) :

```env
GEMINI_API_KEY="votre_cle_api_gemini"
```

## Scripts disponibles

- `npm run dev` — Démarre le serveur Express + Vite en développement sur le port `3000`.
- `npm run lint` — Vérifie le typage TypeScript (`tsc --noEmit`).
- `npm run build` — Compile l'application frontend dans `dist/`.
- `npm start` — Lance le serveur en mode production (`NODE_ENV=production tsx server.ts`).
- `npm run clean` — Supprime les artefacts de build (`dist/` et `server.js`).

## Structure du projet

```text
├── docs/screenshots/          # Captures d'écran de l'application
├── server.ts                  # Serveur Express, API Gemini et proxy WebSocket vocal
├── src/
│   ├── App.tsx                # Application principale et navigation par modules
│   ├── components/            # Composants UI par atelier (Grammaire, Jeux, Voix, etc.)
│   ├── data/                  # Programmes structurés EN / IT (A1–C1)
│   └── utils/                 # Utilitaires audio (TTS, PCM 16k/24k)
├── .env.example               # Modèle des variables d'environnement (sans secrets)
└── .gitignore                 # Fichiers exclus du suivi Git
```
