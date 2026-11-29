import { useRouter } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { colors } from "@/theme";

export default function AssistantHomeCard() {
  const router = useRouter();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Mở Trợ lý MediCare AI"
      onPress={() => router.push("/ai-assistant")}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={styles.icon}>
        <Text style={styles.iconText}>✦</Text>
      </View>
      <View style={styles.copy}>
        <Text style={styles.title}>Trợ lý MediCare AI</Text>
        <Text style={styles.description}>
          Hỏi đáp và tìm hiểu cách chăm sóc sức khỏe an toàn.
        </Text>
      </View>
      <Text style={styles.arrow}>›</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    minHeight: 86,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  pressed: { opacity: 0.78 },
  icon: {
    width: 46,
    height: 46,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.soft,
  },
  iconText: { color: colors.primary, fontSize: 28, fontWeight: "800" },
  copy: { flex: 1, gap: 4 },
  title: { color: colors.text, fontSize: 16, fontWeight: "800" },
  description: { color: colors.muted, fontSize: 13, lineHeight: 18 },
  arrow: { color: colors.primary, fontSize: 30, fontWeight: "500" },
});
