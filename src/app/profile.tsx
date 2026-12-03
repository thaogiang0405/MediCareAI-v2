import { useRef, useState } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { colors } from "@/theme";
import { useAuth } from "@/features/auth/AuthProvider";
import { changeProfile } from "@/features/profile/profile";
import { isValidPhoneNumber, normalizePhoneNumber } from "@/features/profile/phone";
import { validName, authError } from "@/features/auth/validation";

export default function ProfileScreen() {
  const { user, profile, refresh, logout } = useAuth();
  const router = useRouter();
  const [name, setName] = useState(profile?.fullName ?? "");
  const [phone, setPhone] = useState(profile?.phoneNumber ?? "");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);

  async function save() {
    if (lock.current || !user) return;
    if (!validName(name)) {
      Alert.alert("Hồ sơ", "Vui lòng nhập họ tên hợp lệ.");
      return;
    }
    if (!isValidPhoneNumber(phone)) {
      Alert.alert("Số điện thoại", "Vui lòng nhập số điện thoại hợp lệ.");
      return;
    }

    lock.current = true;
    setBusy(true);
    try {
      await changeProfile(user, name, normalizePhoneNumber(phone));
      await refresh();
      setPhone(normalizePhoneNumber(phone));
      Alert.alert("Hồ sơ", "Đã cập nhật họ tên và số điện thoại.");
    } catch (error) {
      Alert.alert("Hồ sơ", authError(error));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  async function exit() {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      await logout();
    } catch (error) {
      Alert.alert("Đăng xuất", authError(error));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "bottom"]}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <Pressable
            accessibilityRole="button"
            onPress={() => router.replace(profile?.role === "senior" ? "/home/senior" : "/home/family")}
            style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}
          >
            <Text style={styles.backText}>‹ Trang chủ</Text>
          </Pressable>

          <Text accessibilityRole="header" style={styles.title}>Hồ sơ cá nhân</Text>

          <View style={styles.field}>
            <Text style={styles.label}>Họ và tên</Text>
            <TextInput
              style={styles.input}
              value={name}
              onChangeText={setName}
              maxLength={120}
              editable={!busy}
              placeholder="Nhập họ và tên"
              placeholderTextColor={colors.muted}
              textContentType="name"
              autoCapitalize="words"
            />
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>Số điện thoại</Text>
            <TextInput
              style={styles.input}
              value={phone}
              onChangeText={setPhone}
              maxLength={20}
              editable={!busy}
              placeholder="Nhập số điện thoại"
              placeholderTextColor={colors.muted}
              keyboardType="phone-pad"
              textContentType="telephoneNumber"
              autoComplete="tel"
            />
            <Text style={styles.hint}>
              Người thân đã kết nối có thể dùng số này khi chọn bạn làm liên hệ khẩn cấp.
            </Text>
            {!profile?.phoneNumber ? (
              <Text style={styles.notice}>
                Hồ sơ chưa có số điện thoại. Hãy bổ sung để người thân có thể gọi khi cần.
              </Text>
            ) : null}
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>Email</Text>
            <Text style={styles.value}>{profile?.email ?? user?.email ?? ""}</Text>
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>Vai trò</Text>
            <Text style={styles.value}>
              {profile?.role === "senior" ? "Người cao tuổi" : "Người thân"}
            </Text>
          </View>

          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={() => void save()}
            style={({ pressed }) => [
              styles.button,
              pressed && !busy && styles.pressed,
              busy && styles.disabled,
            ]}
          >
            <Text style={styles.buttonText}>
              {busy ? "Đang xử lý..." : "Lưu thay đổi"}
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={() => void exit()}
            style={({ pressed }) => [styles.logoutButton, pressed && styles.pressed]}
          >
            <Text style={styles.logoutText}>Đăng xuất</Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  content: {
    width: "100%",
    maxWidth: 560,
    alignSelf: "center",
    padding: 24,
    gap: 18,
  },
  backButton: { minHeight: 42, alignSelf: "flex-start", justifyContent: "center" },
  backText: { color: colors.primary, fontSize: 17, fontWeight: "800" },
  title: { color: colors.text, fontSize: 29, lineHeight: 37, fontWeight: "900" },
  field: { gap: 8 },
  label: { color: colors.text, fontSize: 17, lineHeight: 24, fontWeight: "800" },
  input: {
    minHeight: 60,
    borderWidth: 1.3,
    borderColor: colors.border,
    borderRadius: 15,
    paddingHorizontal: 16,
    paddingVertical: 13,
    backgroundColor: colors.surface,
    color: colors.text,
    fontSize: 18,
  },
  hint: { color: colors.muted, fontSize: 15, lineHeight: 22 },
  notice: {
    color: "#87520C",
    backgroundColor: "#FFF4E5",
    borderRadius: 12,
    padding: 12,
    fontSize: 15,
    lineHeight: 22,
    fontWeight: "700",
  },
  value: { color: colors.muted, fontSize: 17, lineHeight: 24 },
  button: {
    minHeight: 60,
    borderRadius: 16,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: colors.primary,
  },
  buttonText: { color: colors.white, fontSize: 19, fontWeight: "900" },
  logoutButton: {
    minHeight: 48,
    justifyContent: "center",
    alignItems: "center",
  },
  logoutText: { color: colors.muted, fontSize: 16, fontWeight: "700" },
  disabled: { opacity: 0.6 },
  pressed: { opacity: 0.78 },
});
