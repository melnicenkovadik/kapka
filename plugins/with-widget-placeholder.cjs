const fs = require("fs");
const path = require("path");
const { withDangerousMod } = require("expo/config-plugins");
const { byPhone, translated } = require("./texts.cjs");

// WHY: iOS draws the first picture of a widget right after installation, before the app has ever run.
// expo-widgets has no layout to draw at that moment and shows a red error box, so draw a quiet picture instead.
// The generated texts also exist in English only, while the widget gallery follows the language of the phone.
const PLACEHOLDER = `if entry.props == nil {
        let picture = Image(systemName: "mic.fill").font(.system(size: 24, weight: .semibold))
        if #available(iOS 17.0, *) {
          picture.containerBackground(for: .widget) { Color(.systemBackground) }
        } else {
          picture
        }
      } else {
        WidgetsEntryView(entry: entry)
      }`;
const TEXTS = {
  KapkaWidget: { "Capture a thought and see your next reminder": "Запишіть думку й дивіться, що далі" },
  KapkaCaptureWidget: { "Kapka voice": "Kapka: голос", "One tap to record a voice note": "Голосова нотатка одним дотиком" },
};

module.exports = (config) =>
  withDangerousMod(config, ["ios", (result) => {
    for (const [name, texts] of Object.entries(TEXTS)) {
      const file = path.join(result.modRequest.platformProjectRoot, "ExpoWidgetsTarget", `${name}.swift`);
      let code = fs.readFileSync(file, "utf8");
      const swap = (from, to) => {
        if (!code.includes(from)) throw new Error(`with-widget-placeholder: "${from}" is not in ${name}.swift, check it against this version of expo-widgets`);
        code = code.replace(from, () => to);
      };
      swap("WidgetsEntryView(entry: entry)", PLACEHOLDER);
      for (const [en, uk] of Object.entries(texts)) swap(`("${en}")`, `(${byPhone(en, { uk, ...translated(({ widgets }) => widgets[en]) })})`);
      fs.writeFileSync(file, code);
    }
    return result;
  }]);
