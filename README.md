# OurFreePantry

[![Expo](https://img.shields.io/badge/Expo-54-000020?logo=expo)](https://expo.dev/)
[![React Native](https://img.shields.io/badge/React%20Native-0.81-61dafb?logo=react)](https://reactnative.dev/)
[![Firebase](https://img.shields.io/badge/Firebase-Firestore%20%2B%20Storage-ffca28?logo=firebase)](https://firebase.google.com/)
[![Gemma](https://img.shields.io/badge/Gemma-4%20Good-4285f4)](https://www.kaggle.com/competitions/gemma-4-good-hackathon/)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

OurFreePantry is a mobile-first food access app built for the
[Gemma 4 Good Hackathon](https://www.kaggle.com/competitions/gemma-4-good-hackathon/).
It helps people find nearby free food resources, helps donors route food to pantries that can use it most, and helps communities keep pantry inventory more current through quick photo-based updates.

The project combines community pantry discovery with Gemma-powered assistance. A donor can photograph food, Gemma identifies likely donation categories, and nearby pantries are ranked by a blend of item demand, pantry activity, and distance. People looking for food can search nearby pantry locations, view hours and inventory signals, save favorites, and get directions.

## Project Purpose

Food access is often a local logistics problem. Pantries, free fridges, community kitchens, and mutual aid shelves may have changing hours, changing inventory, and different needs from week to week. At the same time, donors often do not know where a specific bag of food will be most useful.

OurFreePantry is designed around three practical goals:

- Help people quickly find free food resources near them.
- Help donors match food to pantry needs instead of choosing randomly.
- Make pantry data easier to update with photos, lightweight forms, and shared community records.

## Contest Context

This repository is a first draft submission project for the Gemma 4 Good Hackathon. The app explores how Gemma 4 can support public-good workflows by turning photos and natural-language assistance into concrete local actions: identifying donation items, explaining matches, and helping users navigate food access options.

The current implementation supports a hosted Firebase AI Logic path for Gemma 4, a temporary direct Google Generative API rollback path, and a native LiteRT-LM provider path for on-device experimentation.

## Why Gemma 4

Gemma 4 is the right model family for this project because the problem is local, visual, privacy-sensitive, and action-oriented. OurFreePantry does not need a general chatbot bolted onto a pantry directory. It needs a compact assistant that can look at food, produce structured outputs, explain recommendations, and eventually run close to the user even when connectivity is limited.

### Advantages for Food Access

- **Multimodal understanding:** Donation and pantry workflows start with real-world photos. Gemma 4 lets the app reason over food images and convert them into useful categories such as canned goods, grains, protein, produce, snacks, and prepared meals.
- **Structured recommendations:** Pantry routing is more useful when the model output can be turned into reliable app state. The app uses detected categories and item names as inputs to a deterministic ranking algorithm instead of asking users to interpret a free-form answer.
- **Agentic app behavior:** Gemma 4 is useful beyond one response. The assistant can participate in multi-step flows such as identifying items, asking for corrections, explaining the best pantry match, and helping the user move to directions or pantry details.
- **Public-good deployment flexibility:** The same product concept can use hosted Firebase AI Logic during development and larger-scale web demos, then move toward on-device inference where privacy, cost, latency, or offline access matter more.
- **Open model ecosystem:** Gemma 4's support across tools such as Google AI Studio, LiteRT-LM, Ollama, Hugging Face, and other runtimes makes it realistic to prototype quickly and then deploy in the environment that best fits community organizations.

### LiteRT-LM Path

The native mobile path is especially important for this project. With LiteRT-LM, OurFreePantry can move Gemma-powered assistance closer to the people and places using it:

- Pantry photos and donation photos can be processed on-device instead of being sent to a remote service.
- Users can get assistance in low-connectivity environments, including community centers, outdoor pantry shelves, and mobile distribution sites.
- Community deployments can reduce API cost and rate-limit concerns.
- Lower latency makes photo analysis and chat feel like part of the app instead of a remote handoff.
- The same app can support Gemma 4 E2B-style mobile inference while preserving the hosted API path for demos and devices that do not have the native model installed.

This repository already includes an Android `LiteRTLM` native bridge scaffold in [`android/app/src/main/java/com/pikerush/ourfreepantry/litertlm/LiteRTLMModule.kt`](android/app/src/main/java/com/pikerush/ourfreepantry/litertlm/LiteRTLMModule.kt). It loads a `.litertlm` model file, supports text and image inputs, exposes streaming responses, and can choose CPU, GPU, or NPU backends. The default native model target is `gemma-4-E2B-it.litertlm`.

Related Google references:

- [Gemma 4 announcement](https://blog.google/innovation-and-ai/technology/developers-tools/gemma-4/)
- [Gemma 4 on-device and LiteRT-LM announcement](https://developers.googleblog.com/bring-state-of-the-art-agentic-skills-to-the-edge-with-gemma-4/)
- [LiteRT-LM repository](https://github.com/google-ai-edge/LiteRT-LM)

## Main Features

### Donate Food

- Take or upload a food photo before donating.
- Use Gemma-oriented image analysis to detect donation categories and item names.
- Rank nearby pantries by demand match, activity, and proximity.
- Remove incorrectly detected items before using recommendations.
- Open directions for the selected donation destination.

### Find Food

- Browse nearby pantries in list or map views.
- Search pantry names and local resources.
- View pantry details, distance, hours labels, and inventory freshness.
- Save favorite pantries for faster return access.
- Add missing pantry information through the app.

### Pantry Inventory Updates

- Photograph pantry shelves or donation inventory.
- Store photo metadata and inventory records in Firebase.
- Show pantry fullness and recent update signals.
- Support community-maintained records for changing local availability.

### AI Assistant

- Chat interface for food access and pantry-related questions.
- Tool-calling support for app-aware assistant behavior.
- Firebase AI Logic support for web and development builds.
- LiteRT-LM native provider path for on-device Gemma 4 experiments.

## Donation Matching

The donation ranking logic lives in [`algorithm.md`](algorithm.md) and [`src/services/demandMatching.ts`](src/services/demandMatching.ts).

When analyzed donation items are available, each pantry receives an overall score from:

```text
specific demand match * 0.55
+ pantry activity     * 0.25
+ proximity           * 0.20
```

Specific demand considers the detected food category, recognized item names, keyword boosts such as "beans" or "tuna", and a saturation penalty when the pantry already has inventory in that category. If no donation photo is used, the app falls back to a general ranking based on pantry activity and distance.

## Technical Architecture

OurFreePantry is an Expo React Native app using file-based routing through Expo Router. Route files live in `app/`, while application logic, data access, state, services, and UI components live in `src/`.

### Technology Stack

- Expo 54 and React Native 0.81
- Expo Router for navigation
- Firebase Auth, Cloud Firestore, and Cloud Storage
- Zustand for client-side state
- Expo Camera and Image Picker for pantry and donation photos
- React Native Maps on native platforms
- Web-specific map fallback through platform files
- Firebase AI Logic, direct Google rollback, and LiteRT-LM provider paths for Gemma workflows

### Project Structure

```text
app/
  (tabs)/
    donate/        Donation photo capture and pantry recommendations
    discovery/     Pantry search, map/list browsing, and pantry details
    upload/        Pantry inventory photo uploads
    favorites/     Saved pantries
    account/       Account and authentication surface
src/
  components/      Shared UI components
  db/              Firebase data access and local seed/cache helpers
  firebase/        Firebase client setup
  hooks/           Location, pantry, inventory, and photo-analysis hooks
  services/        AI clients, donation matching, directions, mock analysis
  store/           Zustand stores
  types/           Shared TypeScript types
  utils/           Hours, cache status, and directions helpers
scripts/           Pantry import and rollback tools
```

## Setup and Installation

### Prerequisites

- Node.js and npm
- Expo-compatible Android or iOS development environment, or a web browser for web builds
- Firebase project credentials
- Firebase project credentials with Firebase AI Logic enabled for the default hosted Gemma path

### Configure Environment

Copy the example environment file:

```bash
cp .env.example .env.local
```

Fill in the Firebase values and choose the hosted Firebase AI model:

```text
EXPO_PUBLIC_LLM_PROVIDER=firebase
EXPO_PUBLIC_FIREBASE_AI_MODEL=gemma-4-26b-a4b-it

EXPO_PUBLIC_FIREBASE_API_KEY=your_firebase_api_key
EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN=your-project.firebaseapp.com
EXPO_PUBLIC_FIREBASE_PROJECT_ID=your-project-id
EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET=your-project.appspot.com
EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=your_sender_id
EXPO_PUBLIC_FIREBASE_APP_ID=your_firebase_app_id
EXPO_PUBLIC_FIRESTORE_DATABASE_ID=our-free-pantry-database
```

Before public release, configure Firebase App Check for the app's registered web and native clients. The code does not initialize App Check yet; this setup is required to protect Firebase AI Logic usage in production.

The old direct Google Generative Language path is still available temporarily for rollback:

```text
EXPO_PUBLIC_LLM_PROVIDER=google
EXPO_PUBLIC_GOOGLE_GENERATIVE_API_KEY=your_google_ai_studio_api_key
EXPO_PUBLIC_GOOGLE_GENERATIVE_MODEL=gemma-4-26b-a4b-it
```

To experiment with the native LiteRT-LM path instead, set:

```text
EXPO_PUBLIC_LLM_PROVIDER=litert
```

Expo Go does not include the native LiteRT-LM bridge. Use a native development build for that path. The Android bridge currently looks for `gemma-4-E2B-it.litertlm` in one of these locations:

```text
<app files>/models/gemma-4-E2B-it.litertlm
<external app files>/models/gemma-4-E2B-it.litertlm
/sdcard/Download/gemma-4-E2B-it.litertlm
/data/local/tmp/gemma-4-E2B-it.litertlm
```

### Install Dependencies

```bash
npm install
```

### Run the App

```bash
npm start
```

Other development commands:

```bash
npm run web
npm run android
npm run ios
```

## Pantry Data Import

The repository includes scripts for importing pantry records into Firebase.

Dry run:

```bash
npm run import:pantries
```

Commit import:

```bash
npm run import:pantries:commit
```

Dry-run rollback:

```bash
npm run rollback:pantries
```

Commit rollback:

```bash
npm run rollback:pantries:commit
```

For admin import and rollback operations, prefer setting `GOOGLE_APPLICATION_CREDENTIALS` to a Firebase service-account JSON file. The `.env.example` file also documents the `FIREBASE_SERVICE_ACCOUNT_KEY` alternative.

## Firebase Rules

Firestore and Storage rules are included in:

- [`firestore.rules`](firestore.rules)
- [`storage.rules`](storage.rules)
- [`firebase.json`](firebase.json)

Deploy them with the Firebase CLI after selecting the intended Firebase project.

## Development Notes

- `app/` should stay focused on Expo Router screens.
- Shared logic belongs in `src/`.
- Theme values live in [`src/theme.ts`](src/theme.ts); avoid hardcoded colors and spacing in new UI.
- Web and native variants use Metro platform resolution, such as `.web.ts` and `.web.tsx`.
- No lint or test script is currently configured in `package.json`.

## Current Limitations

- The native LiteRT-LM path depends on a native development build and a locally available `.litertlm` model file.
- Donation ranking uses current inventory counts for category saturation, but `fullnessPercent` is not currently part of the ranking formula.
- Some AI analysis paths include mock or fallback services for development.
- Pantry demand profiles are currently code-defined and should become easier to manage as the project matures.

## License

This project is licensed under the MIT License. See [`LICENSE`](LICENSE).

## Acknowledgments

- Built for the [Gemma 4 Good Hackathon](https://www.kaggle.com/competitions/gemma-4-good-hackathon/).
- Inspired in structure by the public README for [Vite Vere Offline](https://github.com/guidomarangoni/vite-vere-offline/blob/main/README.md).
- Uses Expo, React Native, Firebase, and Gemma-oriented AI workflows to explore practical local food access tools.
