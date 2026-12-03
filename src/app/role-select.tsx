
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

type UserRole = "senior" | "family";

function RoleIcon({ role }: { role: UserRole }) {
  return (
    <View style={styles.iconTile}>
      <View style={styles.personIcon}>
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

export default function RoleSelectionScreen() {
  const router = useRouter();
  const { width, height } = useWindowDimensions();

  const narrow = width < 360;
  const compact = height < 720;

  const selectRole = (role: UserRole) => {
    router.push({
      pathname: "/auth/register",
      params: { role },
    });
  };

  const renderRoleCard = (
    role: UserRole,
    title: string,
    description: string,
  ) => (
    <Pressable
      key={role}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${description}`}
      accessibilityHint="Nhấn để tiếp tục đăng ký tài khoản"
      onPress={() => selectRole(role)}
      android_ripple={{ color: "#DCEFED" }}
      style={({ pressed }) => [
        styles.roleCard,
        narrow && styles.roleCardNarrow,
        compact && styles.roleCardCompact,
        pressed && styles.roleCardPressed,
      ]}
    >
      {({ pressed }) => (
        <>
          <RoleIcon role={role} />

          <View style={styles.roleContent}>
            <Text style={styles.roleTitle}>{title}</Text>

            <Text style={styles.roleDescription}>
              {description}
            </Text>
          </View>

          <View
            style={[
              styles.arrowContainer,
              pressed && styles.arrowContainerPressed,
            ]}
          >
            <Text
              style={[
                styles.arrow,
                pressed && styles.arrowPressed,
              ]}
            >
              {pressed ? "✓" : "›"}
            </Text>
          </View>
        </>
      )}
    </Pressable>
  );

  return (
    <SafeAreaView
      style={styles.safeArea}
      edges={["top", "bottom"]}
    >
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingHorizontal: narrow ? 18 : 24 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View
          style={[
            styles.container,
            compact && styles.containerCompact,
          ]}
        >
          {/* BACK BUTTON */}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Quay lại"
            onPress={() => router.back()}
            hitSlop={8}
            style={({ pressed }) => [
              styles.backButton,
              pressed && styles.backPressed,
            ]}
          >
            <Text style={styles.backArrow}>‹</Text>
            <Text style={styles.backText}>Quay lại</Text>
          </Pressable>

          {/* TITLE */}
          <View
            style={[
              styles.introduction,
              compact && styles.introductionCompact,
            ]}
          >
            <Text style={[styles.title, narrow && styles.titleNarrow]}>
              Bạn sử dụng MediCare AI{"\n"}với vai trò nào?
            </Text>

            <Text style={styles.description}>
              Chọn vai trò phù hợp để bắt đầu sử dụng ứng dụng.
            </Text>
          </View>

          {/* ROLE OPTIONS */}
          <View style={styles.roleList}>
            {renderRoleCard(
              "senior",
              "Người cao tuổi",
              "Quản lý thuốc, theo dõi lịch uống và xác nhận uống thuốc hằng ngày.",
            )}

            {renderRoleCard(
              "family",
              "Người thân",
              "Theo dõi lịch uống thuốc, nhận thông báo và đồng hành chăm sóc người thân.",
            )}
          </View>

          {/* HELPER TEXT */}
          <Text style={styles.helperText}>
            Chọn vai trò phù hợp để tiếp tục tạo tài khoản.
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
    paddingTop: 4,
    paddingBottom: 20,
  },

  containerCompact: {
    paddingTop: 0,
    paddingBottom: 14,
  },

  // BACK BUTTON
  backButton: {
    minHeight: 44,
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 4,
    marginBottom: 10,
    gap: 3,
  },

  backArrow: {
    color: colors.primary,
    fontSize: 29,
    lineHeight: 32,
    fontWeight: "500",
  },

  backText: {
    color: colors.primary,
    fontSize: 16,
    fontWeight: "700",
  },

  backPressed: {
    opacity: 0.6,
  },

  // INTRODUCTION
  introduction: {
    gap: 7,
    marginBottom: 16,
  },

  introductionCompact: {
    marginBottom: 13,
  },

  title: {
    color: colors.text,
    fontSize: 23,
    lineHeight: 31,
    fontWeight: "800",
  },

  titleNarrow: {
    fontSize: 20,
    lineHeight: 28,
  },

  description: {
    color: colors.muted,
    fontSize: 15,
    lineHeight: 22,
  },

  // ROLE CARDS
  roleList: {
    gap: 12,
  },

  roleCard: {
    minHeight: 120,
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderColor: colors.border,
    borderWidth: 1.5,
    borderRadius: 20,
    paddingHorizontal: 15,
    paddingVertical: 16,
    gap: 12,

    shadowColor: "#17383D",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 1,
  },

  roleCardNarrow: {
    paddingHorizontal: 11,
    gap: 10,
  },

  roleCardCompact: {
    paddingVertical: 14,
  },

  roleCardPressed: {
    backgroundColor: "#E8F5F3",
    borderColor: colors.primary,
    shadowOpacity: 0.02,
    elevation: 0,
  },

  // ICON
  iconTile: {
    width: 56,
    height: 56,
    flexShrink: 0,
    borderRadius: 16,
    backgroundColor: "#E7F3F1",
    alignItems: "center",
    justifyContent: "center",
  },

  personIcon: {
    width: 36,
    height: 36,
    position: "relative",
  },

  // SENIOR ICON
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

  // FAMILY ICON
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

  // CARD CONTENT
  roleContent: {
    flex: 1,
    minWidth: 0,
    gap: 5,
  },

  roleTitle: {
    color: colors.text,
    fontSize: 18,
    lineHeight: 25,
    fontWeight: "800",
  },

  roleDescription: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 21,
  },

  // ARROW / PRESS FEEDBACK
  arrowContainer: {
    width: 40,
    height: 44,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 22,
  },

  arrowContainerPressed: {
    backgroundColor: "#D7EFEB",
  },

  arrow: {
    color: colors.primary,
    fontSize: 30,
    lineHeight: 36,
    fontWeight: "600",
  },

  arrowPressed: {
    fontSize: 23,
  },

  // HELPER TEXT
  helperText: {
    marginTop: 12,
    color: colors.muted,
    fontSize: 13,
    lineHeight: 20,
    textAlign: "center",
  },
});
