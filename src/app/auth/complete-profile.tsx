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
  useWindowDimensions,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { colors } from "@/theme";
import { useAuth } from "@/features/auth/AuthProvider";
import { completeProfile } from "@/features/profile/profile";
import { validName, authError, type Role } from "@/features/auth/validation";
import { isValidPhoneNumber, normalizePhoneNumber } from "@/features/profile/phone";

type RoleCardProps = {
  role: Role;
  title: string;
  description: string;
  selected: boolean;
  narrow: boolean;
  compact: boolean;
  busy: boolean;
  onPress: () => void;
};

function RoleIcon({ role }: { role: Role }) {
  return (
    <View style={styles.iconTile}>
      <View style={styles.iconCanvas}>
        {role === "senior" ? (
          <>
            <View style={styles.seniorHead} />
            <View style={styles.seniorBody} />
          </>
        ) : (
          <>
            <View style={[styles.familyHead, styles.familyHeadLeft]} />
            <View style={[styles.familyHead, styles.familyHeadRight]} />
            <View style={[styles.familyBody, styles.familyBodyLeft]} />
            <View style={[styles.familyBody, styles.familyBodyRight]} />
          </>
        )}
      </View>
    </View>
  );
}

function RoleCard({
  role,
  title,
  description,
  selected,
  narrow,
  compact,
  busy,
  onPress,
}: RoleCardProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={description}
      accessibilityState={{ selected }}
      disabled={busy}
      onPress={onPress}
      android_ripple={{ color: "#DCEFED" }}
      style={({ pressed }) => [
        styles.roleCard,
        narrow && styles.roleCardNarrow,
        compact && styles.roleCardCompact,
        selected && styles.roleCardSelected,
        pressed && styles.roleCardPressed,
      ]}
    >
      <RoleIcon role={role} />

      <View style={styles.roleCopy}>
        <Text style={styles.roleTitle}>{title}</Text>
        <Text style={styles.roleDescription}>{description}</Text>
      </View>

      <View
        style={[
          styles.selectionIndicator,
          selected && styles.selectionIndicatorSelected,
        ]}
      >
        {selected ? (
          <Text style={styles.selectionCheck}>✓</Text>
        ) : null}
      </View>
    </Pressable>
  );
}

export default function Complete() {
  const { user, refresh, logout } = useAuth();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [role, setRole] = useState<Role | null>(null);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const { width, height } = useWindowDimensions();

  const narrow = width < 360;
  const compact = height < 720;

  async function submit() {
    if (lock.current || !user) return;

    if (!validName(name) || !role || !isValidPhoneNumber(phone)) {
      Alert.alert("Hồ sơ", "Vui lòng nhập họ tên, số điện thoại hợp lệ và chọn vai trò.");
      return;
    }

    lock.current = true;
    setBusy(true);

    try {
      await completeProfile(user, name, role, normalizePhoneNumber(phone));
      await refresh();
    } catch (e) {
      Alert.alert("Hồ sơ", authError(e));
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
          contentContainerStyle={[
            styles.content,
            narrow && styles.contentNarrow,
            compact && styles.contentCompact,
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.headingGroup}>
            <Text accessibilityRole="header" style={[styles.title, compact && styles.titleCompact]}>
              Hoàn tất hồ sơ
            </Text>
            <Text style={styles.description}>
              Tài khoản đã xác thực nhưng chưa có hồ sơ. Vui lòng bổ sung thông tin.
            </Text>
          </View>

          <View style={styles.emailSection}>
            <Text style={styles.fieldLabel}>Email tài khoản</Text>
            <View style={styles.emailCard}>
              <View style={styles.emailIcon}>
                <Text style={styles.emailIconText}>✉</Text>
              </View>
              <Text style={styles.emailText}>
                {user?.email ?? ""}
              </Text>
            </View>
          </View>

          <View style={styles.formSection}>
            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>Họ và tên</Text>
              <TextInput
                style={[styles.input, narrow && styles.inputNarrow]}
                value={name}
                onChangeText={setName}
                placeholder="Nhập họ và tên"
                placeholderTextColor={colors.muted}
                maxLength={120}
              />
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>Số điện thoại</Text>
              <TextInput
                style={[styles.input, narrow && styles.inputNarrow]}
                value={phone}
                onChangeText={setPhone}
                placeholder="0912 345 678"
                placeholderTextColor={colors.muted}
                keyboardType="phone-pad"
                textContentType="telephoneNumber"
                autoComplete="tel"
                maxLength={20}
              />
              <Text style={styles.description}>
                Số điện thoại được lưu trong hồ sơ để người thân có thể liên hệ.
              </Text>
            </View>

            <View style={styles.roleSection}>
              <Text style={styles.sectionLabel}>CHỌN VAI TRÒ CỦA BẠN</Text>

              <View style={styles.roleList}>
                <RoleCard
                  role="senior"
                  title="Người cao tuổi"
                  description="Quản lý thuốc và xác nhận uống thuốc hằng ngày."
                  selected={role === "senior"}
                  narrow={narrow}
                  compact={compact}
                  busy={busy}
                  onPress={() => setRole("senior")}
                />

                <RoleCard
                  role="family"
                  title="Người thân"
                  description="Theo dõi lịch uống thuốc và hỗ trợ chăm sóc."
                  selected={role === "family"}
                  narrow={narrow}
                  compact={compact}
                  busy={busy}
                  onPress={() => setRole("family")}
                />
              </View>
            </View>
          </View>

          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={submit}
            style={({ pressed }) => [
              styles.primaryButton,
              busy && styles.primaryButtonDisabled,
              pressed && !busy && styles.primaryButtonPressed,
            ]}
          >
            <Text style={styles.primaryButtonText}>
              {busy ? "Đang lưu..." : "Hoàn tất"}
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Đăng xuất"
            onPress={() => {
              if (!busy) {
                void logout().catch(e => Alert.alert("Đăng xuất", authError(e)));
              }
            }}
            style={({ pressed }) => [
              styles.logoutButton,
              pressed && styles.logoutButtonPressed,
            ]}
          >
            <Text style={styles.logoutText}>Đăng xuất</Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },

  flex: {
    flex: 1,
  },

  content: {
    flexGrow: 1,
    width: "100%",
    maxWidth: 560,
    alignSelf: "center",
    paddingHorizontal: 24,
    paddingTop: 10,
    paddingBottom: 24,
    gap: 18,
  },

  contentNarrow: {
    paddingHorizontal: 18,
    gap: 15,
  },

  contentCompact: {
    paddingTop: 6,
    paddingBottom: 18,
    gap: 14,
  },

  headingGroup: {
    gap: 6,
  },

  title: {
    color: colors.text,
    fontSize: 28,
    lineHeight: 36,
    fontWeight: "800",
  },

  titleCompact: {
    fontSize: 26,
    lineHeight: 33,
  },

  description: {
    color: colors.muted,
    fontSize: 15,
    lineHeight: 23,
  },

  emailSection: {
    gap: 7,
  },

  fieldLabel: {
    color: colors.text,
    fontSize: 15,
    lineHeight: 21,
    fontWeight: "600",
  },

  emailCard: {
    minHeight: 58,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 15,
    paddingHorizontal: 13,
    paddingVertical: 10,
    gap: 11,
  },

  emailIcon: {
    width: 34,
    height: 34,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 11,
    backgroundColor: colors.soft,
  },

  emailIconText: {
    color: colors.primary,
    fontSize: 19,
    lineHeight: 23,
    fontWeight: "700",
  },

  emailText: {
    flex: 1,
    flexShrink: 1,
    minWidth: 0,
    color: colors.text,
    fontSize: 15,
    lineHeight: 21,
    fontWeight: "600",
  },

  formSection: {
    gap: 17,
  },

  fieldGroup: {
    gap: 8,
  },

  input: {
    width: "100%",
    minHeight: 56,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 15,
    paddingHorizontal: 16,
    paddingVertical: 13,
    color: colors.text,
    fontSize: 16,
  },

  inputNarrow: {
    paddingHorizontal: 13,
  },

  roleSection: {
    gap: 10,
  },

  sectionLabel: {
    color: colors.primary,
    fontSize: 12,
    lineHeight: 18,
    fontWeight: "800",
    letterSpacing: 0.8,
  },

  roleList: {
    gap: 11,
  },

  roleCard: {
    minHeight: 104,
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1.5,
    borderRadius: 19,
    paddingHorizontal: 14,
    paddingVertical: 14,
    gap: 12,
    shadowColor: "#18343D",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.045,
    shadowRadius: 7,
    elevation: 1,
  },

  roleCardNarrow: {
    paddingHorizontal: 11,
    gap: 9,
  },

  roleCardCompact: {
    minHeight: 96,
    paddingVertical: 12,
  },

  roleCardSelected: {
    backgroundColor: colors.soft,
    borderColor: colors.primary,
    borderWidth: 2,
    shadowOpacity: 0.025,
    elevation: 0,
  },

  roleCardPressed: {
    opacity: 0.92,
  },

  iconTile: {
    width: 52,
    height: 52,
    flexShrink: 0,
    borderRadius: 15,
    backgroundColor: colors.soft,
    alignItems: "center",
    justifyContent: "center",
  },

  iconCanvas: {
    width: 36,
    height: 36,
    position: "relative",
  },

  seniorHead: {
    position: "absolute",
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: colors.primary,
    top: 1,
    alignSelf: "center",
  },

  seniorBody: {
    position: "absolute",
    width: 29,
    height: 18,
    borderTopLeftRadius: 15,
    borderTopRightRadius: 15,
    borderBottomLeftRadius: 5,
    borderBottomRightRadius: 5,
    backgroundColor: colors.primary,
    bottom: 1,
    alignSelf: "center",
  },

  familyHead: {
    position: "absolute",
    width: 13,
    height: 13,
    borderRadius: 7,
    backgroundColor: colors.primary,
    top: 3,
  },

  familyHeadLeft: {
    left: 4,
  },

  familyHeadRight: {
    right: 4,
  },

  familyBody: {
    position: "absolute",
    width: 20,
    height: 15,
    borderTopLeftRadius: 11,
    borderTopRightRadius: 11,
    borderBottomLeftRadius: 5,
    borderBottomRightRadius: 5,
    backgroundColor: colors.primary,
    bottom: 1,
  },

  familyBodyLeft: {
    left: 0,
  },

  familyBodyRight: {
    right: 0,
  },

  roleCopy: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },

  roleTitle: {
    color: colors.text,
    fontSize: 17,
    lineHeight: 23,
    fontWeight: "700",
  },

  roleDescription: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 19,
  },

  selectionIndicator: {
    width: 25,
    height: 25,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 13,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },

  selectionIndicatorSelected: {
    borderColor: colors.primary,
    backgroundColor: colors.primary,
  },

  selectionCheck: {
    color: colors.white,
    fontSize: 15,
    lineHeight: 18,
    fontWeight: "800",
  },

  primaryButton: {
    minHeight: 56,
    borderRadius: 16,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 1,
    paddingHorizontal: 18,
  },

  primaryButtonDisabled: {
    opacity: 0.65,
  },

  primaryButtonPressed: {
    backgroundColor: colors.primaryDark,
  },

  primaryButtonText: {
    color: colors.white,
    fontSize: 18,
    fontWeight: "800",
  },

  logoutButton: {
    minHeight: 44,
    alignSelf: "center",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
  },

  logoutButtonPressed: {
    opacity: 0.6,
  },

  logoutText: {
    color: colors.muted,
    fontSize: 15,
    fontWeight: "600",
  },
});
