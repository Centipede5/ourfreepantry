# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm start          # Expo dev server (scan QR with Expo Go)
npm run android    # Launch on Android emulator/device
npm run ios        # Launch on iOS simulator
npm run web        # Launch in browser
```

No test runner or lint script is configured.

## Architecture

**OurFreePantry** is an Expo (React Native) app that helps users find, favorite, and crowdsource local food pantries. It uses expo-router for file-based navigation.

### Directory split

- `app/` — expo-router route files only (no logic here)
- `src/` — all application logic, components, and data access

### Routing (`app/`)

Four tabs defined in `app/(tabs)/_layout.tsx`:
- `discovery/` — map + list of pantries; `[id].tsx` is the detail screen, `add.tsx` is the submission form
- `favorites/` — saved pantries, persisted per user in Firebase or locally for guests
- `upload/` — camera/image-picker to photograph pantry inventory
- `chat/` — AI assistant powered by local Ollama on desktop web and LiteRT-LM on native mobile

### Data layer (`src/db/`)

Uses **Firebase** for shared app data: Auth, Cloud Firestore, and Cloud Storage. The repository-style modules in `src/db/` expose async accessors for pantries, inventory, users, favorites, seed data, and photo metadata.

### State management (`src/store/`)

Zustand stores:
- `pantryStore` — pantry list and filters
- `favoritesStore` — favorite pantry IDs, loaded from Firebase for signed-in users or AsyncStorage for guests
- `chatStore` — chat message history

### AI / Chat (`src/services/`)

`llmClient.web.ts` calls a local **Ollama** instance at `http://localhost:11434` using the `gemma4` model with tool-calling support for desktop web builds. `llmClient.ts` is the native mobile path and calls a `LiteRTLM` React Native native module to load and run `gemma-4-E2B-it-litert-lm` on the user's device. The native bridge must expose `loadModel(options)` and `chat(request)`; Expo Go will not provide this bridge, so use a prebuilt dev client/native build once the Android/iOS LiteRT-LM module is added.

### Platform variants

Files ending in `.web.ts` / `.web.tsx` are automatically resolved on web by Metro (e.g. `MapView.web.tsx` replaces the native `react-native-maps` component with a leaflet-based fallback).

### Theme

All colors, font sizes, and spacing live in `src/theme.ts` — import from there rather than hardcoding values.
