import { useEffect, useRef, useState } from "react";
import {
  Alert,
  Animated,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import {
  Bell,
  HeartPulse,
  Pill,
  PhoneCall,
  Sparkles,
  UserRound,
  Users,
} from "lucide-react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import type { User } from "firebase/auth";
import { useAuth } from "@/features/auth/AuthProvider";
import type { Profile } from "@/features/profile/profile";
import { colors } from "@/theme";
import SeniorConnectionPanel from "@/features/connection/SeniorConnectionPanel";
import MedicationPanel from "@/features/medication/MedicationPanel";
import ScheduleHomeCard from "@/features/medication/ScheduleHomeCard";
import {
  watchConnections,
  type ConnectionRecord,
} from "@/features/connection/connection";
import {
  getActiveEmergencyContact,
  watchEmergencyContact,
  type EmergencyContact,
} from "@/features/emergency/emergencyContact";

type DashboardPanel = "updates" | "connections" | null;

export default function SeniorHomeScreen() {
  const router = useRouter();
  const { user, profile } = useAuth();
  const [activePanel, setActivePanel] = useState<DashboardPanel>(null);

  function togglePanel(panel: Exclude<DashboardPanel, null>) {
    setActivePanel(current => current === panel ? null : panel);
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "bottom"]}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <View style={styles.brandMark}>
            <Text style={styles.brandSymbol}>✚</Text>
          </View>
          <Text style={styles.brandName}>MediCare AI</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Mở hồ sơ cá nhân"
            onPress={() => router.push("/profile")}
            style={({ pressed }) => [styles.profileButton, pressed && styles.pressed]}
          >
            <UserRound size={21} color={colors.primaryDark} />
            <Text style={styles.profileButtonText}>Hồ sơ</Text>
          </Pressable>
        </View>

        <View style={styles.greeting}>
          <Text style={styles.greetingTitle}>Chào ông/bà!</Text>
        </View>

        <EmergencyCallCard
          user={user}
          profile={profile}
          onConfigure={() => router.push("/emergency-contact")}
        />

        <ScheduleHomeCard />

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Chức năng</Text>
        </View>

        <View style={styles.featureGrid}>
          <QuickAction
            icon={Pill}
            title="Thuốc của tôi"
            onPress={() => router.push("/my-medications")}
          />
          <QuickAction
            icon={HeartPulse}
            title="Sức khỏe"
            onPress={() => router.push("/health")}
          />
          <QuickAction
            icon={Sparkles}
            title="Trợ lý AI"
            onPress={() => router.push("/ai-assistant")}
          />
          <QuickAction
            icon={Users}
            title="Người thân"
            expanded={activePanel === "connections"}
            onPress={() => togglePanel("connections")}
          />
        </View>

        <QuickAction
          wide
          icon={Bell}
          title="Thông báo từ người thân"
          expanded={activePanel === "updates"}
          onPress={() => togglePanel("updates")}
        />

        {activePanel === "updates" && (
          <MedicationPanel compact view="updates" />
        )}
        {activePanel === "connections" && <SeniorConnectionPanel />}
      </ScrollView>
    </SafeAreaView>
  );
}

function EmergencyCallCard({
  user,
  profile,
  onConfigure,
}: {
  user: User | null;
  profile: Profile | null;
  onConfigure: () => void;
}) {
  const [contact, setContact] = useState<EmergencyContact | null>(null);
  const [connections, setConnections] = useState<ConnectionRecord[] | null>(null);
  const [holding, setHolding] = useState(false);
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!user || profile?.role !== "senior") return;

    let stopContact: (() => void) | undefined;
    let stopConnections: (() => void) | undefined;

    try {
      stopContact = watchEmergencyContact(
        user.uid,
        setContact,
        () => setContact(null),
        () => setContact(null),
      );
      stopConnections = watchConnections(
        user.uid,
        "senior",
        setConnections,
        () => setConnections(null),
        () => setConnections(null),
      );
    } catch {
      setContact(null);
      setConnections(null);
    }

    return () => {
      stopContact?.();
      stopConnections?.();
    };
  }, [user?.uid, profile?.role]);

  const activeContact = contact && connections?.some(connection =>
    connection.id === contact.connectionId &&
    connection.familyUid === contact.contactUid &&
    connection.status === "connected"
  ) ? contact : null;

  async function callEmergencyContact() {
    setHolding(false);
    progress.stopAnimation();
    progress.setValue(1);

    if (!user || !profile || profile.role !== "senior") return;

    try {
      const savedContact = await getActiveEmergencyContact(user, profile);
      if (!savedContact) {
        Alert.alert(
          "Chưa thiết lập liên hệ",
          "Vui lòng chọn người thân và nhập số điện thoại trước khi sử dụng nút khẩn cấp.",
          [
            { text: "Để sau", style: "cancel" },
            { text: "Thiết lập", onPress: onConfigure },
          ],
        );
        return;
      }

      await Linking.openURL("tel:" + savedContact.phoneNumber);
    } catch {
      Alert.alert(
        "Không mở được cuộc gọi",
        "Vui lòng kiểm tra số điện thoại và khả năng gọi điện của thiết bị.",
      );
    }
  }

  function startHold() {
    setHolding(true);
    progress.setValue(0);
    Animated.timing(progress, {
      toValue: 1,
      duration: 2000,
      useNativeDriver: false,
    }).start();
  }

  function cancelHold() {
    setHolding(false);
    progress.stopAnimation();
    progress.setValue(0);
  }

  const progressWidth = progress.interpolate({
    inputRange: [0, 1],
    outputRange: ["0%", "100%"],
  });

  return (
    <View style={styles.emergencySection}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Gọi khẩn cấp cho người thân"
        accessibilityHint="Nhấn giữ trong 2 giây để mở trình gọi điện. Thả tay sớm để hủy."
        accessibilityActions={[{ name: "activate", label: "Gọi người thân" }]}
        onAccessibilityAction={event => {
          if (event.nativeEvent.actionName === "activate") {
            void callEmergencyContact();
          }
        }}
        delayLongPress={2000}
        onPressIn={startHold}
        onPressOut={cancelHold}
        onLongPress={() => void callEmergencyContact()}
        style={({ pressed }) => [
          styles.emergencyButton,
          pressed && styles.emergencyButtonPressed,
        ]}
      >
        <View style={styles.emergencyIcon}>
          <PhoneCall size={36} color="#FFFFFF" strokeWidth={2.7} />
        </View>
        <View style={styles.emergencyCopy}>
          <Text style={styles.emergencyTitle}>GỌI KHẨN CẤP</Text>
          <Text style={styles.emergencyInstruction}>
            {holding ? "Đang giữ nút..." : "NHẤN GIỮ 2 GIÂY"}
          </Text>
        </View>
        <View style={styles.emergencyArrow}>
          <Text style={styles.emergencyArrowText}>›</Text>
        </View>
        <View style={styles.progressTrack}>
          <Animated.View style={[styles.progressFill, { width: progressWidth }]} />
        </View>
      </Pressable>

      <View style={styles.emergencyFooter}>
        <View style={styles.contactStatus}>
          <Text style={styles.contactLabel}>Người nhận:</Text>
          <Text style={styles.contactName}>
            {connections === null
              ? "Đang kiểm tra..."
              : activeContact?.contactName ?? "Chưa thiết lập"}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Thiết lập hoặc đổi người thân khẩn cấp"
          hitSlop={8}
          onPress={onConfigure}
          style={({ pressed }) => [styles.configureButton, pressed && styles.pressed]}
        >
          <Text style={styles.configureText}>
            {activeContact ? "Thay đổi" : "Thiết lập"}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

function QuickAction({
  icon: Icon,
  title,
  onPress,
  expanded = false,
  wide = false,
}: {
  icon: typeof Pill;
  title: string;
  onPress: () => void;
  expanded?: boolean;
  wide?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={expanded ? "Thu gọn khu vực này" : "Mở khu vực này"}
      accessibilityState={{ expanded }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.featureCard,
        wide && styles.featureCardWide,
        expanded && styles.featureCardActive,
        pressed && styles.pressed,
      ]}
    >
      {wide ? (
        <>
          <View style={styles.iconCircle}>
            <Icon size={27} color={colors.primary} strokeWidth={2.2} />
          </View>
          <Text style={[styles.featureTitle, styles.featureTitleWide]}>{title}</Text>
          <Text style={styles.featureArrow}>{expanded ? "⌃" : "›"}</Text>
        </>
      ) : (
        <>
          <View style={styles.featureTop}>
            <View style={styles.iconCircle}>
              <Icon size={29} color={colors.primary} strokeWidth={2.2} />
            </View>
            <Text style={styles.featureArrow}>{expanded ? "⌃" : "›"}</Text>
          </View>
          <Text style={styles.featureTitle}>{title}</Text>
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    width: "100%",
    maxWidth: 620,
    alignSelf: "center",
    paddingHorizontal: 18,
    paddingTop: 8,
    paddingBottom: 28,
    gap: 16,
  },
  header: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  brandMark: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  brandSymbol: {
    color: colors.white,
    fontSize: 22,
    fontWeight: "900",
  },
  brandName: {
    color: colors.primary,
    fontSize: 20,
    fontWeight: "900",
    flex: 1,
  },
  profileButton: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    paddingHorizontal: 13,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  profileButtonText: {
    color: colors.primaryDark,
    fontSize: 16,
    fontWeight: "800",
  },
  greeting: {
    marginTop: 2,
    marginBottom: 1,
  },
  greetingTitle: {
    color: colors.text,
    fontSize: 32,
    lineHeight: 40,
    fontWeight: "900",
    letterSpacing: -0.5,
  },
  emergencySection: {
    gap: 9,
  },
  emergencyButton: {
    minHeight: 122,
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingHorizontal: 18,
    paddingVertical: 18,
    borderRadius: 23,
    backgroundColor: "#B42318",
    overflow: "hidden",
    borderWidth: 2,
    borderColor: "#A51E16",
  },
  emergencyButtonPressed: {
    backgroundColor: "#951B13",
  },
  emergencyIcon: {
    width: 62,
    height: 62,
    borderRadius: 21,
    backgroundColor: "rgba(255,255,255,0.16)",
    alignItems: "center",
    justifyContent: "center",
  },
  emergencyCopy: {
    flex: 1,
    gap: 7,
  },
  emergencyTitle: {
    color: "#FFFFFF",
    fontSize: 23,
    lineHeight: 29,
    fontWeight: "900",
  },
  emergencyInstruction: {
    color: "#FFFFFF",
    fontSize: 17,
    lineHeight: 23,
    fontWeight: "800",
  },
  emergencyArrow: {
    width: 28,
    alignItems: "center",
  },
  emergencyArrowText: {
    color: "#FFFFFF",
    fontSize: 38,
    lineHeight: 44,
    fontWeight: "500",
  },
  progressTrack: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: 7,
    backgroundColor: "rgba(255,255,255,0.2)",
  },
  progressFill: {
    height: 7,
    backgroundColor: "#FFFFFF",
  },
  emergencyFooter: {
    minHeight: 36,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    paddingHorizontal: 3,
  },
  contactStatus: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 5,
  },
  contactLabel: {
    color: colors.muted,
    fontSize: 15,
    lineHeight: 21,
    fontWeight: "600",
  },
  contactName: {
    color: colors.text,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: "800",
  },
  configureButton: {
    minHeight: 42,
    justifyContent: "center",
    paddingHorizontal: 10,
    borderRadius: 12,
    backgroundColor: colors.soft,
  },
  configureText: {
    color: colors.primaryDark,
    fontSize: 16,
    fontWeight: "800",
  },
  sectionHeader: {
    marginTop: 2,
  },
  sectionTitle: {
    color: colors.text,
    fontSize: 23,
    lineHeight: 30,
    fontWeight: "900",
  },
  featureGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
  },
  featureCard: {
    width: "48%",
    minWidth: 140,
    flexGrow: 1,
    minHeight: 108,
    justifyContent: "space-between",
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1.3,
    borderRadius: 19,
    padding: 15,
    gap: 10,
  },
  featureCardWide: {
    width: "100%",
    minWidth: 0,
    minHeight: 70,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-start",
    gap: 13,
  },
  featureCardActive: {
    backgroundColor: colors.soft,
    borderColor: colors.primary,
  },
  featureTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  iconCircle: {
    width: 46,
    height: 46,
    borderRadius: 15,
    backgroundColor: colors.soft,
    alignItems: "center",
    justifyContent: "center",
  },
  featureTitle: {
    color: colors.text,
    fontSize: 19,
    lineHeight: 25,
    fontWeight: "900",
  },
  featureTitleWide: {
    flex: 1,
  },
  featureArrow: {
    color: colors.primary,
    fontSize: 30,
    lineHeight: 34,
    fontWeight: "700",
  },
  pressed: {
    opacity: 0.78,
  },
});
