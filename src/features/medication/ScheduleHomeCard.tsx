import { useRouter } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Pill } from "lucide-react-native";
import { useAuth } from "@/features/auth/AuthProvider";
import { colors } from "@/theme";
import { buildDoses, vietnamDate } from "./schedule";
import { useClock, useScheduleData } from "./useScheduleData";
import { MedicationPhoto } from "./MedicationPhoto";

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
  const dueNow = doses.filter(dose => !confirmedIds.has(dose.id) && dose.at <= now && now < dose.at + 60 * 60 * 1000).length;
  const nextDose = doses.find(dose => dose.at >= now && !confirmedIds.has(dose.id));
  const ready = medications !== null && logs !== null;

  return (
    <View style={styles.card}>
      <View style={styles.heading}>
        <View style={styles.iconCircle}>
          <Pill size={26} color={colors.primary} strokeWidth={2.4} />
        </View>
        <Text style={styles.title}>Thuốc hôm nay</Text>
      </View>

      {senior ? (
        ready ? (
          <>
            <View style={styles.metrics}>
              <View style={styles.metric}>
                <Text style={styles.metricValue}>
                  {confirmedCount}/{doses.length}
                </Text>
                <Text style={styles.metricLabel}>Liều đã uống</Text>
              </View>
              <View style={styles.metricDivider} />
              <View style={styles.metric}>
                <Text style={styles.metricValue}>{nextDose?.time ?? "—"}</Text>
                <Text style={styles.metricLabel}>Liều tiếp theo</Text>
              </View>
            </View>

            {dueNow > 0 && <View style={{padding:12,borderRadius:12,backgroundColor:colors.soft,gap:4}}>
              <Text style={{fontSize:17,fontWeight:"800",color:colors.primaryDark}}>Có {dueNow} liều thuốc đến giờ chưa xác nhận</Text>
              <Text style={{fontSize:15,lineHeight:21,color:colors.primaryDark}}>Mở lịch thuốc để xác nhận đã uống hoặc hoãn nhắc 10 phút.</Text>
            </View>}
            {nextDose ? (
              <View style={styles.nextDose}>
                <Text style={styles.nextLabel}>THUỐC TIẾP THEO</Text>
                <Text style={styles.nextName}>
                  {nextDose.medication.name}
                </Text>
                <Text style={styles.nextDetails}>
                  {nextDose.medication.dosage} {nextDose.medication.dosageUnit}
                </Text>
                <MedicationPhoto compact ownerUid={nextDose.medication.ownerUid} medicationId={nextDose.medication.id} photo={nextDose.medication.photo}/>
              </View>
            ) : (
              <Text style={styles.copy}>
                {doses.length === 0
                  ? "Chưa có thuốc trong lịch hôm nay."
                  : "Đã hoàn thành lịch thuốc hôm nay."}
              </Text>
            )}
          </>
        ) : (
          <Text style={styles.copy}>
            {medicationError || logError
              ? "Chưa tải được lịch thuốc."
              : "Đang tải lịch thuốc..."}
          </Text>
        )
      ) : (
        <Text style={styles.copy}>
          Theo dõi lịch dùng thuốc của người thân.
        </Text>
      )}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Xem lịch uống thuốc"
        style={({ pressed }) => [styles.button, pressed && styles.buttonPressed]}
        onPress={() => router.push("/medication-schedule")}
      >
        <Text style={styles.buttonText}>Xem lịch thuốc</Text>
        <Text style={styles.buttonArrow}>›</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1.3,
    borderColor: colors.border,
    borderRadius: 20,
    padding: 17,
    gap: 15,
  },
  heading: {
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
  },
  iconCircle: {
    width: 48,
    height: 48,
    borderRadius: 15,
    backgroundColor: colors.soft,
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    flex: 1,
    color: colors.text,
    fontSize: 22,
    lineHeight: 29,
    fontWeight: "900",
  },
  metrics: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  metric: {
    flex: 1,
    gap: 4,
  },
  metricValue: {
    color: colors.primaryDark,
    fontSize: 29,
    lineHeight: 36,
    fontWeight: "900",
  },
  metricLabel: {
    color: colors.muted,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: "700",
  },
  metricDivider: {
    width: 1.5,
    height: 50,
    backgroundColor: colors.border,
  },
  nextDose: {
    gap: 4,
    padding: 14,
    borderRadius: 15,
    backgroundColor: colors.background,
  },
  nextLabel: {
    color: colors.primaryDark,
    fontSize: 14,
    lineHeight: 19,
    fontWeight: "900",
  },
  nextName: {
    color: colors.text,
    fontSize: 19,
    lineHeight: 26,
    fontWeight: "900",
  },
  nextDetails: {
    color: colors.muted,
    fontSize: 16,
    lineHeight: 22,
  },
  copy: {
    color: colors.muted,
    fontSize: 17,
    lineHeight: 25,
    fontWeight: "600",
  },
  button: {
    minHeight: 58,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    backgroundColor: colors.primary,
    borderRadius: 15,
    paddingHorizontal: 14,
  },
  buttonPressed: {
    opacity: 0.82,
  },
  buttonText: {
    fontSize: 19,
    lineHeight: 25,
    color: colors.white,
    fontWeight: "900",
  },
  buttonArrow: {
    color: colors.white,
    fontSize: 30,
    lineHeight: 32,
    fontWeight: "700",
  },
});
