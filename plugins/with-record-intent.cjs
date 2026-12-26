const fs = require("fs");
const path = require("path");
const { IOSConfig, withAppDelegate, withDangerousMod, withXcodeProject } = require("expo/config-plugins");
const { byPhone, translated } = require("./texts.cjs");

// "Record in Kapka" for the Action button, Siri, Shortcuts and Control Center: opens the app, already recording.
// WHY appended to files that exist: a new Swift file would have to be written into the Xcode project by hand.
const intent = (title, perform) => `
struct RecordIntent: AppIntent {
  static let title: LocalizedStringResource = ${title}
  static let openAppWhenRun = true
  @MainActor func perform() async throws -> some IntentResult {${perform}
    return .result()
  }
}
`;
const APP = `${intent('"recordInKapka"', `
    if let url = URL(string: "kapka://capture/voice") { await UIApplication.shared.open(url) }`)}
struct KapkaShortcuts: AppShortcutsProvider {
  static var appShortcuts: [AppShortcut] {
    AppShortcut(intent: RecordIntent(), phrases: ["Record in \\(.applicationName)"], shortTitle: "recordInKapka", systemImageName: "mic.fill")
  }
}
`;
// iOS runs the intent of the app, not this one; the extension only has to know its name.
const CONTROL = `${intent('"Record in Kapka"', "")}
@available(iOS 18.0, *)
struct RecordControl: ControlWidget {
  private let name = ${byPhone("Record in Kapka", { uk: "Записати в Kapka", ...translated(({ ios }) => ios.recordInKapka) })}
  var body: some ControlWidgetConfiguration {
    StaticControlConfiguration(kind: "com.kapka.app.record") {
      ControlWidgetButton(action: RecordIntent()) { Label(name, systemImage: "mic.fill") }
    }
    .displayName(LocalizedStringResource(stringLiteral: name))
  }
}
`;
const LAST = "    WidgetLiveActivity()\n";

/** iOS looks for the phrase of the code, with ${applicationName} in it, in a file of its own. The quotes are ours: Expo writes a key without them, and this one has spaces. */
const PHRASE = "Record in ${applicationName}";
const PHRASES = { en: PHRASE, uk: "Записати в ${applicationName}", ...translated(({ ios }) => ios.siriPhrase) };
const withPhrases = (config) =>
  withXcodeProject(config, async (result) => {
    const { projectRoot, projectName } = result.modRequest;
    result.modResults = await IOSConfig.Locales.writeStringsFile({
      localesMap: Object.fromEntries(Object.entries(PHRASES).map(([lang, text]) => [lang, { [`"${PHRASE}"`]: text }])),
      supportingDirectory: path.join(IOSConfig.Paths.getSourceRoot(projectRoot), "Supporting"), fileName: "AppShortcuts.strings", projectName, project: result.modResults,
    });
    return result;
  });

module.exports = (config) =>
  withPhrases(withDangerousMod(
    withAppDelegate(config, (result) => {
      const { contents } = result.modResults;
      if (!contents.includes("RecordIntent")) result.modResults.contents = `import AppIntents\n${contents}${APP}`;
      return result;
    }),
    ["ios", (result) => {
      const file = path.join(result.modRequest.platformProjectRoot, "ExpoWidgetsTarget", "index.swift");
      const code = fs.readFileSync(file, "utf8");
      if (!code.includes(LAST)) throw new Error("with-record-intent: index.swift looks different, check it against this version of expo-widgets");
      fs.writeFileSync(file, `import AppIntents\n${code.replace(LAST, `${LAST}    if #available(iOS 18.0, *) { RecordControl() }\n`)}\n${CONTROL}`);
      return result;
    }],
  ));
