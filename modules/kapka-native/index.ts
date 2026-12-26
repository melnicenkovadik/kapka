import { requireNativeView, requireOptionalNativeModule, type NativeModule } from "expo";
import type { ComponentType } from "react";
import type { NativeSyntheticEvent, ViewProps } from "react-native";

/** Something picked in the system menu over selected text of the note. Offsets are in the text of the field. */
export type EditMenuPick = { action: "translate" | "ask"; from: number; to: number };

/** `have` counts the bytes that are here, with the pieces still on their way. */
export type ModelFetch = { id: string; state: "progress" | "done" | "paused" | "failed"; have: number };

declare class KapkaNative extends NativeModule<{ onEditMenu(pick: EditMenuPick): void; onModelFetch(event: ModelFetch): void; onShake(): void }> {
  readonly memoryBytes: number;
  recognizeText(uri: string, languages: string[]): Promise<string>;
  /** Where a view is on the screen, also inside a sheet. Null when it is not shown. */
  frameOnScreen(tag: number): Promise<{ x: number; y: number; w: number; h: number } | null>;
  sha256(uri: string): Promise<string>;
  /** Fills `models/<id>.part` in the documents folder, also while the app is closed. Asking again joins a download that is already on. */
  startModelFetch(id: string, urls: readonly string[], total: number, mayUseMobile: boolean): void;
  /** The bytes that are here, also those of a stopped download. */
  modelFetched(id: string): number;
  /** `forget` also deletes what is here. */
  stopModelFetch(id: string, forget: boolean): void;
  excludeFromBackup(uri: string): void;
  setEditMenu(translate: string, ask: string): void;
  /** The quick action nobody has handled yet. Asking for it clears it. */
  takeQuickAction(): string | null;
  /** The last request to a server may end after the person has left the app: iOS gives it about half a minute. */
  holdOn(): void;
  letGo(): void;
  /** The purchase of Kapka Pro as the App Store signed it. Null when there is none. */
  purchaseProof(): Promise<string | null>;
  networkKind(): "wifi" | "cellular" | "none";
  /** Can iOS turn this language into text without its servers? */
  hearsOnDevice(locale: string): boolean;
  detectLanguage(text: string): string | null;
  /** "Polish" or "польська", in the language of the app. */
  languageName(code: string, locale: string): string | null;
  translationLanguages(): Promise<string[]>;
}

/** Null on platforms without the native side (Android, web): callers must handle that. */
export const kapkaNative = requireOptionalNativeModule<KapkaNative>("KapkaNative");

export type TranslationStatus = "ready" | "downloading" | "wifi_required" | "model_needed" | "unavailable" | "error";
export type TranslationRequest = { id: string; source: string; target: string; text: string };
export type TranslationResult = { id: string; status: TranslationStatus; text: string };
type TranslationProps = ViewProps & { request: TranslationRequest; onResult: (event: NativeSyntheticEvent<TranslationResult>) => void };

// TODO[ANDROID-TRANSLATE]: ML Kit view with the same props; until then Android reports "unavailable" in src/features/phone-translation.tsx.
export const TranslationView: ComponentType<TranslationProps> | null = kapkaNative === null ? null : requireNativeView<TranslationProps>("KapkaNative");
