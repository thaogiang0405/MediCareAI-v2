import { useState } from "react";
import { Keyboard, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Clock, X } from "lucide-react-native";
import { colors } from "@/theme";

const QUICK_MINUTES = [0, 15, 30, 45];

type Props = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  large?: boolean;
};

function pad(value: number) {
  return String(value).padStart(2, "0");
}

function parseTime(value: string) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value);
  return match ? { hour: Number(match[1]), minute: Number(match[2]) } : null;
}

export default function MedicationTimePicker({ label, value, onChange, disabled = false, large = false }: Props) {
  const [visible, setVisible] = useState(false);
  const [hour, setHour] = useState<number | null>(null);
  const [minute, setMinute] = useState<number | null>(null);
  const [activePart, setActivePart] = useState<"hour" | "minute">("hour");
  const [showAllMinutes, setShowAllMinutes] = useState(false);

  function openPicker() {
    Keyboard.dismiss();
    const parsed = parseTime(value);
    setHour(parsed?.hour ?? null);
    setMinute(parsed?.minute ?? null);
    setActivePart("hour");
    setShowAllMinutes(parsed !== null && !QUICK_MINUTES.includes(parsed.minute));
    setVisible(true);
  }

  function chooseHour(nextHour: number) {
    setHour(nextHour);
    setActivePart("minute");
    setShowAllMinutes(minute !== null && !QUICK_MINUTES.includes(minute));
  }

  function applyTime() {
    if (hour === null || minute === null) return;
    onChange(pad(hour) + ":" + pad(minute));
    setVisible(false);
  }

  const preview = hour === null || minute === null ? "--:--" : pad(hour) + ":" + pad(minute);

  return (
    <View style={styles.field}>
      <Text style={[styles.label, large && styles.largeLabel]}>{label}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label + (value ? ", " + value : ", chưa chọn giờ")}
        accessibilityState={{ expanded: visible, disabled }}
        disabled={disabled}
        onPress={openPicker}
        style={({ pressed }) => [styles.fieldButton, large && styles.largeFieldButton, disabled && styles.disabled, pressed && !disabled && styles.pressed]}
      >
        <View style={styles.clockBadge}><Clock size={21} color={colors.primaryDark} /></View>
        <View style={styles.fieldCopy}>
          <Text style={[styles.fieldValue, !value && styles.placeholder]}>{value || "Chọn giờ uống"}</Text>
          <Text style={styles.fieldHint}>Giờ 24 tiếng · Chạm để thay đổi</Text>
        </View>
        <Text style={styles.editLabel}>Chọn giờ</Text>
      </Pressable>

      <Modal visible={visible} transparent animationType="slide" onRequestClose={() => setVisible(false)}>
        <View style={styles.overlay}>
          <SafeAreaView edges={["bottom"]} style={styles.sheet}>
            <View style={styles.sheetHeader}>
              <View style={styles.sheetHeadingCopy}>
                <Text accessibilityRole="header" style={styles.sheetTitle}>Chọn giờ uống</Text>
                <Text style={styles.sheetSubtitle}>Chọn giờ theo định dạng 24 giờ</Text>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel="Đóng bộ chọn giờ" style={styles.closeButton} onPress={() => setVisible(false)}>
                <X size={22} color={colors.muted} />
              </Pressable>
            </View>

            <View style={styles.previewCard}>
              <Text style={styles.previewLabel}>GIỜ ĐANG CHỌN</Text>
              <Text style={styles.previewValue}>{preview}</Text>
            </View>

            <View style={styles.segmentRow}>
              <Pressable accessibilityRole="button" accessibilityState={{ selected: activePart === "hour" }} onPress={() => setActivePart("hour")} style={[styles.segment, activePart === "hour" && styles.segmentActive]}>
                <Text style={[styles.segmentLabel, activePart === "hour" && styles.segmentLabelActive]}>Giờ</Text>
                <Text style={[styles.segmentValue, activePart === "hour" && styles.segmentValueActive]}>{hour === null ? "--" : pad(hour)}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityState={{ selected: activePart === "minute" }} onPress={() => setActivePart("minute")} style={[styles.segment, activePart === "minute" && styles.segmentActive]}>
                <Text style={[styles.segmentLabel, activePart === "minute" && styles.segmentLabelActive]}>Phút</Text>
                <Text style={[styles.segmentValue, activePart === "minute" && styles.segmentValueActive]}>{minute === null ? "--" : pad(minute)}</Text>
              </Pressable>
            </View>

            {activePart === "hour" ? (
              <View style={styles.optionsPanel}>
                <Text style={styles.optionsTitle}>Chọn giờ (00–23)</Text>
                <ScrollView style={styles.hourScroll} contentContainerStyle={styles.hourGrid} keyboardShouldPersistTaps="handled">
                  {Array.from({ length: 24 }, (_, item) => (
                    <Pressable key={item} accessibilityRole="button" accessibilityLabel={"Giờ " + pad(item)} accessibilityState={{ selected: hour === item }} onPress={() => chooseHour(item)} style={[styles.hourOption, hour === item && styles.optionActive]}>
                      <Text style={[styles.optionText, hour === item && styles.optionTextActive]}>{pad(item)}</Text>
                    </Pressable>
                  ))}
                </ScrollView>
              </View>
            ) : (
              <View style={styles.optionsPanel}>
                <Text style={styles.optionsTitle}>Chọn phút</Text>
                <View style={styles.quickMinuteRow}>
                  {QUICK_MINUTES.map(item => (
                    <Pressable key={item} accessibilityRole="button" accessibilityLabel={"Phút " + pad(item)} accessibilityState={{ selected: minute === item }} onPress={() => setMinute(item)} style={[styles.quickMinuteOption, minute === item && styles.optionActive]}>
                      <Text style={[styles.optionText, minute === item && styles.optionTextActive]}>{pad(item)}</Text>
                    </Pressable>
                  ))}
                </View>
                <Pressable accessibilityRole="button" accessibilityState={{ expanded: showAllMinutes }} onPress={() => setShowAllMinutes(current => !current)} style={styles.customMinuteToggle}>
                  <Text style={styles.customMinuteText}>{showAllMinutes ? "Ẩn danh sách phút" : "Chọn phút khác (00–59)"}</Text>
                </Pressable>
                {showAllMinutes && (
                  <ScrollView style={styles.minuteScroll} contentContainerStyle={styles.minuteGrid} keyboardShouldPersistTaps="handled">
                    {Array.from({ length: 60 }, (_, item) => (
                      <Pressable key={item} accessibilityRole="button" accessibilityLabel={"Phút " + pad(item)} accessibilityState={{ selected: minute === item }} onPress={() => setMinute(item)} style={[styles.minuteOption, minute === item && styles.optionActive]}>
                        <Text style={[styles.optionText, minute === item && styles.optionTextActive]}>{pad(item)}</Text>
                      </Pressable>
                    ))}
                  </ScrollView>
                )}
              </View>
            )}

            <View style={styles.footer}>
              <Pressable accessibilityRole="button" style={styles.cancelButton} onPress={() => setVisible(false)}>
                <Text style={styles.cancelText}>Hủy</Text>
              </Pressable>
              <Pressable accessibilityRole="button" disabled={hour === null || minute === null} style={[styles.applyButton, (hour === null || minute === null) && styles.disabled]} onPress={applyTime}>
                <Text style={styles.applyText}>Áp dụng giờ</Text>
              </Pressable>
            </View>
          </SafeAreaView>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 6 },
  label: { color: colors.text, fontSize: 14, fontWeight: "700" },
  largeLabel: { fontSize: 15 },
  fieldButton: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: 11, paddingHorizontal: 12, paddingVertical: 9, borderWidth: 1, borderColor: colors.border, borderRadius: 13, backgroundColor: colors.surface },
  largeFieldButton: { minHeight: 60 },
  clockBadge: { width: 38, height: 38, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: colors.soft },
  fieldCopy: { flex: 1, minWidth: 0, gap: 2 },
  fieldValue: { color: colors.text, fontSize: 17, lineHeight: 22, fontWeight: "800" },
  placeholder: { color: colors.muted, fontWeight: "600" },
  fieldHint: { color: colors.muted, fontSize: 12, lineHeight: 16 },
  editLabel: { color: colors.primaryDark, fontSize: 13, fontWeight: "800" },
  overlay: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(12, 30, 34, 0.48)" },
  sheet: { width: "100%", maxWidth: 560, maxHeight: "88%", alignSelf: "center", paddingHorizontal: 18, paddingTop: 17, paddingBottom: 10, gap: 13, borderTopLeftRadius: 24, borderTopRightRadius: 24, backgroundColor: colors.surface },
  sheetHeader: { flexDirection: "row", alignItems: "center", gap: 12 },
  sheetHeadingCopy: { flex: 1, gap: 3 },
  sheetTitle: { color: colors.text, fontSize: 21, lineHeight: 27, fontWeight: "800" },
  sheetSubtitle: { color: colors.muted, fontSize: 14, lineHeight: 19 },
  closeButton: { width: 46, height: 46, alignItems: "center", justifyContent: "center", borderRadius: 13, backgroundColor: colors.background },
  previewCard: { alignItems: "center", justifyContent: "center", paddingVertical: 10, borderRadius: 16, backgroundColor: colors.soft, gap: 2 },
  previewLabel: { color: colors.primaryDark, fontSize: 11, fontWeight: "800", letterSpacing: 1 },
  previewValue: { color: colors.primaryDark, fontSize: 38, lineHeight: 46, fontWeight: "900", fontVariant: ["tabular-nums"] },
  segmentRow: { flexDirection: "row", gap: 9 },
  segment: { flex: 1, minHeight: 54, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 14, borderWidth: 1, borderColor: colors.border, borderRadius: 13, backgroundColor: colors.background },
  segmentActive: { borderColor: colors.primary, backgroundColor: colors.soft },
  segmentLabel: { color: colors.muted, fontSize: 15, fontWeight: "700" },
  segmentLabelActive: { color: colors.primaryDark },
  segmentValue: { color: colors.text, fontSize: 19, fontWeight: "800" },
  segmentValueActive: { color: colors.primaryDark },
  optionsPanel: { gap: 9 },
  optionsTitle: { color: colors.text, fontSize: 15, fontWeight: "800" },
  hourScroll: { maxHeight: 236, borderRadius: 13, backgroundColor: colors.background, padding: 7 },
  hourGrid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: 7 },
  hourOption: { width: "22%", minHeight: 48, alignItems: "center", justifyContent: "center", borderRadius: 10, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  minuteScroll: { maxHeight: 208, borderRadius: 13, backgroundColor: colors.background, padding: 7 },
  minuteGrid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: 6 },
  minuteOption: { width: "14%", minHeight: 42, alignItems: "center", justifyContent: "center", borderRadius: 9, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  quickMinuteRow: { flexDirection: "row", gap: 8 },
  quickMinuteOption: { flex: 1, minHeight: 48, alignItems: "center", justifyContent: "center", borderRadius: 11, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background },
  optionActive: { borderColor: colors.primary, backgroundColor: colors.primary },
  optionText: { color: colors.text, fontSize: 15, fontWeight: "700", fontVariant: ["tabular-nums"] },
  optionTextActive: { color: colors.white },
  customMinuteToggle: { minHeight: 44, alignItems: "center", justifyContent: "center", borderRadius: 11, backgroundColor: colors.soft, paddingHorizontal: 12 },
  customMinuteText: { color: colors.primaryDark, fontSize: 14, fontWeight: "800" },
  footer: { flexDirection: "row", gap: 10, paddingTop: 2 },
  cancelButton: { flex: 1, minHeight: 50, alignItems: "center", justifyContent: "center", borderRadius: 13, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  cancelText: { color: colors.muted, fontSize: 15, fontWeight: "800" },
  applyButton: { flex: 1.5, minHeight: 50, alignItems: "center", justifyContent: "center", borderRadius: 13, backgroundColor: colors.primaryDark },
  applyText: { color: colors.white, fontSize: 15, fontWeight: "800" },
  disabled: { opacity: 0.45 },
  pressed: { opacity: 0.75 },
});
