# Credits and third-party resources

Kaki is an independent study tool. It is not affiliated with, endorsed by, or connected to Duolingo, and it does not use any Duolingo code, data, or services. Vocabulary is added by the user (pasted or uploaded).

## Data bundled in this repository

- **KanjiVG** - stroke shapes and stroke order for hiragana, katakana, and kanji (`data/strokes.js`, `data/kanji.js`).
  Copyright (C) 2009-2011 Ulrich Apel. Licensed under Creative Commons Attribution-ShareAlike 3.0 (CC BY-SA 3.0).
  https://kanjivg.tagaini.net - https://creativecommons.org/licenses/by-sa/3.0/
  The files in `data/` are derived from KanjiVG (paths extracted and recombined with other data) and are therefore also distributed under CC BY-SA 3.0.

- **kanji-data** by David Luz Gouveia - kanji meanings, on/kun readings, stroke counts, and JLPT level assignments (`data/kanji.js`).
  https://github.com/davidluzgouveia/kanji-data
  This dataset is itself compiled from other sources, including KANJIDIC2 (c) Electronic Dictionary Research and Development Group, used under the EDRDG licence: https://www.edrdg.org/edrdg/licence.html
  The JLPT levels shown are the community-maintained "new" N5-N1 groupings; the JLPT does not publish an official kanji list, so they are approximate.

## Content written for this project

- The 30-word starter vocabulary list, the hiragana/katakana romaji tables, and the quiz and review logic were written for Kaki.
- The app icon (`icon.svg`, `icon-180.png`, `icon-512.png`) shows the character 書. The PNG versions were rendered from a system font on the author's computer.

## Techniques and platform features

- **Spaced repetition** uses a simplified version of the SM-2 scheduling idea (P. A. Wozniak, SuperMemo). Only the general interval-growth idea is used; no SuperMemo code.
- **Stroke checking** is custom code that resamples each drawn stroke and compares it with the KanjiVG reference path (start point, end point, shape, and length). It is not based on a third-party recognizer.
- **Speech output and recognition** use the browser's built-in Web Speech API (`speechSynthesis` and `SpeechRecognition`), so voices and accuracy depend on the device (on iPad, Apple's Japanese voices and dictation service).
- **Pen input** uses the Pointer Events API, including Apple Pencil pressure.
- **Offline use and install** use a service worker and a web app manifest.
- **Fonts**: no fonts are bundled. The page uses the device's own system fonts.
- **Charts** are hand-drawn SVG, following general data-visualization guidance for thin marks, a single-hue ramp, and a table alternative; the blue ramp is from the default palette of the guidance used.
- **No third-party libraries or frameworks** are used at runtime, and the app makes no network requests apart from loading its own files.

## Development

- Built with the assistance of Claude (Anthropic), an AI coding assistant.
- Hosted on GitHub Pages.

If you reuse or redistribute the `data/` files, keep the CC BY-SA 3.0 attribution and licence for KanjiVG and the credit to kanji-data and EDRDG.
