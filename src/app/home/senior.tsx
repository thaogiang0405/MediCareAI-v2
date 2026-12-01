import { useState } from "react";
import { Bell, HeartPulse, Pill, Sparkles, Users } from "lucide-react-native";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useAuth } from "@/features/auth/AuthProvider";
import { colors } from "@/theme";
import SeniorConnectionPanel from "@/features/connection/SeniorConnectionPanel";
import MedicationPanel from "@/features/medication/MedicationPanel";
import ScheduleHomeCard from "@/features/medication/ScheduleHomeCard";

type DashboardPanel = "medications" | "updates" | "connections" | null;

export default function SeniorHomeScreen() {
  const router = useRouter();
  const { profile } = useAuth();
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
            accessibilityLabel="Mở hồ sơ cá nhân và đăng xuất"
            onPress={() => router.push("/profile")}
            style={({ pressed }) => [styles.profileButton, pressed && styles.pressed]}
          >
            <Text style={styles.profileButtonText}>Hồ sơ</Text>
          </Pressable>
        </View>

        <View style={styles.greeting}>
          <Text style={styles.greetingTitle}>
            Xin chào, {profile?.fullName?.trim() || "bạn"}!
          </Text>
          <Text style={styles.greetingDescription}>
            Chúc bạn một ngày vui khỏe và bình an.
          </Text>
        </View>

        <ScheduleHomeCard />

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Truy cập nhanh</Text>
          <Text style={styles.sectionCaption}>Các chức năng chính</Text>
        </View>

        <View style={styles.featureGrid}>
          <QuickAction
            icon={Pill}
            title="Thuốc của tôi"
            description="Danh sách thuốc và ảnh đơn thuốc."
            expanded={activePanel === "medications"}
            onPress={() => togglePanel("medications")}
          />
          <QuickAction
            icon={HeartPulse}
            title="Theo dõi sức khỏe"
            description="Ghi nhận chỉ số và xem lịch sử."
            onPress={() => router.push("/health")}
          />
          <QuickAction
            icon={Sparkles}
            title="Trợ lý MediCare AI"
            description="Hỏi đáp và hỗ trợ sử dụng ứng dụng."
            onPress={() => router.push("/ai-assistant")}
          />
          <QuickAction
            icon={Users}
            title="Người thân"
            description="Xem và quản lý kết nối gia đình."
            expanded={activePanel === "connections"}
            onPress={() => togglePanel("connections")}
          />
        </View>

        <QuickAction
          wide
          icon={Bell}
          title="Thông tin từ người thân"
          description="Xem thông báo thuốc và đề xuất cần bạn xem xét."
          expanded={activePanel === "updates"}
          onPress={() => togglePanel("updates")}
        />

        {activePanel === "medications" && (
          <MedicationPanel compact view="medications" />
        )}
        {activePanel === "updates" && (
          <MedicationPanel compact view="updates" />
        )}
        {activePanel === "connections" && <SeniorConnectionPanel />}
      </ScrollView>
    </SafeAreaView>
  );
}

function QuickAction({
  icon: Icon,
  title,
  description,
  onPress,
  expanded = false,
  wide = false,
}: {
  icon: typeof Pill;
  title: string;
  description: string;
  onPress: () => void;
  expanded?: boolean;
  wide?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title + ". " + description}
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
            <Icon size={21} color={colors.primary} strokeWidth={2} />
          </View>
          <View style={styles.featureCopy}>
            <Text style={styles.featureTitle}>{title}</Text>
            <Text style={styles.featureDescription}>{description}</Text>
          </View>
          <Text style={styles.featureArrow}>{expanded ? "⌃" : "›"}</Text>
        </>
      ) : (
        <>
          <View style={styles.featureTop}>
            <View style={styles.iconCircle}>
              <Icon size={21} color={colors.primary} strokeWidth={2} />
            </View>
            <Text style={styles.featureArrow}>{expanded ? "⌃" : "›"}</Text>
          </View>
          <Text style={styles.featureTitle}>{title}</Text>
          <Text style={styles.featureDescription}>{description}</Text>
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
    gap: 14,
  },
  header: {
    minHeight: 42,
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
  },
  brandMark: {
    width: 34,
    height: 34,
    borderRadius: 11,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  brandSymbol: {
    color: colors.white,
    fontSize: 20,
    fontWeight: "800",
  },
  brandName: {
    color: colors.primary,
    fontSize: 18,
    fontWeight: "800",
    flex: 1,
  },
  profileButton: {
    minHeight: 42,
    justifyContent: "center",
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  profileButtonText: {
    color: colors.primaryDark,
    fontSize: 14,
    fontWeight: "700",
  },
  greeting: {
    gap: 3,
  },
  greetingTitle: {
    color: colors.text,
    fontSize: 24,
    lineHeight: 31,
    fontWeight: "800",
  },
  greetingDescription: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 20,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 2,
  },
  sectionTitle: {
    color: colors.text,
    fontSize: 19,
    fontWeight: "800",
  },
  sectionCaption: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: "600",
  },
  featureGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  featureCard: {
    width: "48%",
    minWidth: 132,
    flexGrow: 1,
    minHeight: 132,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 17,
    padding: 13,
    gap: 8,
  },
  featureCardWide: {
    width: "100%",
    minWidth: 0,
    minHeight: 76,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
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
    width: 38,
    height: 38,
    borderRadius: 13,
    backgroundColor: colors.soft,
    alignItems: "center",
    justifyContent: "center",
  },
  featureCopy: {
    flex: 1,
    gap: 3,
  },
  featureTitle: {
    color: colors.text,
    fontSize: 16,
    lineHeight: 21,
    fontWeight: "800",
  },
  featureDescription: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 18,
  },
  featureArrow: {
    color: colors.primary,
    fontSize: 25,
    lineHeight: 29,
    fontWeight: "600",
  },
  pressed: {
    opacity: 0.78,
  },
});
