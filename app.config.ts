import type { ExpoConfig } from "expo/config";
import de from "./src/i18n/texts/de.json";
import es from "./src/i18n/texts/es.json";
import fr from "./src/i18n/texts/fr.json";
import it from "./src/i18n/texts/it.json";
import ru from "./src/i18n/texts/ru.json";

const BUNDLE_ID = "com.kapka.app";
const APP_GROUP = `group.${BUNDLE_ID}`;

const purpose = {
  en: {
    NSMicrophoneUsageDescription: "Kapka records your voice notes and turns them into text.",
    NSSpeechRecognitionUsageDescription: "Kapka turns your speech into text while you record a note.",
    NSCameraUsageDescription: "Kapka takes photos of documents and boards to save their text as notes.",
    NSPhotoLibraryUsageDescription: "Kapka saves the images you choose as notes.",
    NSFaceIDUsageDescription: "Kapka uses Face ID to keep your notes locked.",
    NSCalendarsFullAccessUsageDescription: "Kapka adds your events to its own calendar.",
    NSCalendarsUsageDescription: "Kapka adds your events to its own calendar.",
    NSRemindersFullAccessUsageDescription: "Kapka copies your plans to its own list in Reminders.",
    NSRemindersUsageDescription: "Kapka copies your plans to its own list in Reminders.",
  },
  uk: {
    NSMicrophoneUsageDescription: "Kapka записує ваші голосові нотатки й перетворює їх на текст.",
    NSSpeechRecognitionUsageDescription: "Kapka перетворює мову на текст під час запису нотатки.",
    NSCameraUsageDescription: "Kapka фотографує документи й дошки, щоб зберегти їхній текст як нотатки.",
    NSPhotoLibraryUsageDescription: "Kapka зберігає вибрані зображення як нотатки.",
    NSFaceIDUsageDescription: "Kapka використовує Face ID, щоб захистити ваші нотатки.",
    NSCalendarsFullAccessUsageDescription: "Kapka додає ваші події у власний календар.",
    NSCalendarsUsageDescription: "Kapka додає ваші події у власний календар.",
    NSRemindersFullAccessUsageDescription: "Kapka копіює ваші справи у власний список у Нагадуваннях.",
    NSRemindersUsageDescription: "Kapka копіює ваші справи у власний список у Нагадуваннях.",
  },
};

/** The questions of iOS and the name of the action in one language. The phrase for Siri is written by plugins/with-record-intent.cjs. */
const asked = ({ recordInKapka, siriPhrase: _, ...texts }: typeof de.ios) => ({ ios: { ...texts, "Localizable.strings": { recordInKapka } } });

// "ink" is the default icon, so it comes first in src/assets/app-icons.json. The names here must match that list.
const alternateIcons = ["moss", "compote", "paper", "night", "listener", "tide"];
const PAPER = "#E6EFDF";

/**
 * What leaves the phone, the same as the App Privacy answers in App Store Connect: see qa/PRIVACY.md.
 * WHY note text without the bridge: a person's own key takes it to OpenAI.
 */
const collected = (type: string, purposes: ("AppFunctionality" | "Analytics")[], isLinked: boolean) => ({
  NSPrivacyCollectedDataType: `NSPrivacyCollectedDataType${type}`, NSPrivacyCollectedDataTypeLinked: isLinked, NSPrivacyCollectedDataTypeTracking: false,
  NSPrivacyCollectedDataTypePurposes: purposes.map((purpose) => `NSPrivacyCollectedDataTypePurpose${purpose}`),
});
const HAS_BRIDGE = (process.env.EXPO_PUBLIC_BRIDGE_URL ?? "") !== "";

const LANGUAGES = ["en", "uk", "ru", "it", "es", "fr", "de"];
const config: ExpoConfig = {
  name: "Kapka",
  slug: "kapka",
  scheme: "kapka",
  version: "1.1.0",
  orientation: "portrait",
  userInterfaceStyle: "automatic",
  icon: "./assets/icons/ink.png",
  locales: { en: { ios: { ...purpose.en, "Localizable.strings": { recordInKapka: "Record in Kapka" } } }, uk: { ios: { ...purpose.uk, "Localizable.strings": { recordInKapka: "Записати в Kapka" } } }, ru: asked(ru.ios), it: asked(it.ios), es: asked(es.ios), fr: asked(fr.ios), de: asked(de.ios) },
  ios: {
    bundleIdentifier: BUNDLE_ID,
    buildNumber: "10",
    appleTeamId: "TJJ9XN7P7R",
    supportsTablet: false,
    config: { usesNonExemptEncryption: false },
    // A model on the phone needs more memory than iOS gives an ordinary app.
    entitlements: { "com.apple.developer.kernel.increased-memory-limit": true, "com.apple.developer.kernel.extended-virtual-addressing": true },
    privacyManifests: {
      NSPrivacyTracking: false,
      NSPrivacyCollectedDataTypes: [
        collected("PurchaseHistory", ["AppFunctionality", "Analytics"], false),
        collected("CoarseLocation", ["Analytics"], false),
        collected("OtherUserContent", ["AppFunctionality"], true),
        ...(HAS_BRIDGE ? [collected("DeviceID", ["AppFunctionality"], true)] : []),
      ],
    },
    infoPlist: {
      ...purpose.en,
      // WHY: the simulator build talks to the local API server over plain http.
      NSAppTransportSecurity: { NSAllowsLocalNetworking: true },
    },
  },
  android: {
    package: BUNDLE_ID,
    adaptiveIcon: { foregroundImage: "./assets/icons/foreground-ink.png", backgroundColor: "#FFD83D" },
    predictiveBackGestureEnabled: false,
  },
  plugins: [
    "./plugins/with-utf8-pods.cjs",
    ["expo-build-properties", { ios: { enableSceneSupport: true } }],
    "expo-router",
    "expo-sqlite",
    ["expo-secure-store", { faceIDPermission: purpose.en.NSFaceIDUsageDescription }],
    "expo-image",
    "expo-font",
    "expo-web-browser",
    "@react-native-community/datetimepicker",
    ["expo-localization", { supportedLocales: { ios: LANGUAGES, android: LANGUAGES } }],
    ["expo-splash-screen", { image: "./assets/icons/splash.png", imageWidth: 220, backgroundColor: "#F6F8FF", dark: { backgroundColor: "#13152F" } }],
    ["expo-audio", { microphonePermission: purpose.en.NSMicrophoneUsageDescription }],
    ["expo-speech-recognition", {
      microphonePermission: purpose.en.NSMicrophoneUsageDescription,
      speechRecognitionPermission: purpose.en.NSSpeechRecognitionUsageDescription,
    }],
    ["expo-image-picker", {
      cameraPermission: purpose.en.NSCameraUsageDescription,
      photosPermission: purpose.en.NSPhotoLibraryUsageDescription,
    }],
    ["expo-local-authentication", { faceIDPermission: purpose.en.NSFaceIDUsageDescription }],
    ["expo-calendar", { calendarPermission: purpose.en.NSCalendarsUsageDescription, remindersPermission: purpose.en.NSRemindersUsageDescription }],
    "expo-notifications",
    ["expo-sharing", {
      ios: {
        enabled: true,
        appGroupId: APP_GROUP,
        activationRule: { supportsText: true, supportsWebUrlWithMaxCount: 1, supportsWebPageWithMaxCount: 1, supportsImageWithMaxCount: 10 },
      },
      android: { enabled: true, singleShareMimeTypes: ["text/*", "image/*"], multipleShareMimeTypes: ["image/*"] },
    }],
    // Before expo-widgets in the list, because the last plugin runs first.
    "./plugins/with-widget-placeholder.cjs",
    "./plugins/with-record-intent.cjs",
    ["expo-widgets", {
      groupIdentifier: APP_GROUP,
      widgets: [
        {
          name: "KapkaWidget",
          displayName: "Kapka",
          description: "Capture a thought and see your next reminder",
          ios: { supportedFamilies: ["systemSmall", "systemMedium"] },
        },
        {
          name: "KapkaCaptureWidget",
          displayName: "Kapka voice",
          description: "One tap to record a voice note",
          ios: { supportedFamilies: ["accessoryCircular", "accessoryRectangular", "accessoryInline"] },
        },
      ],
    }],
    ["expo-alternate-app-icons", alternateIcons.map((name) => ({
      name,
      ios: `./assets/icons/${name}.png`,
      android: { foregroundImage: "./assets/icons/foreground.png", backgroundColor: PAPER },
    }))],
    ["expo-quick-actions", {}],
    ["llama.rn", { enableEntitlements: false, forceCxx20: false }],
  ],
  experiments: { typedRoutes: true, reactCompiler: true },
};

export default config;
