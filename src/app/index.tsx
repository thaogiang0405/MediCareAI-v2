
import { useRouter } from "expo-router";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { colors } from "@/theme";

export default function WelcomeScreen() {
  const router = useRouter();
  const { height, width } = useWindowDimensions();

  const compact = height < 720;
  const narrow = width < 360;

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "bottom"]}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View
          style={[
            styles.container,
            compact && styles.containerCompact,
            { paddingHorizontal: narrow ? 18 : 24 },
          ]}
        >
          {/* HEADER */}
          <View style={styles.brandRow}>
            <View style={styles.brandMark}>
              <Text style={styles.brandMarkText}>✚</Text>
            </View>

            <View style={styles.brandInfo}>
              <Text style={styles.brandName}>MediCare AI</Text>
              <Text style={styles.brandCaption}>
                CHĂM SÓC SỨC KHỎE THÔNG MINH
              </Text>
            </View>
          </View>

          {/* HERO: MEDICATION & FAMILY */}
          <View
            style={[styles.hero, compact && styles.heroCompact]}
            accessible
            accessibilityLabel="Minh họa lịch uống thuốc và kết nối gia đình"
          >
            <View style={styles.heroCircle} />

            {/* Medication phone card */}
            <View style={styles.phoneCard}>
              <View style={styles.phoneHeader}>
                <View>
                  <Text style={styles.phoneEyebrow}>
                    CHĂM SÓC HẰNG NGÀY
                  </Text>
                  <Text style={styles.phoneTitle}>
                    Lịch uống thuốc
                  </Text>
                </View>

                <View style={styles.calendarIcon}>
                  <Text style={styles.calendarText}>✓</Text>
                </View>
              </View>

              {/* Medication reminder */}
              <View style={styles.medicationItem}>
                <View style={styles.pillIcon}>
                  <View style={styles.pillHalf} />
                  <View style={styles.pillOtherHalf} />
                </View>

                <View style={styles.medicationInfo}>
                  <Text style={styles.medicationName}>
                    Thuốc buổi sáng
                  </Text>
                  <Text style={styles.medicationTime}>
                    08:00 · Đúng giờ
                  </Text>
                </View>

                <View style={styles.reminderDot}>
                  <Text style={styles.reminderCheck}>✓</Text>
                </View>
              </View>

              {/* Family connection */}
              <View style={styles.familyRow}>
                <View style={styles.avatarGroup}>
                  <View style={[styles.avatar, styles.seniorAvatar]}>
                    <Text style={styles.avatarText}>Ô</Text>
                  </View>

                  <View style={[styles.avatar, styles.familyAvatar]}>
                    <Text style={styles.avatarText}>G</Text>
                  </View>
                </View>

                <View style={styles.familyInfo}>
                  <Text style={styles.familyTitle}>
                    Kết nối gia đình
                  </Text>
                  <Text style={styles.familyDescription}>
                    Cùng quan tâm, chăm sóc
                  </Text>
                </View>

                <View style={styles.connectionIcon}>
                  <Text style={styles.connectionCheck}>✓</Text>
                </View>
              </View>
            </View>

            {/* Health badge */}
            <View style={styles.heartBadge}>
              <Text style={styles.heartSymbol}>♥</Text>
              <View style={styles.heartPlus}>
                <Text style={styles.heartPlusText}>+</Text>
              </View>
            </View>
          </View>

          {/* INTRODUCTION */}
          <View style={styles.introduction}>
            <Text style={styles.eyebrow}>
              SỐNG KHỎE MỖI NGÀY
            </Text>

            <Text
              style={[
                styles.heading,
                compact && styles.headingCompact,
              ]}
            >
              Chăm sóc sức khỏe, an tâm mỗi ngày
            </Text>

            <Text style={styles.description}>
              Quản lý thuốc, nhắc nhở uống đúng giờ và kết nối gia đình
              để cùng chăm sóc sức khỏe người cao tuổi.
            </Text>
          </View>

          {/* ACTION BUTTONS */}
          <View style={styles.actions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Đăng nhập"
              onPress={() => router.push("/auth/login")}
              style={({ pressed }) => [
                styles.primaryButton,
                pressed && styles.pressed,
              ]}
            >
              <Text style={styles.primaryButtonText}>
                Đăng nhập
              </Text>

              <Text style={styles.buttonArrow}>→</Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Tạo tài khoản"
              onPress={() => router.push("/role-select")}
              style={({ pressed }) => [
                styles.secondaryButton,
                pressed && styles.pressed,
              ]}
            >
              <Text style={styles.secondaryButtonText}>
                Tạo tài khoản
              </Text>
            </Pressable>
          </View>

          {/* FOOTER */}
          <Text style={styles.footer}>
            Đồng hành chăm sóc · Kết nối yêu thương
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },

  scrollContent: {
    flexGrow: 1,
  },

  container: {
    width: "100%",
    maxWidth: 560,
    alignSelf: "center",
    flexGrow: 1,
    justifyContent: "center",
    paddingTop: 8,
    paddingBottom: 16,
    gap: 11,
  },

  containerCompact: {
    paddingTop: 5,
    paddingBottom: 12,
    gap: 9,
  },

  // HEADER
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },

  brandMark: {
    width: 43,
    height: 43,
    borderRadius: 13,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },

  brandMarkText: {
    color: colors.white,
    fontSize: 23,
    fontWeight: "900",
  },

  brandInfo: {
    flex: 1,
    gap: 1,
  },

  brandName: {
    color: colors.text,
    fontSize: 21,
    fontWeight: "800",
  },

  brandCaption: {
    color: colors.muted,
    fontSize: 9,
    fontWeight: "700",
    letterSpacing: 0.8,
  },

  // HERO
  hero: {
    height: 176,
    width: "100%",
    alignItems: "center",
    justifyContent: "center",
  },

  heroCompact: {
    height: 164,
  },

  heroCircle: {
    position: "absolute",
    width: 174,
    height: 174,
    borderRadius: 87,
    backgroundColor: colors.soft,
  },

  phoneCard: {
    width: "84%",
    maxWidth: 300,
    backgroundColor: colors.surface,
    borderRadius: 21,
    padding: 12,
    gap: 10,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: colors.primaryDark,
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.09,
    shadowRadius: 10,
    elevation: 4,
  },

  phoneHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },

  phoneEyebrow: {
    color: colors.muted,
    fontSize: 8,
    fontWeight: "800",
    letterSpacing: 0.8,
  },

  phoneTitle: {
    color: colors.text,
    fontSize: 15,
    fontWeight: "800",
    marginTop: 3,
  },

  calendarIcon: {
    width: 29,
    height: 29,
    borderRadius: 9,
    backgroundColor: colors.soft,
    alignItems: "center",
    justifyContent: "center",
  },

  calendarText: {
    color: colors.primary,
    fontSize: 17,
    fontWeight: "900",
  },

  // MEDICATION
  medicationItem: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.soft,
    padding: 8,
    borderRadius: 12,
    gap: 9,
  },

  pillIcon: {
    width: 29,
    height: 16,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: colors.primary,
    overflow: "hidden",
    flexDirection: "row",
    transform: [{ rotate: "-35deg" }],
  },

  pillHalf: {
    flex: 1,
    backgroundColor: colors.primary,
  },

  pillOtherHalf: {
    flex: 1,
    backgroundColor: colors.surface,
  },

  medicationInfo: {
    flex: 1,
    gap: 3,
  },

  medicationName: {
    color: colors.text,
    fontSize: 11,
    fontWeight: "800",
  },

  medicationTime: {
    color: colors.muted,
    fontSize: 9,
    fontWeight: "600",
  },

  reminderDot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },

  reminderCheck: {
    color: colors.white,
    fontSize: 13,
    fontWeight: "900",
  },

  // FAMILY CONNECTION
  familyRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
  },

  avatarGroup: {
    flexDirection: "row",
    alignItems: "center",
  },

  avatar: {
    width: 29,
    height: 29,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: colors.surface,
  },

  seniorAvatar: {
    backgroundColor: "#DCEFEB",
  },

  familyAvatar: {
    backgroundColor: "#F5E9D9",
    marginLeft: -8,
  },

  avatarText: {
    color: colors.primaryDark,
    fontSize: 12,
    fontWeight: "900",
  },

  familyInfo: {
    flex: 1,
    gap: 2,
  },

  familyTitle: {
    color: colors.text,
    fontSize: 10,
    fontWeight: "800",
  },

  familyDescription: {
    color: colors.muted,
    fontSize: 8,
  },

  connectionIcon: {
    width: 21,
    height: 21,
    borderRadius: 11,
    backgroundColor: colors.soft,
    alignItems: "center",
    justifyContent: "center",
  },

  connectionCheck: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: "900",
  },

  // HEALTH BADGE
  heartBadge: {
    position: "absolute",
    top: 7,
    right: 13,
    width: 38,
    height: 38,
    borderRadius: 20,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
    elevation: 3,
  },

  heartSymbol: {
    color: "#E76F73",
    fontSize: 20,
  },

  heartPlus: {
    position: "absolute",
    right: -3,
    bottom: -3,
    width: 16,
    height: 16,
    borderRadius: 9,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },

  heartPlusText: {
    color: colors.white,
    fontSize: 11,
    fontWeight: "900",
  },

  // INTRODUCTION
  introduction: {
    gap: 6,
  },

  eyebrow: {
    color: colors.primary,
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1.2,
  },

  heading: {
    color: colors.text,
    fontSize: 24,
    lineHeight: 31,
    fontWeight: "800",
  },

  headingCompact: {
    fontSize: 23,
    lineHeight: 30,
  },

  description: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 21,
  },

  // ACTIONS
  actions: {
    gap: 9,
    marginTop: 1,
  },

  primaryButton: {
    minHeight: 54,
    borderRadius: 15,
    backgroundColor: colors.primary,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 20,
  },

  primaryButtonText: {
    color: colors.white,
    fontSize: 17,
    fontWeight: "800",
  },

  buttonArrow: {
    position: "absolute",
    right: 20,
    color: colors.white,
    fontSize: 22,
    fontWeight: "700",
  },

  secondaryButton: {
    minHeight: 52,
    borderRadius: 15,
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },

  secondaryButtonText: {
    color: colors.primary,
    fontSize: 16,
    fontWeight: "800",
  },

  pressed: {
    opacity: 0.75,
  },

  // FOOTER
  footer: {
    color: colors.muted,
    fontSize: 11,
    textAlign: "center",
  },
});
