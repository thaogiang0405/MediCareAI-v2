import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { ChevronLeft, Check, Circle, Phone, ShieldCheck } from "lucide-react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuth } from "@/features/auth/AuthProvider";
import {
  connectionErrorMessage,
  watchConnections,
  type ConnectionRecord,
} from "@/features/connection/connection";
import {
  getConnectedFamilyPhone,
  saveEmergencyContact,
  watchEmergencyContact,
  type EmergencyContact,
} from "@/features/emergency/emergencyContact";
import { colors } from "@/theme";

export default function EmergencyContactScreen() {
  const router = useRouter();
  const { user, profile } = useAuth();
  const [connections, setConnections] = useState<ConnectionRecord[] | null>(null);
  const [contact, setContact] = useState<EmergencyContact | null>(null);
  const [selectedConnectionId, setSelectedConnectionId] = useState("");
  const [selectedPhone, setSelectedPhone] = useState<string | null>(null);
  const [phoneLoading, setPhoneLoading] = useState(false);
  const [phoneError, setPhoneError] = useState("");
  const [connectionError, setConnectionError] = useState("");
  const [contactError, setContactError] = useState("");
  const [saving, setSaving] = useState(false);
  const [retry, setRetry] = useState(0);

  const uid = user?.uid;
  const role = profile?.role;

  useEffect(() => {
    if (!uid || role !== "senior") return;

    const stopConnections = watchConnections(
      uid,
      "senior",
      value => {
        setConnections(value);
        setConnectionError("");
      },
      error => {
        setConnections(null);
        setConnectionError(connectionErrorMessage(error));
      },
      () => setConnections(null),
    );

    const stopContact = watchEmergencyContact(
      uid,
      value => {
        setContact(value);
        setContactError("");
        if (value) {
          setSelectedConnectionId(value.connectionId);
          setSelectedPhone(null);
          setPhoneError("");
          setPhoneLoading(true);
        } else {
          setSelectedConnectionId("");
          setSelectedPhone(null);
          setPhoneError("");
          setPhoneLoading(false);
        }
      },
      error => {
        setContactError(error.message || "Chưa tải được liên hệ khẩn cấp.");
      },
    );

    return () => {
      stopConnections();
      stopContact();
    };
  }, [uid, role, retry]);



  const selectedConnection = connections?.find(
    item => item.id === selectedConnectionId && item.status === "connected",
  ) ?? null;

  useEffect(() => {
    if (!user || !profile || profile.role !== "senior" || !selectedConnection) return;

    let active = true;
    void getConnectedFamilyPhone(user, profile, selectedConnection)
      .then(phoneNumber => {
        if (!active) return;
        setSelectedPhone(phoneNumber);
        if (!phoneNumber) {
          setPhoneError(
            "Người thân chưa cập nhật số điện thoại hợp lệ trong Hồ sơ. Vui lòng nhờ họ mở Hồ sơ và bổ sung số điện thoại.",
          );
        } else {
          setPhoneError("");
        }
      })
      .catch(error => {
        if (!active) return;
        setPhoneError(
          error instanceof Error
            ? error.message
            : "Chưa kiểm tra được số điện thoại trong hồ sơ người thân.",
        );
        setSelectedPhone(null);
      })
      .finally(() => {
        if (active) setPhoneLoading(false);
      });

    return () => {
      active = false;
    };
  }, [user, profile, selectedConnection, retry]);

  if (!user || !profile || profile.role !== "senior") return null;

  async function save() {
    if (!user || !profile || profile.role !== "senior") {
      Alert.alert("Phiên đăng nhập", "Vui lòng đăng nhập lại để lưu liên hệ khẩn cấp.");
      return;
    }
    if (!selectedConnection) {
      Alert.alert("Chọn người thân", "Vui lòng chọn một người thân đang kết nối.");
      return;
    }
    if (!selectedPhone) {
      Alert.alert("Thiếu số điện thoại", "Người thân cần bổ sung số điện thoại trong mục Hồ sơ trước khi được chọn làm liên hệ khẩn cấp.");
      return;
    }
    if (saving) return;

    setSaving(true);
    try {
      await saveEmergencyContact(user, profile, selectedConnection);
      Alert.alert(
        "Đã lưu liên hệ",
        "Đã chọn " + selectedConnection.familyDisplayName + " làm người nhận cuộc gọi khẩn cấp.",
        [{ text: "Đóng", onPress: () => router.back() }],
      );
    } catch (error) {
      Alert.alert(
        "Chưa lưu được",
        error instanceof Error ? error.message : "Vui lòng thử lại.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "bottom"]}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Quay lại"
          onPress={() => router.back()}
          style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}
        >
          <ChevronLeft size={27} color={colors.primary} />
          <Text style={styles.backText}>Quay lại</Text>
        </Pressable>

        <View style={styles.heading}>
          <View style={styles.headingIcon}>
            <ShieldCheck size={30} color={colors.primary} />
          </View>
          <Text style={styles.title}>Liên hệ khẩn cấp</Text>
          <Text style={styles.subtitle}>Chọn người thân để gọi khi cần giúp đỡ.</Text>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>1. Chọn người thân</Text>

          {connections === null ? (
            <View style={styles.stateBox}>
              <ActivityIndicator color={colors.primary} size="large" />
              <Text style={styles.stateText}>
                {connectionError || "Đang tải danh sách người thân..."}
              </Text>
              {!!connectionError && (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setConnections(null);
                    setConnectionError("");
                    setRetry(value => value + 1);
                  }}
                  style={styles.retryButton}
                >
                  <Text style={styles.retryText}>Thử lại</Text>
                </Pressable>
              )}
            </View>
          ) : connections.length === 0 ? (
            <View style={styles.emptyBox}>
              <UsersIcon />
              <Text style={styles.emptyTitle}>Chưa có người thân kết nối</Text>
              <Text style={styles.stateText}>
                Hãy kết nối với người thân trước khi cài đặt cuộc gọi khẩn cấp.
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => router.replace("/home/senior")}
                style={styles.secondaryButton}
              >
                <Text style={styles.secondaryButtonText}>Về trang chủ</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.peopleList}>
              {connections.map(item => {
                const selected = selectedConnectionId === item.id;
                return (
                  <Pressable
                    key={item.id}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected }}
                    accessibilityLabel={item.familyDisplayName}
                    onPress={() => {
                      if (selectedConnectionId !== item.id) {
                        setSelectedConnectionId(item.id);
                        setSelectedPhone(null);
                        setPhoneError("");
                        setPhoneLoading(true);
                      }
                    }}
                    style={({ pressed }) => [
                      styles.personRow,
                      selected && styles.personSelected,
                      pressed && styles.pressed,
                    ]}
                  >
                    <View style={styles.avatar}>
                      <Text style={styles.avatarText}>
                        {item.familyDisplayName.trim().charAt(0).toUpperCase()}
                      </Text>
                    </View>
                    <View style={styles.personCopy}>
                      <Text style={styles.personName}>{item.familyDisplayName}</Text>
                      <Text style={styles.personStatus}>Đã kết nối</Text>
                    </View>
                    {selected ? (
                      <Check size={27} color={colors.primary} strokeWidth={3} />
                    ) : (
                      <Circle size={25} color="#8A9BA0" strokeWidth={2} />
                    )}
                  </Pressable>
                );
              })}
            </View>
          )}
        </View>

        {selectedConnection && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>2. Số điện thoại trong hồ sơ</Text>
            <View style={styles.phoneValueRow}>
              <Phone size={24} color={colors.primary} />
              <Text style={styles.phoneValueText}>
                {phoneLoading ? "Đang kiểm tra..." : selectedPhone ?? "Chưa cập nhật"}
              </Text>
            </View>
            <Text style={styles.hint}>
              Số điện thoại được lấy trực tiếp từ Hồ sơ của người thân, không cần nhập lại ở đây.
            </Text>
            {!!phoneError && (
              <View style={styles.warningBox}>
                <Text style={styles.warningText}>{phoneError}</Text>
              </View>
            )}
          </View>
        )}

        {!!contactError && (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{contactError}</Text>
          </View>
        )}

        {contact && connections && !connections.some(item => item.id === contact.connectionId) && (
          <View style={styles.warningBox}>
            <Text style={styles.warningText}>
              Người thân đã chọn không còn kết nối. Vui lòng chọn lại người nhận cuộc gọi.
            </Text>
          </View>
        )}

        {selectedConnection && selectedPhone && !phoneLoading && (
          <Pressable
            accessibilityRole="button"
            disabled={saving}
            onPress={() => void save()}
            style={({ pressed }) => [
              styles.saveButton,
              pressed && !saving && styles.pressed,
              saving && styles.disabled,
            ]}
          >
            {saving ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <Check size={24} color="#FFFFFF" strokeWidth={3} />
            )}
            <Text style={styles.saveButtonText}>
              {saving ? "Đang lưu..." : "Lưu liên hệ khẩn cấp"}
            </Text>
          </Pressable>
        )}

        <Text style={styles.footerNote}>
          Khi nhấn giữ đủ 2 giây, MediCare AI sẽ lấy số mới nhất từ Hồ sơ của người thân và mở trình gọi điện. Ông/bà vẫn xác nhận cuộc gọi trên điện thoại.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

function UsersIcon() {
  return (
    <View style={styles.emptyIcon}>
      <Text style={styles.emptyIconText}>♡</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    width: "100%",
    maxWidth: 560,
    alignSelf: "center",
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 30,
    gap: 20,
  },
  backButton: {
    minHeight: 48,
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
  },
  backText: {
    color: colors.primary,
    fontSize: 18,
    fontWeight: "800",
  },
  heading: {
    gap: 8,
  },
  headingIcon: {
    width: 58,
    height: 58,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.soft,
  },
  title: {
    color: colors.text,
    fontSize: 31,
    lineHeight: 39,
    fontWeight: "900",
  },
  subtitle: {
    color: colors.muted,
    fontSize: 18,
    lineHeight: 26,
  },
  section: {
    gap: 12,
  },
  sectionTitle: {
    color: colors.text,
    fontSize: 21,
    lineHeight: 28,
    fontWeight: "900",
  },
  peopleList: {
    gap: 10,
  },
  personRow: {
    minHeight: 82,
    flexDirection: "row",
    alignItems: "center",
    gap: 13,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 17,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  personSelected: {
    borderColor: colors.primary,
    backgroundColor: colors.soft,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 16,
    backgroundColor: colors.soft,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: {
    color: colors.primaryDark,
    fontSize: 22,
    fontWeight: "900",
  },
  personCopy: {
    flex: 1,
    gap: 3,
  },
  personName: {
    color: colors.text,
    fontSize: 20,
    lineHeight: 26,
    fontWeight: "900",
  },
  personStatus: {
    color: colors.muted,
    fontSize: 16,
    lineHeight: 21,
  },
  phoneValueRow: {
    minHeight: 66,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: 16,
    backgroundColor: colors.surface,
  },
  phoneValueText: {
    flex: 1,
    color: colors.text,
    fontSize: 19,
    lineHeight: 26,
    fontWeight: "800",
  },
  hint: {
    color: colors.muted,
    fontSize: 16,
    lineHeight: 23,
  },
  stateBox: {
    minHeight: 120,
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    padding: 16,
    borderRadius: 17,
    backgroundColor: colors.surface,
  },
  stateText: {
    color: colors.muted,
    fontSize: 17,
    lineHeight: 24,
    textAlign: "center",
  },
  retryButton: {
    minHeight: 46,
    justifyContent: "center",
    paddingHorizontal: 18,
    borderRadius: 12,
    backgroundColor: colors.soft,
  },
  retryText: {
    color: colors.primaryDark,
    fontSize: 17,
    fontWeight: "800",
  },
  emptyBox: {
    alignItems: "center",
    gap: 10,
    padding: 20,
    borderRadius: 17,
    backgroundColor: colors.surface,
  },
  emptyIcon: {
    width: 56,
    height: 56,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.soft,
  },
  emptyIconText: {
    color: colors.primary,
    fontSize: 35,
    fontWeight: "800",
  },
  emptyTitle: {
    color: colors.text,
    fontSize: 20,
    lineHeight: 26,
    fontWeight: "900",
    textAlign: "center",
  },
  secondaryButton: {
    minHeight: 52,
    justifyContent: "center",
    paddingHorizontal: 20,
    borderRadius: 14,
    backgroundColor: colors.primary,
  },
  secondaryButtonText: {
    color: "#FFFFFF",
    fontSize: 18,
    fontWeight: "900",
  },
  saveButton: {
    minHeight: 64,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    paddingHorizontal: 16,
    borderRadius: 17,
    backgroundColor: colors.primary,
  },
  saveButtonText: {
    color: "#FFFFFF",
    fontSize: 19,
    fontWeight: "900",
  },
  disabled: {
    opacity: 0.6,
  },
  warningBox: {
    padding: 14,
    borderRadius: 14,
    backgroundColor: "#FFF4E5",
  },
  warningText: {
    color: "#87520C",
    fontSize: 16,
    lineHeight: 23,
    fontWeight: "700",
  },
  errorBox: {
    padding: 14,
    borderRadius: 14,
    backgroundColor: "#FFF0EF",
  },
  errorText: {
    color: "#A3342B",
    fontSize: 16,
    lineHeight: 23,
  },
  footerNote: {
    color: colors.muted,
    fontSize: 15,
    lineHeight: 22,
    textAlign: "center",
  },
  pressed: {
    opacity: 0.78,
  },
});
