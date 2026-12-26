// Texts of the designer for the parts of the app that iOS draws itself, see src/i18n/langs.ts.
const FILES = { ru: require("../src/i18n/texts/ru.json"), it: require("../src/i18n/texts/it.json"), es: require("../src/i18n/texts/es.json"), fr: require("../src/i18n/texts/fr.json"), de: require("../src/i18n/texts/de.json") };

exports.translated = (pick) => Object.fromEntries(Object.entries(FILES).map(([lang, file]) => {
  const text = pick(file);
  if (typeof text !== "string" || text === "") throw new Error(`plugins/texts: a text is missing in ${lang}.json`);
  return [lang, text];
}));
/** Swift that gives the text in the language of the phone. The extension has no texts of its own. */
exports.byPhone = (en, texts) => `[${Object.entries(texts).map(([lang, text]) => `"${lang}": ${JSON.stringify(text)}`).join(", ")}][String((Locale.preferredLanguages.first ?? "").prefix(2))] ?? ${JSON.stringify(en)}`;
