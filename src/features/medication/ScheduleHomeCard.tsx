import { useRouter } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useAuth } from "@/features/auth/AuthProvider";
import { colors } from "@/theme";
import { buildDoses, vietnamDate } from "./schedule";
import { useClock, useScheduleData } from "./useScheduleData";

export default function ScheduleHomeCard() {
  const { user, profile } = useAuth();
  const router = useRouter();
  const senior = profile?.role === "senior";
  const now = useClock();
  const today = vietnamDate(now);
  const {
    medications,
    logs,
    medicationError,
    logError,
  } = useScheduleData(senior ? user?.uid ?? "" : "", today);

  const doses = buildDoses(medications ?? [], today);
  const confirmedIds = new Set(
    (logs ?? [])
      .filter(log => log.scheduledDate === today)
      .map(log => log.id),
  );
  const confirmedCount = doses.filter(dose => confirmedIds.has(dose.id)).length;
  const nextDose = doses.find(dose => dose.at >= now && !confirmedIds.has(dose.id));
  const ready = medications !== null && logs !== null;
  const progress = doses.length > 0
    ? (confirmedCount / doses.length) * 100
    : 0;

  return (
    <View style={styles.card}>
      <View style={styles.heading}>
        <Text style={styles.title}>Lịch uống thuốc hôm nay</Text>
        <View style={styles.todayBadge}>
          <Text style={styles.todayText}>HÔM NAY</Text>
        </View>
      </View>

      {senior ? (
        ready ? (
          <>
            <View style={styles.metrics}>
              <View style={styles.metric}>
                <Text style={styles.metricValue}>
                  {confirmedCount}/{doses.length}
                </Text>
                <Text style={styles.metricLabel}>Liều đã xác nhận</Text>
              </View>
              <View style={styles.metricDivider} />
              <View style={styles.metric}>
                <Text style={styles.metricValue}>{nextDose?.time ?? "—"}</Text>
                <Text style={styles.metricLabel}>Liều tiếp theo</Text>
              </View>
            </View>

            {doses.length > 0 && (
              <View
                accessibilityLabel={"Tiến độ xác nhận " + Math.round(progress) + "%"}
                style={styles.track}
              >
                <View
                  style={[
                    styles.fill,
                    { width: (progress + "%") as `${number}%` },
                  ]}
                />
              </View>
            )}

            {nextDose ? (
              <View style={styles.nextDose}>
                <Text style={styles.nextLabel}>THUỐC TIẾP THEO</Text>
                <Text style={styles.nextName}>
                  {nextDose.medication.name}
                  {nextDose.medication.strengthText
                    ? " · " + nextDose.medication.strengthText
                    : ""}
                </Text>
                <Text style={styles.nextDetails}>
                  {nextDose.medication.dosage} {nextDose.medication.dosageUnit}
                </Text>
              </View>
            ) : (
              <Text style={styles.copy}>
                {doses.length === 0
                  ? "Chưa có liều thuốc trong lịch hôm nay."
                  : "Không có liều sắp tới chưa xác nhận theo lịch."}
              </Text>
            )}
          </>
        ) : (
          <Text style={styles.copy}>
            {medicationError || logError
              ? "Chưa đồng bộ được lịch uống thuốc. Vui lòng thử lại sau."
              : "Đang tải lịch uống thuốc..."}
          </Text>
        )
      ) : (
        <Text style={styles.copy}>
          Theo dõi lịch và hỗ trợ ghi nhận cho người thân đã kết nối.
        </Text>
      )}

      <Pressable
        accessibilityRole="button"
        style={({ pressed }) => [styles.button, pressed && styles.buttonPressed]}
        onPress={() => router.push("/medication-schedule")}
      >
        <Text style={styles.buttonText}>Xem toàn bộ lịch uống thuốc  ›</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 18,
    padding: 16,
    gap: 12,
  },
  heading: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  title: {
    flex: 1,
    color: colors.text,
    fontSize: 19,
    lineHeight: 25,
    fontWeight: "800",
  },
  todayBadge: {
    backgroundColor: colors.soft,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  todayText: {
    color: colors.primaryDark,
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.4,
  },
  metrics: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  metric: {
    flex: 1,
    gap: 3,
  },
  metricValue: {
    color: colors.primaryDark,
    fontSize: 23,
    lineHeight: 29,
    fontWeight: "800",
  },
  metricLabel: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 18,
  },
  metricDivider: {
    width: 1,
    height: 42,
    backgroundColor: colors.border,
  },
  track: {
    height: 8,
    borderRadius: 6,
    backgroundColor: colors.border,
    overflow: "hidden",
  },
  fill: {
    height: 8,
    borderRadius: 6,
    backgroundColor: colors.primary,
  },
  nextDose: {
    gap: 3,
    padding: 12,
    borderRadius: 13,
    backgroundColor: colors.background,
  },
  nextLabel: {
    color: colors.primaryDark,
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.4,
  },
  nextName: {
    color: colors.text,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: "800",
  },
  nextDetails: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 20,
  },
  copy: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 21,
  },
  button: {
    minHeight: 50,
    backgroundColor: colors.primary,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
  },
  buttonPressed: {
    opacity: 0.82,
  },
  buttonText: {
    fontSize: 16,
    color: colors.white,
    fontWeight: "800",
    textAlign: "center",
  },
});
