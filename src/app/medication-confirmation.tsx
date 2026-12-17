import { useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import type { User } from "firebase/auth";
import { useAuth } from "@/features/auth/AuthProvider";
import { MedicationPhoto } from "@/features/medication/MedicationPhoto";
import { confirmScheduledDose } from "@/features/medication/medication";
import { medicationPhotoPath } from "@/features/medication/medicationPhotoStorage";
import { buildDoses, vietnamDate, type Dose } from "@/features/medication/schedule";
import { useClock, useScheduleData } from "@/features/medication/useScheduleData";
import type { Profile } from "@/features/profile/profile";
import { colors } from "@/theme";

export default function MedicationConfirmationScreen() {
  const { user, profile } = useAuth();
  const { doseId } = useLocalSearchParams<{ doseId?: string }>();
  if (!user || profile?.role !== "senior") return null;
  const selectedId = typeof doseId === "string" ? doseId : "";
  return <Confirmation key={JSON.stringify([user.uid, selectedId])} user={user} profile={profile} selectedId={selectedId} />;
}

function Confirmation({ user, profile, selectedId }: { user: User; profile: Profile; selectedId: string }) {
  const router = useRouter();
  const now = useClock();
  const today = vietnamDate(now);
  const [retry, setRetry] = useState(0);
  const [busy, setBusy] = useState(false);
  const [savedId, setSavedId] = useState("");
  const [error, setError] = useState("");
  const saving = useRef(false);
  const { medications, logs, medicationError, logError } = useScheduleData(selectedId ? user.uid : "", today, retry);
  const ready = medications !== null && logs !== null;
  const dose = ready ? buildDoses(medications, today).find(item => item.id === selectedId) : undefined;
  const confirmed = !!dose && (savedId === dose.id || logs?.some(log => log.id === dose.id));
  const photo = dose ? medicationPhotoPath(user.uid, dose.medication.id, dose.medication.imageStoragePath) : null;

  async function confirm(dose: Dose) {
    if (saving.current || confirmed || Date.now() < dose.at) return;
    saving.current = true;
    setBusy(true);
    setError("");
    try {
      await confirmScheduledDose(user, profile, user.uid, dose);
      setSavedId(dose.id);
    } catch (error) {
      setError(error instanceof Error && ["dose-date", "dose-changed"].includes(error.message)
        ? "Lịch thuốc đã thay đổi. Hãy mở lại lịch uống thuốc."
        : "Chưa thể xác nhận. Hãy kiểm tra kết nối mạng và thử lại.");
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  return <SafeAreaView style={styles.safe}>
    <ScrollView contentContainerStyle={styles.content}>
      <Text accessibilityRole="header" style={styles.heading}>Xác nhận uống thuốc</Text>
      {!selectedId || (ready && !dose) ? <Text style={styles.body}>Liều này không còn trong lịch hôm nay.</Text>
        : medicationError || logError ? <View style={styles.card}>
          <Text accessibilityRole="alert" style={styles.body}>Chưa tải được liều thuốc từ máy chủ.</Text>
          <Action label="Thử lại" onPress={() => setRetry(retry + 1)} />
        </View> : !ready ? <View style={styles.card}>
          <ActivityIndicator color={colors.primaryDark} />
          <Text style={styles.body}>Đang tải liều thuốc…</Text>
        </View> : dose && <View style={styles.card}>
          <Text accessibilityRole="header" style={styles.name}>{dose.medication.name}</Text>
          {!!dose.medication.strengthText && <Text style={styles.body}>{dose.medication.strengthText}</Text>}
          <Text style={styles.fact}>Liều dùng · {dose.medication.dosage} {dose.medication.dosageUnit}</Text>
          <Text style={styles.fact}>Giờ uống · {dose.time}</Text>
          {!!photo && <MedicationPhoto ownerUid={user.uid} medicationId={dose.medication.id} path={photo} />}
          {!!dose.medication.directionsText && <Text style={styles.body}>{dose.medication.directionsText}</Text>}
          {confirmed ? <Text accessibilityLiveRegion="polite" style={styles.fact}>Đã ghi nhận uống thuốc</Text>
            : now < dose.at ? <Text style={styles.body}>Chưa đến giờ uống liều này.</Text>
              : <>
                <Text style={styles.body}>Chỉ xác nhận sau khi đã uống thuốc.</Text>
                {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
                <Action primary disabled={busy} label={busy ? "Đang ghi nhận…" : "Xác nhận đã uống"} onPress={() => void confirm(dose)} />
              </>}
        </View>}
      <Action label="Lịch uống thuốc" disabled={busy} onPress={() => router.dismissTo("/medication-schedule")} />
    </ScrollView>
  </SafeAreaView>;
}

function Action({ label, primary = false, disabled = false, onPress }: {
  label: string;
  primary?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [styles.button, primary && styles.primary, (pressed || disabled) && styles.dimmed]}>
    <Text style={[styles.buttonText, primary && styles.primaryText]}>{label}</Text>
  </Pressable>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { padding: 18, gap: 16 },
  heading: { fontSize: 23, fontWeight: "800", color: colors.text },
  card: { padding: 16, gap: 12, borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  name: { fontSize: 29, fontWeight: "800", color: colors.text },
  fact: { fontSize: 21, fontWeight: "800", color: colors.primaryDark },
  body: { fontSize: 17, lineHeight: 24, color: colors.text },
  error: { fontSize: 17, lineHeight: 24, color: "#A52822" },
  button: { alignItems: "center", justifyContent: "center", minHeight: 56, padding: 14, borderRadius: 13, backgroundColor: colors.soft },
  primary: { backgroundColor: colors.primaryDark },
  buttonText: { fontSize: 18, fontWeight: "800", color: colors.primaryDark, textAlign: "center" },
  primaryText: { color: "#FFFFFF" },
  dimmed: { opacity: 0.55 },
});
