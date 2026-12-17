import { useState } from "react";
import {
  ActivityIndicator, Alert, Image, Pressable, StyleSheet, Text, View,
} from "react-native";
import { Camera, ImagePlus, Trash2 } from "lucide-react-native";
import * as ImagePicker from "expo-image-picker";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { colors } from "@/theme";

export type MedicationImageSelection = {
  uri: string;
  base64: string;
  width: number;
  height: number;
  source: "camera" | "library";
};

const MAX_BASE64_CHARS = 10 * 1024 * 1024;

export function toMedicationImageInput(image: MedicationImageSelection | null) {
  if (!image) return null;
  return {
    base64: image.base64,
    source: image.source,
    width: image.width,
    height: image.height,
    imageKind: "medication" as const,
  };
}

export default function MedicationImageField({
  value,
  existingUri,
  disabled = false,
  onChange,
}: {
  value: MedicationImageSelection | null;
  existingUri?: string | null;
  disabled?: boolean;
  onChange: (image: MedicationImageSelection | null) => void;
}) {
  const [busy, setBusy] = useState(false);
  const previewUri = value?.uri ?? existingUri ?? null;

  async function pick(camera: boolean) {
    if (busy || disabled) return;
    setBusy(true);
    try {
      if (camera) {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) {
          Alert.alert("Quyền camera", "Bạn có thể chọn ảnh thuốc từ thư viện.");
          return;
        }
      } else {
        const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!permission.granted) {
          Alert.alert("Quyền thư viện ảnh", "Hãy cấp quyền truy cập ảnh hoặc chụp ảnh thuốc bằng camera.");
          return;
        }
      }
      const options: ImagePicker.ImagePickerOptions = {
        mediaTypes: ["images"],
        quality: 1,
        base64: false,
        allowsEditing: false,
      };
      const output = camera
        ? await ImagePicker.launchCameraAsync(options)
        : await ImagePicker.launchImageLibraryAsync(options);
      if (output.canceled) return;
      const asset = output.assets[0];
      if (!asset?.uri) throw new Error("missing-image");
      const context = ImageManipulator.manipulate(asset.uri, { maxWidth: 1600, maxHeight: 1600 });
      const rendered = await context.renderAsync();
      const normalized = await rendered.saveAsync({
        format: SaveFormat.JPEG,
        compress: 0.86,
        base64: true,
      });
      if (
        !normalized.base64
        || normalized.base64.length > MAX_BASE64_CHARS
        || !/^[A-Za-z0-9+/]+={0,2}$/.test(normalized.base64)
        || normalized.base64.length % 4 !== 0
        || !normalized.uri
        || !Number.isInteger(normalized.width)
        || !Number.isInteger(normalized.height)
        || normalized.width < 1
        || normalized.height < 1
        || normalized.width > 2800
        || normalized.height > 2800
      ) {
        Alert.alert("Ảnh thuốc", "Ảnh không hợp lệ hoặc quá lớn. Hãy chọn ảnh khác.");
        return;
      }
      onChange({
        uri: normalized.uri,
        base64: normalized.base64,
        width: normalized.width,
        height: normalized.height,
        source: camera ? "camera" : "library",
      });
    } catch {
      Alert.alert("Ảnh thuốc", "Không thể xử lý ảnh. Hãy thử chụp lại hoặc chọn ảnh khác.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.container}>
      <Text style={styles.label}>Hình ảnh nhận diện thuốc (không bắt buộc)</Text>
      <Text style={styles.hint}>Chụp rõ vỏ hộp, vỉ thuốc hoặc lọ thuốc để dễ nhận biết khi đến giờ uống.</Text>
      {previewUri ? (
        <Image source={{ uri: previewUri }} style={styles.preview} resizeMode="contain" />
      ) : (
        <View style={styles.empty}>
          <ImagePlus size={30} color={colors.muted} />
          <Text style={styles.emptyText}>Chưa có ảnh nhận diện</Text>
        </View>
      )}
      <View style={styles.actions}>
        <Pressable accessibilityRole="button" disabled={disabled || busy} onPress={() => void pick(true)} style={[styles.button, (disabled || busy) && styles.disabled]}>
          {busy ? <ActivityIndicator color={colors.primaryDark} /> : <Camera size={19} color={colors.primaryDark} />}
          <Text style={styles.buttonText}>{previewUri ? "Chụp lại" : "Chụp ảnh"}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" disabled={disabled || busy} onPress={() => void pick(false)} style={[styles.button, (disabled || busy) && styles.disabled]}>
          <ImagePlus size={19} color={colors.primaryDark} />
          <Text style={styles.buttonText}>{previewUri ? "Đổi ảnh" : "Chọn ảnh"}</Text>
        </Pressable>
        {!!previewUri && (
          <Pressable accessibilityRole="button" disabled={disabled || busy} onPress={() => onChange(null)} style={[styles.removeButton, (disabled || busy) && styles.disabled]}>
            <Trash2 size={18} color="#B42318" />
            <Text style={styles.removeText}>Xóa ảnh</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 8, padding: 12, borderRadius: 13, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  label: { color: colors.text, fontSize: 15, fontWeight: "800" },
  hint: { color: colors.muted, fontSize: 13, lineHeight: 19 },
  preview: { width: "100%", height: 180, borderRadius: 10, backgroundColor: colors.background },
  empty: { minHeight: 120, alignItems: "center", justifyContent: "center", gap: 7, borderRadius: 10, borderWidth: 1, borderStyle: "dashed", borderColor: colors.border, backgroundColor: colors.background },
  emptyText: { color: colors.muted, fontSize: 13, fontWeight: "600" },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  button: { flexGrow: 1, minWidth: 105, minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, paddingHorizontal: 10, borderRadius: 10, backgroundColor: colors.soft, borderWidth: 1, borderColor: colors.border },
  buttonText: { color: colors.primaryDark, fontSize: 13, fontWeight: "800" },
  removeButton: { minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingHorizontal: 10, borderRadius: 10, backgroundColor: "#FFF1F0" },
  removeText: { color: "#B42318", fontSize: 13, fontWeight: "800" },
  disabled: { opacity: 0.5 },
});
