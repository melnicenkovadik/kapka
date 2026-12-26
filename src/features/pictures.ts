import * as ImagePicker from "expo-image-picker";
import { Alert, Linking } from "react-native";
import { i18n } from "@/i18n";
import { capture, type Picture } from "@/services/capture";

export const openSettings = (title: string, text: string): void => {
  const { t } = i18n();
  Alert.alert(title, text, [{ text: t("cancel"), style: "cancel" }, { text: t("openSettings"), onPress: () => void Linking.openSettings() }]);
};

export const choosePictures = async (from: "library" | "camera"): Promise<Picture[]> => {
  const { t } = i18n();
  // The library picker is a system screen that shares only what was picked, so it needs no permission.
  if (from === "camera" && !(await ImagePicker.requestCameraPermissionsAsync()).granted) {
    openSettings(t("noCamera"), t("noCameraText"));
    return [];
  }
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: 0.85, allowsMultipleSelection: from === "library", selectionLimit: 10 };
  try {
    const result = from === "camera" ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
    return (result.assets ?? []).map(({ uri, width, height }) => ({ uri, width, height }));
  } catch (error) {
    console.warn("pictures", error);
    Alert.alert(t(from === "camera" ? "noCamera" : "failed"));
    return [];
  }
};
export const pickPictures = async (from: "library" | "camera", onDone: (id: string) => void): Promise<void> => {
  const pictures = await choosePictures(from);
  if (pictures.length > 0) onDone(capture({ source: "image", body: "", pictures }));
};
