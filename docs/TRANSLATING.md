# Translating

The app's texts are in `src/core/i18n/`, one JSON file per language: `en.json` (the source), `de.json` and `ru.json`.

## Adding a language

1. Copy `en.json` to `<code>.json`, using the two-letter code (`fr`, `pl`, …), and translate the values. Keep the keys.
2. Import the file in `src/core/i18n/index.ts` and add a line to `LANGUAGES`, with the language's own name:
   ```ts
   fr: { name: 'Français', messages: fr }
   ```
3. Run `npx vitest run test/core/i18n.test.ts`. It reports missing or extra texts, lost placeholders and missing plural forms.
4. Look at it with `npm run dev`. The sidebar is narrow, so check that menus and buttons fit. If row labels need more room, add the language next to `:lang(de)` in `src/renderer/src/app.css`.

The language then shows up in View → Language and on the start screen, and is used by itself on computers set to it.

## Writing texts

- `{{name}}` is filled in by the app. Keep it as it is; it can move within the sentence.
- `*text*` is shown bold. Keep the same number of asterisks.
- **Plurals:** keys ending in `_one`, `_few`, `_many` and `_other` are forms of one text. Use the forms your language has: English needs `_one` and `_other`, Russian all four. The test lists what's expected.
- Decimal commas are put in by the app.
- Texts that mention another control, like “Try Add images”, should use that control's translated name.
- Text printed on the alignment labels, command-line tools and log output stay in English.
