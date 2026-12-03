import { useEffect, useMemo, useRef, useState } from "react";
import { Animated, Keyboard, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import type { ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Clock, X } from "lucide-react-native";
import { colors } from "@/theme";

const WHEEL_ITEM_HEIGHT = 68;
const WHEEL_VISIBLE_ITEMS = 3;
const WHEEL_REPEAT_CYCLES = 3;
const WHEEL_CENTER_CYCLE = 1;
const HOURS = Array.from({ length: 24 }, (_, value) => value);
const MINUTES = Array.from({ length: 60 }, (_, value) => value);

type Props = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  large?: boolean;
};

type WheelColumnProps = {
  label: string;
  values: number[];
  selected: number | null;
  visible: boolean;
  onChange: (value: number) => void;
};

function pad(value: number) {
  return String(value).padStart(2, "0");
}

function parseTime(value: string) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value);
  return match ? { hour: Number(match[1]), minute: Number(match[2]) } : null;
}

function WheelColumn({ label, values, selected, visible, onChange }: WheelColumnProps) {
  const scrollRef = useRef<ScrollView | null>(null);
  const scrollY = useRef(new Animated.Value(0)).current;
  const repeatedValues = useMemo(
    () => Array.from({ length: WHEEL_REPEAT_CYCLES }, () => values).flat(),
    [values],
  );

  useEffect(() => {
    if (!visible) return;
    const index = WHEEL_CENTER_CYCLE * values.length + (selected ?? 0);
    const offset = index * WHEEL_ITEM_HEIGHT;
    const frame = requestAnimationFrame(() => {
      scrollRef.current?.scrollTo({ y: offset, animated: false });
      scrollY.setValue(offset);
    });
    return () => cancelAnimationFrame(frame);
  }, [visible, selected, scrollY, values.length]);

  function chooseIndex(index: number) {
    const normalizedIndex = ((index % values.length) + values.length) % values.length;
    onChange(values[normalizedIndex]);
  }

  return (
    <View style={styles.wheelColumn}>
      <Text style={styles.wheelLabel}>{label}</Text>
      <View style={styles.wheelViewport}>
        <Animated.ScrollView
          ref={scrollRef}
          contentContainerStyle={styles.wheelContent}
          showsVerticalScrollIndicator={false}
          bounces={false}
          overScrollMode="never"
          nestedScrollEnabled
          snapToInterval={WHEEL_ITEM_HEIGHT}
          snapToAlignment="start"
          decelerationRate="fast"
          scrollEventThrottle={16}
          keyboardShouldPersistTaps="always"
          onScroll={Animated.event(
            [{ nativeEvent: { contentOffset: { y: scrollY } } }],
            { useNativeDriver: true },
          )}
          onMomentumScrollEnd={event => {
            const index = Math.round(event.nativeEvent.contentOffset.y / WHEEL_ITEM_HEIGHT);
            chooseIndex(index);
          }}
        >
          {repeatedValues.map((number, index) => {
            const opacity = scrollY.interpolate({
              inputRange: [
                (index - 1) * WHEEL_ITEM_HEIGHT,
                index * WHEEL_ITEM_HEIGHT,
                (index + 1) * WHEEL_ITEM_HEIGHT,
              ],
              outputRange: [0.24, 1, 0.24],
              extrapolate: "clamp",
            });
            const scale = scrollY.interpolate({
              inputRange: [
                (index - 1) * WHEEL_ITEM_HEIGHT,
                index * WHEEL_ITEM_HEIGHT,
                (index + 1) * WHEEL_ITEM_HEIGHT,
              ],
              outputRange: [0.88, 1, 0.88],
              extrapolate: "clamp",
            });

            return (
              <Pressable
                key={index}
                accessibilityRole="button"
                accessibilityLabel={label + " " + pad(number)}
                onPress={() => chooseIndex(index)}
                style={styles.wheelItem}
              >
                <Animated.Text style={[styles.wheelNumber, { opacity, transform: [{ scale }] }]}>
                  {pad(number)}
                </Animated.Text>
              </Pressable>
            );
          })}
        </Animated.ScrollView>
      </View>
    </View>
  );
}

export default function MedicationTimePicker({ label, value, onChange, disabled = false, large = false }: Props) {
  const [visible, setVisible] = useState(false);
  const [hour, setHour] = useState<number | null>(null);
  const [minute, setMinute] = useState<number | null>(null);

  function openPicker() {
    Keyboard.dismiss();
    const parsed = parseTime(value);
    setHour(parsed?.hour ?? null);
    setMinute(parsed?.minute ?? null);
    setVisible(true);
  }

  function applyTime() {
    if (hour === null || minute === null) return;
    onChange(pad(hour) + ":" + pad(minute));
    setVisible(false);
  }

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
                <Text style={styles.sheetSubtitle}>Vuốt lên hoặc xuống để chọn giờ và phút</Text>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel="Đóng bộ chọn giờ" style={styles.closeButton} onPress={() => setVisible(false)}>
                <X size={22} color={colors.muted} />
              </Pressable>
            </View>

            <View style={styles.wheelRow}>
              <WheelColumn label="GIỜ" values={HOURS} selected={hour} visible={visible} onChange={setHour} />
              <Text accessibilityElementsHidden style={styles.wheelColon}>:</Text>
              <WheelColumn label="PHÚT" values={MINUTES} selected={minute} visible={visible} onChange={setMinute} />
            </View>

            <Text style={styles.wheelHint}>
              {hour === null || minute === null
                ? "Vuốt hoặc chạm vào số để chọn đủ giờ và phút"
                : "Đã chọn " + pad(hour) + ":" + pad(minute) + " · Có thể vuốt để thay đổi"}
            </Text>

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
  sheet: { width: "100%", maxWidth: 560, maxHeight: "82%", alignSelf: "center", paddingHorizontal: 18, paddingTop: 20, paddingBottom: 10, gap: 18, borderTopLeftRadius: 24, borderTopRightRadius: 24, backgroundColor: colors.surface },
  sheetHeader: { flexDirection: "row", alignItems: "center", gap: 12 },
  sheetHeadingCopy: { flex: 1, gap: 4 },
  sheetTitle: { color: colors.text, fontSize: 23, lineHeight: 30, fontWeight: "800" },
  sheetSubtitle: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  closeButton: { width: 46, height: 46, alignItems: "center", justifyContent: "center", borderRadius: 13, backgroundColor: colors.background },
  wheelRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  wheelColumn: { flex: 1, minWidth: 0, gap: 8 },
  wheelLabel: { color: colors.muted, fontSize: 12, lineHeight: 18, fontWeight: "800", letterSpacing: 1.6, textAlign: "center" },
  wheelViewport: { height: WHEEL_ITEM_HEIGHT * WHEEL_VISIBLE_ITEMS, overflow: "hidden", borderRadius: 18, backgroundColor: colors.background },
  wheelContent: { paddingVertical: WHEEL_ITEM_HEIGHT },
  wheelItem: { height: WHEEL_ITEM_HEIGHT, alignItems: "center", justifyContent: "center" },
  wheelNumber: { color: colors.text, fontSize: 35, lineHeight: 44, fontWeight: "700", fontVariant: ["tabular-nums"] },
  wheelColon: { color: colors.text, fontSize: 34, fontWeight: "700", marginTop: 24 },
  wheelHint: { minHeight: 22, color: colors.muted, fontSize: 13, lineHeight: 19, textAlign: "center" },
  footer: { flexDirection: "row", gap: 10, paddingTop: 2 },
  cancelButton: { flex: 1, minHeight: 52, alignItems: "center", justifyContent: "center", borderRadius: 13, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  cancelText: { color: colors.muted, fontSize: 16, fontWeight: "800" },
  applyButton: { flex: 1.5, minHeight: 52, alignItems: "center", justifyContent: "center", borderRadius: 13, backgroundColor: colors.primaryDark },
  applyText: { color: colors.white, fontSize: 16, fontWeight: "800" },
  disabled: { opacity: 0.45 },
  pressed: { opacity: 0.75 },
});
