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
import { colors, typography } from "@/theme";

type UserRole = "senior" | "family";

function RoleIcon({ role }: { role: UserRole }) {
  return (
    <View
      style={[
        styles.iconTile,
        role === "family" && styles.iconTileFamily,
      ]}
    >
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
        role === "senior" ? styles.roleCardSenior : styles.roleCardFamily,
        narrow && styles.roleCardNarrow,
        compact && styles.roleCardCompact,
        pressed && styles.roleCardPressed,
      ]}
    >
      {({ pressed }) => (
        <>
          <RoleIcon role={role} />

          <View style={styles.roleContent}>
            <Text
              style={[
                styles.roleTitle,
                narrow && styles.roleTitleNarrow,
              ]}
            >
              {title}
            </Text>
            <Text
              style={[
                styles.roleDescription,
                narrow && styles.roleDescriptionNarrow,
              ]}
            >
              {description}
            </Text>
          </View>

          <View
            style={[
              styles.arrowContainer,
              narrow && styles.arrowContainerNarrow,
              pressed && styles.arrowContainerPressed,
            ]}
          >
            <Text style={[styles.arrow, pressed && styles.arrowPressed]}>
              {pressed ? "✓" : "›"}
            </Text>
          </View>
        </>
      )}
    </Pressable>
  );

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "bottom"]}>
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

          <View
            style={[
              styles.introduction,
              compact && styles.introductionCompact,
            ]}
          >
            <Text
              accessibilityRole="header"
              style={[styles.title, narrow && styles.titleNarrow]}
            >
              Bạn dùng MediCare AI{"\n"}với vai trò nào?
            </Text>
          </View>

          <View style={styles.roleList}>
            {renderRoleCard(
              "senior",
              "Người cao tuổi",
              "Quản lý thuốc, theo dõi sức khỏe",
            )}

            {renderRoleCard(
              "family",
              "Người thân",
              "Chăm sóc và theo dõi người thân",
            )}
          </View>

          <Text
            style={[
              styles.helperText,
              compact && styles.helperTextCompact,
            ]}
          >
            Chọn vai trò để tiếp tục.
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
    paddingTop: 8,
    paddingBottom: 24,
  },

  containerCompact: {
    paddingTop: 2,
    paddingBottom: 16,
  },

  backButton: {
    minHeight: 48,
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 4,
    marginBottom: 22,
    gap: 4,
  },

  backArrow: {
    color: colors.primary,
    fontSize: 32,
    lineHeight: 36,
    fontWeight: "500",
  },

  backText: {
    color: colors.primary,
    fontSize: 18,
    lineHeight: 26,
    fontWeight: "700",
  },

  backPressed: {
    opacity: 0.6,
  },

  introduction: {
    marginBottom: 28,
  },

  introductionCompact: {
    marginBottom: 20,
  },

  title: {
    ...typography.screenTitle,
    color: colors.text,
    letterSpacing: -0.5,
  },

  titleNarrow: {
    fontSize: 29,
    lineHeight: 37,
    letterSpacing: -0.3,
  },

  roleList: {
    gap: 16,
  },

  roleCard: {
    minHeight: 150,
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1.5,
    borderRadius: 26,
    paddingHorizontal: 16,
    paddingVertical: 18,
    gap: 14,
    shadowColor: "#17383D",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 1,
  },

  roleCardSenior: {
    backgroundColor: colors.softMint,
    borderColor: colors.borderMint,
  },

  roleCardFamily: {
    backgroundColor: colors.softWarm,
    borderColor: colors.borderWarm,
  },

  roleCardNarrow: {
    minHeight: 138,
    paddingHorizontal: 12,
    gap: 10,
  },

  roleCardCompact: {
    minHeight: 130,
    paddingVertical: 14,
  },

  roleCardPressed: {
    backgroundColor: "#E1F2EF",
    borderColor: colors.primary,
    shadowOpacity: 0.02,
    elevation: 0,
  },

  iconTile: {
    width: 76,
    height: 76,
    flexShrink: 0,
    borderRadius: 22,
    backgroundColor: colors.iconMint,
    alignItems: "center",
    justifyContent: "center",
  },

  iconTileFamily: {
    backgroundColor: colors.iconWarm,
  },

  personIcon: {
    width: 46,
    height: 44,
    position: "relative",
  },

  seniorHead: {
    position: "absolute",
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: colors.primary,
    top: 1,
    alignSelf: "center",
  },

  seniorBody: {
    position: "absolute",
    width: 36,
    height: 23,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    borderBottomLeftRadius: 6,
    borderBottomRightRadius: 6,
    backgroundColor: colors.primary,
    bottom: 1,
    alignSelf: "center",
  },

  familyHead: {
    position: "absolute",
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: colors.primary,
    top: 2,
  },

  familyHeadLeft: {
    left: 5,
  },

  familyHeadRight: {
    right: 5,
  },

  familyBody: {
    position: "absolute",
    width: 25,
    height: 19,
    borderTopLeftRadius: 13,
    borderTopRightRadius: 13,
    borderBottomLeftRadius: 6,
    borderBottomRightRadius: 6,
    backgroundColor: colors.primary,
    bottom: 1,
  },

  familyBodyLeft: {
    left: 0,
  },

  familyBodyRight: {
    right: 0,
  },

  roleContent: {
    flex: 1,
    minWidth: 0,
    gap: 6,
  },

  roleTitle: {
    ...typography.cardTitle,
    color: colors.text,
    letterSpacing: -0.2,
  },

  roleTitleNarrow: {
    fontSize: 21,
    lineHeight: 28,
  },

  roleDescription: {
    ...typography.body,
    color: colors.muted,
    fontSize: 17,
    lineHeight: 25,
  },

  roleDescriptionNarrow: {
    fontSize: 16,
    lineHeight: 23,
  },

  arrowContainer: {
    width: 34,
    height: 48,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 24,
  },

  arrowContainerNarrow: {
    width: 26,
  },

  arrowContainerPressed: {
    backgroundColor: "#D7EFEB",
  },

  arrow: {
    color: colors.primary,
    fontSize: 36,
    lineHeight: 42,
    fontWeight: "600",
  },

  arrowPressed: {
    fontSize: 27,
  },

  helperText: {
    ...typography.supporting,
    color: colors.muted,
    marginTop: 22,
    textAlign: "center",
  },

  helperTextCompact: {
    marginTop: 16,
  },
});
