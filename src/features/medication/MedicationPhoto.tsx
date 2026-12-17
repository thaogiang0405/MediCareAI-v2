import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { Camera, Image as ImageIcon, Pill, Trash2 } from "lucide-react-native";
import { colors } from "@/theme";
import { useAuth } from "@/features/auth/AuthProvider";
import { loadMedicationPhoto, medicationPhotoKey, MAX_MEDICATION_IMAGE_BYTES,
  type MedicationPhotoChange, type MedicationPhotoReference } from "./medicationPhotoStorage";

type StoredPhoto = { ownerUid: string; medicationId: string; photo: MedicationPhotoReference | null | undefined };

export function MedicationPhoto({ ownerUid, medicationId, photo, compact = false, transparent = false }: StoredPhoto & {
  compact?: boolean;
  transparent?: boolean;
}) {
  const viewerUid = useAuth().user?.uid;
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ key: string; attempt: number; uri?: string }>();
  const key = JSON.stringify([viewerUid, ownerUid, medicationId, medicationPhotoKey(photo)]);
  const current = result?.key === key && result.attempt === attempt ? result : undefined;
  const canLoad = !!viewerUid && !!photo && photo.kind !== "catalog";
  const kind = photo?.kind;
  const id = photo?.id;
  const count = photo?.kind === "firestore" ? photo.count : 0;
  useEffect(() => {
    if (!viewerUid || !id || !kind || kind === "catalog") return;
    let active = true;
    const reference = kind === "firestore" ? { kind, id, count } as const : { kind, id } as const;
    void loadMedicationPhoto(viewerUid, ownerUid, medicationId, reference).then(
      uri => { if (active) setResult({ key, attempt, uri }); },
      () => { if (active) setResult({ key, attempt }); },
    );
    return () => { active = false; };
  }, [viewerUid, ownerUid, medicationId, kind, id, count, key, attempt]);

  if (!current?.uri) {
    const loading = canLoad && !current;
    return <View style={styles.group}>
      <View style={[styles.placeholder, compact ? styles.thumbnail : styles.largePlaceholder]}
        accessible accessibilityLabel={loading ? "Đang tải ảnh thuốc" : "Chưa có ảnh thuốc"}>
        {loading ? <ActivityIndicator color={colors.primaryDark} /> : <Pill size={compact ? 23 : 36} color={colors.primaryDark} />}
      </View>
      {!compact && canLoad && current && <PhotoAction label="Tải lại ảnh" icon={ImageIcon} onPress={() => setAttempt(attempt + 1)} />}
    </View>;
  }
  return <Image key={key} source={{ uri: current.uri }} resizeMode="contain" accessible accessibilityLabel="Hình ảnh thuốc"
    style={[compact ? styles.thumbnail : styles.image, transparent && styles.transparent]}
    onError={() => setResult(value => value === current ? { key, attempt } : value)} />;
}

export function MedicationPhotoField({ stored, change, disabled, transparent = false, onChange, onPicking }: {
  stored?: StoredPhoto;
  change?: MedicationPhotoChange;
  disabled: boolean;
  transparent?: boolean;
  onChange: (change: MedicationPhotoChange | undefined) => void;
  onPicking: (picking: boolean) => void;
}) {
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const hasPhoto = change ? change.kind === "replace" : !!stored;

  async function pick(camera: boolean) {
    if (disabled || lock.current) return;
    lock.current = true;
    onPicking(true);
    setPicking(true);
    setError("");
    try {
      if (camera && !(await ImagePicker.requestCameraPermissionsAsync()).granted) {
        setError("Hãy cấp quyền camera trong Cài đặt hoặc chọn ảnh từ thư viện.");
        return;
      }
      const options: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], allowsEditing: false };
      const result = camera ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
      if (result.canceled) return;
      const context = ImageManipulator.manipulate(result.assets[0].uri, { maxWidth: 1024, maxHeight: 1024 });
      try {
        const image = await context.renderAsync();
        try {
          const photo = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.76, base64: true });
          if (!photo.base64) throw new Error("missing-photo");
          if (photo.base64.length > Math.ceil(MAX_MEDICATION_IMAGE_BYTES / 3) * 4) {
            setError("Ảnh quá lớn. Hãy chọn ảnh khác hoặc chụp lại.");
            return;
          }
          onChange({ kind: "replace", uri: photo.uri, base64: photo.base64, source: camera ? "camera" : "library" });
        } finally {
          image.release();
        }
      } finally {
        context.release();
      }
    } catch {
      setError("Chưa mở được ảnh. Hãy chụp lại hoặc chọn ảnh khác.");
    } finally {
      lock.current = false;
      setPicking(false);
      onPicking(false);
    }
  }

  return <View style={styles.field}>
    <Text accessibilityRole="header" style={styles.heading}>Hình ảnh thuốc</Text>
    <Text style={styles.body}>Không bắt buộc. Chụp vỏ hộp, vỉ thuốc hoặc viên thuốc để dễ nhận biết.</Text>
    {change?.kind === "replace" && <Image source={{ uri: change.uri }} resizeMode="contain" accessible
      accessibilityLabel="Ảnh thuốc đã chọn" style={[styles.image, transparent && styles.transparent]} />}
    {!change && stored && <MedicationPhoto {...stored} transparent={transparent} />}
    {picking && <Text accessibilityLiveRegion="polite" style={styles.body}>Đang chuẩn bị ảnh…</Text>}
    {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
    <PhotoAction label={hasPhoto ? "Chụp lại" : "Chụp ảnh thuốc"} icon={Camera} disabled={disabled || picking} onPress={() => void pick(true)} />
    <PhotoAction label={hasPhoto ? "Chọn ảnh khác" : "Chọn ảnh từ thư viện"} icon={ImageIcon} disabled={disabled || picking} onPress={() => void pick(false)} />
    {hasPhoto && <PhotoAction label="Xóa ảnh" icon={Trash2} disabled={disabled || picking} onPress={() => {
      setError("");
      onChange(stored ? { kind: "remove" } : undefined);
    }} />}
  </View>;
}

function PhotoAction({ label, icon: Icon, disabled, onPress }: {
  label: string;
  icon: typeof Camera;
  disabled?: boolean;
  onPress: () => void;
}) {
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled: !!disabled }} disabled={disabled}
    onPress={onPress} style={({ pressed }) => [styles.action, (pressed || disabled) && styles.dimmed]}>
    <Icon size={22} color={colors.primaryDark} />
    <Text style={styles.actionText}>{label}</Text>
  </Pressable>;
}

const styles = StyleSheet.create({
  field: { gap: 10, padding: 14, marginVertical: 4, borderRadius: 14, borderColor: colors.border, borderWidth: 1 },
  heading: { color: colors.text, fontSize: 20, fontWeight: "800" },
  body: { color: colors.text, fontSize: 16, lineHeight: 23 },
  error: { color: "#A52822", fontSize: 16 },
  image: { width: "100%", height: 260, borderRadius: 12, backgroundColor: colors.soft },
  thumbnail: { width: 54, height: 54, borderRadius: 12, backgroundColor: colors.soft },
  transparent: { backgroundColor: "transparent" },
  placeholder: { justifyContent: "center", alignItems: "center" },
  largePlaceholder: { height: 100, borderRadius: 12, backgroundColor: colors.soft },
  group: { gap: 8 },
  action: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 52, padding: 12, borderRadius: 12, backgroundColor: colors.soft },
  actionText: { flex: 1, color: colors.primaryDark, fontSize: 17, fontWeight: "700" },
  dimmed: { opacity: 0.55 },
});
