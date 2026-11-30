import { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import type { User } from "firebase/auth";
import { useAuth } from "@/features/auth/AuthProvider";
import type { Profile } from "@/features/profile/profile";
import { watchConnections, type ConnectionRecord } from "@/features/connection/connection";
import {
  createHealthRecord,
  updateHealthRecord,
  watchHealthRecords,
  type HealthRecord,
} from "@/features/health/health";
import {
  HEALTH_METRICS,
  formatHealthDateInput,
  formatHealthTimeInput,
  parseHealthMeasurementDateTime,
  parseHealthNumber,
  validateHealthRecordDraft,
  type HealthMetricType,
  type HealthRecordDraft,
} from "@/features/health/validation";
import { colors } from "@/theme";

const METRIC_TYPES = Object.keys(HEALTH_METRICS) as HealthMetricType[];
type MetricFilter = HealthMetricType | "all";

type HealthFormState = {
  type: HealthMetricType;
  valueText: string;
  secondaryText: string;
  dateText: string;
  timeText: string;
  note: string;
};

function createEmptyForm(type: HealthMetricType = "bloodPressure"): HealthFormState {
  const now = new Date();
  return {
    type,
    valueText: "",
    secondaryText: "",
    dateText: formatHealthDateInput(now),
    timeText: formatHealthTimeInput(now),
    note: "",
  };
}

function formatNumber(value: number): string {
  return value.toLocaleString("vi-VN", { maximumFractionDigits: 2 });
}

function recordValue(record: HealthRecord): string {
  if (record.type === "bloodPressure") {
    return String(record.value) + "/" + String(record.secondaryValue ?? "—");
  }
  return formatNumber(record.value);
}

function recordDate(record: HealthRecord): string {
  return record.measuredAt.toDate().toLocaleString("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

function chartDate(record: HealthRecord): string {
  return record.measuredAt.toDate().toLocaleDateString("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    day: "2-digit",
    month: "2-digit",
  });
}

function metricName(type: HealthMetricType): string {
  return HEALTH_METRICS[type].label;
}

function MetricTrendChart({
  records,
  type,
}: {
  records: HealthRecord[];
  type: HealthMetricType;
}) {
  if (records.length < 2) {
    return (
      <Text style={styles.muted}>
        Cần ít nhất 2 lần đo cùng loại để hiển thị xu hướng.
      </Text>
    );
  }

  const values = records.map(item => item.value);
  const minimum = Math.min(...values);
  const maximum = Math.max(...values);
  const middle = (minimum + maximum) / 2;
  const spread = maximum - minimum;
  const unit = HEALTH_METRICS[type].unit;

  return (
    <View style={styles.chartFrame}>
      <View style={styles.chartYAxis}>
        <Text style={styles.axisValue}>{formatNumber(maximum)}</Text>
        <Text style={styles.axisValue}>{formatNumber(middle)}</Text>
        <Text style={styles.axisValue}>{formatNumber(minimum)}</Text>
        <Text style={styles.axisUnit}>{unit}</Text>
      </View>
      <View style={styles.chartPlot}>
        {records.map(record => {
          const ratio = spread === 0 ? 0.55 : (record.value - minimum) / spread;
          const barHeight = 24 + ratio * 62;
          return (
            <View key={record.id} style={styles.chartColumn}>
              <Text style={styles.chartValue} numberOfLines={1}>
                {record.type === "bloodPressure"
                  ? String(record.value) + "/" + String(record.secondaryValue ?? "—")
                  : formatNumber(record.value)}
              </Text>
              <View style={styles.chartBarTrack}>
                <View style={[styles.chartBar, { height: barHeight }]} />
              </View>
              <Text style={styles.chartDate}>{chartDate(record)}</Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

export default function HealthScreen() {
  const router = useRouter();
  const { user, profile } = useAuth();

  if (!user || !profile) return null;

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace(profile.role === "senior" ? "/home/senior" : "/home/family");
          }}
          style={styles.backButton}
        >
          <Text style={styles.backText}>‹ Quay lại</Text>
        </Pressable>
        <Text style={styles.headerTitle}>Theo dõi sức khỏe</Text>
      </View>
      <HealthContent key={user.uid} user={user} profile={profile} />
    </SafeAreaView>
  );
}

function HealthContent({ user, profile }: { user: User; profile: Profile }) {
  const family = profile.role === "family";
  const [connections, setConnections] = useState<ConnectionRecord[] | null>(family ? null : []);
  const [chosenUid, setChosenUid] = useState("");
  const [connectionError, setConnectionError] = useState("");
  const [recordSnapshot, setRecordSnapshot] = useState<{
    ownerUid: string;
    items: HealthRecord[];
  } | null>(null);
  const [recordFailure, setRecordFailure] = useState<{ ownerUid: string; message: string } | null>(null);
  const [filter, setFilter] = useState<MetricFilter>("all");
  const [selectedRecordId, setSelectedRecordId] = useState("");
  const [formVisible, setFormVisible] = useState(false);
  const [editing, setEditing] = useState<HealthRecord | null>(null);
  const [form, setForm] = useState<HealthFormState>(() => createEmptyForm());
  const [saving, setSaving] = useState(false);
  const actionLock = useRef(false);

  useEffect(() => {
    if (!family) return;
    return watchConnections(
      user.uid,
      "family",
      items => {
        setConnections(items);
        setConnectionError("");
        setChosenUid(current =>
          items.some(item => item.seniorUid === current)
            ? current
            : items[0]?.seniorUid ?? "",
        );
      },
      error => {
        setConnections(null);
        setConnectionError("Không thể tải danh sách kết nối. Hãy kiểm tra mạng và thử lại.");
        setChosenUid("");
        setRecordSnapshot(null);
        setRecordFailure({ ownerUid: "", message: error.message });
      },
    );
  }, [family, user.uid]);

  const selectedConnection = family
    ? connections?.find(item => item.seniorUid === chosenUid) ?? connections?.[0]
    : undefined;
  const ownerUid = family ? selectedConnection?.seniorUid ?? "" : user.uid;
  const ownerName = family ? selectedConnection?.seniorDisplayName ?? "" : profile.fullName;

  useEffect(() => {
    setSelectedRecordId("");
    setRecordSnapshot(null);
    setRecordFailure(null);
  }, [ownerUid]);

  useEffect(() => {
    if (!ownerUid) return;
    let active = true;
    try {
      const stop = watchHealthRecords(
        ownerUid,
        items => {
          if (active) {
            setRecordSnapshot({ ownerUid, items });
            setRecordFailure(null);
          }
        },
        error => {
          if (active) {
            setRecordSnapshot(null);
            setRecordFailure({
              ownerUid,
              message: error.message || "Không thể tải dữ liệu sức khỏe.",
            });
          }
        },
      );
      return () => {
        active = false;
        stop();
      };
    } catch {
      setRecordFailure({ ownerUid, message: "Chưa thể kết nối dữ liệu sức khỏe. Vui lòng thử lại." });
      return () => {
        active = false;
      };
    }
  }, [ownerUid]);

  const records = ownerUid && recordSnapshot?.ownerUid === ownerUid
    ? recordSnapshot.items
    : null;
  const loadError = ownerUid && recordFailure?.ownerUid === ownerUid
    ? recordFailure.message
    : "";

  const filteredRecords = useMemo(
    () => (records ?? []).filter(item => filter === "all" || item.type === filter),
    [records, filter],
  );
  const selectedRecord = records?.find(item => item.id === selectedRecordId) ?? null;
  const chartRecords = filter === "all"
    ? []
    : filteredRecords.slice(0, 7).reverse();

  function openCreate() {
    const nextType = filter === "all" ? "bloodPressure" : filter;
    setEditing(null);
    setForm(createEmptyForm(nextType));
    setFormVisible(true);
  }

  function openEdit(record: HealthRecord) {
    const measuredAt = record.measuredAt.toDate();
    setEditing(record);
    setForm({
      type: record.type,
      valueText: String(record.value),
      secondaryText: record.secondaryValue === null ? "" : String(record.secondaryValue),
      dateText: formatHealthDateInput(measuredAt),
      timeText: formatHealthTimeInput(measuredAt),
      note: record.note,
    });
    setFormVisible(true);
  }

  function changeMetric(type: HealthMetricType) {
    setForm(current => ({
      ...current,
      type,
      secondaryText: type === "bloodPressure" ? current.secondaryText : "",
    }));
  }

  async function saveRecord() {
    if (actionLock.current || saving || family || !ownerUid) return;

    const value = parseHealthNumber(form.valueText);
    const secondaryValue = form.type === "bloodPressure"
      ? parseHealthNumber(form.secondaryText)
      : null;
    const measuredAt = parseHealthMeasurementDateTime(form.dateText, form.timeText);

    if (value === null || (form.type === "bloodPressure" && secondaryValue === null)) {
      Alert.alert("Thông tin chưa hợp lệ", "Vui lòng nhập đầy đủ giá trị đo bằng số.");
      return;
    }
    if (!measuredAt) {
      Alert.alert("Thời gian đo", "Vui lòng nhập ngày theo dạng ngày/tháng/năm và giờ theo dạng 24 giờ.");
      return;
    }

    const draft: HealthRecordDraft = {
      type: form.type,
      value,
      secondaryValue,
      measuredAt,
      note: form.note,
    };
    const validationMessage = validateHealthRecordDraft(draft);
    if (validationMessage) {
      Alert.alert("Kiểm tra thông tin", validationMessage);
      return;
    }

    actionLock.current = true;
    setSaving(true);
    try {
      if (editing) {
        await updateHealthRecord(user, profile, editing.id, draft);
      } else {
        await createHealthRecord(user, profile, draft);
      }
      setFormVisible(false);
      setEditing(null);
      Alert.alert("Sức khỏe", editing ? "Đã cập nhật bản ghi sức khỏe." : "Đã lưu bản ghi sức khỏe.");
    } catch (error) {
      Alert.alert(
        "Chưa lưu được dữ liệu",
        error instanceof Error ? error.message : "Vui lòng kiểm tra kết nối và thử lại.",
      );
    } finally {
      actionLock.current = false;
      setSaving(false);
    }
  }

  return (
    <>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.intro}>
          <Text style={styles.pageTitle}>{family ? "Sức khỏe người thân" : "Sức khỏe của bạn"}</Text>
          <Text style={styles.muted}>
            Ghi nhận các lần đo để xem lại lịch sử và sự thay đổi theo thời gian.
          </Text>
        </View>

        {family && (
          <View style={styles.selectorSection}>
            <Text style={styles.sectionTitle}>Chọn người thân</Text>
            {connections === null ? (
              <View style={styles.loadingRow}>
                <ActivityIndicator color={colors.primary} />
                <Text style={styles.muted}>Đang tải danh sách kết nối...</Text>
              </View>
            ) : connections.length === 0 ? (
              <Text style={styles.emptyText}>Bạn chưa có người cao tuổi đang kết nối.</Text>
            ) : (
              <View style={styles.personList}>
                {connections.map(item => (
                  <Pressable
                    key={item.id}
                    accessibilityRole="button"
                    accessibilityState={{ selected: ownerUid === item.seniorUid }}
                    onPress={() => {
                      setChosenUid(item.seniorUid);
                      setSelectedRecordId("");
                    }}
                    style={[styles.personOption, ownerUid === item.seniorUid && styles.personOptionActive]}
                  >
                    <Text style={[styles.personName, ownerUid === item.seniorUid && styles.personNameActive]}>
                      {item.seniorDisplayName}
                    </Text>
                    <Text style={styles.personCheck}>{ownerUid === item.seniorUid ? "✓" : "›"}</Text>
                  </Pressable>
                ))}
              </View>
            )}
            {!!connectionError && <Text style={styles.errorText}>{connectionError}</Text>}
          </View>
        )}

        {!!ownerUid && (
          <>
            <View style={styles.ownerRow}>
              <View style={styles.ownerCopy}>
                <Text style={styles.ownerLabel}>Đang xem hồ sơ</Text>
                <Text style={styles.ownerName}>{ownerName}</Text>
              </View>
              {!family && (
                <Pressable accessibilityRole="button" onPress={openCreate} style={styles.addButton}>
                  <Text style={styles.addButtonText}>＋ Ghi chỉ số</Text>
                </Pressable>
              )}
            </View>

            {!!loadError ? (
              <View style={styles.messageBox}>
                <Text style={styles.errorText}>{loadError}</Text>
              </View>
            ) : records === null ? (
              <View style={styles.loadingPanel}>
                <ActivityIndicator color={colors.primary} size="large" />
                <Text style={styles.muted}>Đang tải dữ liệu sức khỏe...</Text>
              </View>
            ) : (
              <>
                <View style={styles.sectionHeading}>
                  <Text style={styles.sectionTitle}>Chỉ số gần đây</Text>
                  <Text style={styles.sectionHint}>{records.length} bản ghi</Text>
                </View>
                {records.length === 0 ? (
                  <View style={styles.emptyPanel}>
                    <Text style={styles.emptyTitle}>Chưa có dữ liệu sức khỏe</Text>
                    <Text style={styles.muted}>
                      {family
                        ? "Khi người thân ghi nhận chỉ số, dữ liệu sẽ hiển thị tại đây."
                        : "Bắt đầu bằng cách ghi nhận lần đo đầu tiên."}
                    </Text>
                    {!family && (
                      <Pressable accessibilityRole="button" onPress={openCreate} style={styles.primaryButton}>
                        <Text style={styles.primaryButtonText}>＋ Nhập chỉ số đầu tiên</Text>
                      </Pressable>
                    )}
                  </View>
                ) : (
                  <View style={styles.overviewGrid}>
                    {METRIC_TYPES.map(type => {
                      const latest = records.find(item => item.type === type);
                      return (
                        <Pressable
                          key={type}
                          accessibilityRole="button"
                          onPress={() => setFilter(type)}
                          style={styles.metricTile}
                        >
                          <Text style={styles.metricTileLabel}>{metricName(type)}</Text>
                          {latest ? (
                            <>
                              <Text style={styles.metricTileValue}>
                                {recordValue(latest)}
                                <Text style={styles.metricTileUnit}> {HEALTH_METRICS[type].unit}</Text>
                              </Text>
                              <Text style={styles.metricTileDate}>{recordDate(latest)}</Text>
                            </>
                          ) : (
                            <Text style={styles.metricTileEmpty}>Chưa ghi nhận</Text>
                          )}
                        </Pressable>
                      );
                    })}
                  </View>
                )}

                {records.length > 0 && (
                  <>
                    <View style={styles.sectionHeading}>
                      <Text style={styles.sectionTitle}>Xu hướng chỉ số</Text>
                      <Text style={styles.sectionHint}>Tối đa 7 lần đo gần nhất</Text>
                    </View>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityState={{ selected: filter === "all" }}
                        onPress={() => setFilter("all")}
                        style={[styles.filterChip, filter === "all" && styles.filterChipActive]}
                      >
                        <Text style={[styles.filterText, filter === "all" && styles.filterTextActive]}>Tất cả</Text>
                      </Pressable>
                      {METRIC_TYPES.map(type => (
                        <Pressable
                          key={type}
                          accessibilityRole="button"
                          accessibilityState={{ selected: filter === type }}
                          onPress={() => setFilter(type)}
                          style={[styles.filterChip, filter === type && styles.filterChipActive]}
                        >
                          <Text style={[styles.filterText, filter === type && styles.filterTextActive]}>
                            {metricName(type)}
                          </Text>
                        </Pressable>
                      ))}
                    </ScrollView>
                    <View style={styles.chartCard}>
                      {filter === "all" ? (
                        <Text style={styles.muted}>Chọn một loại chỉ số để xem biểu đồ theo thời gian.</Text>
                      ) : (
                        <>
                          <Text style={styles.chartTitle}>
                            {metricName(filter)}
                            {filter === "bloodPressure" ? " · Tâm thu" : ""}
                          </Text>
                          <Text style={styles.chartSubtitle}>
                            Trục ngang: ngày đo · Trục dọc: {HEALTH_METRICS[filter].unit}
                          </Text>
                          {chartRecords.length === 0 ? (
                            <Text style={styles.muted}>Chưa có lần đo nào cho chỉ số này.</Text>
                          ) : (
                            <MetricTrendChart records={chartRecords} type={filter} />
                          )}
                        </>
                      )}
                    </View>

                    <View style={styles.sectionHeading}>
                      <Text style={styles.sectionTitle}>Lịch sử đo</Text>
                      <Text style={styles.sectionHint}>Mới nhất trước</Text>
                    </View>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => setFilter("all")}
                        style={[styles.filterChip, filter === "all" && styles.filterChipActive]}
                      >
                        <Text style={[styles.filterText, filter === "all" && styles.filterTextActive]}>Tất cả</Text>
                      </Pressable>
                      {METRIC_TYPES.map(type => (
                        <Pressable
                          key={"history-" + type}
                          accessibilityRole="button"
                          onPress={() => setFilter(type)}
                          style={[styles.filterChip, filter === type && styles.filterChipActive]}
                        >
                          <Text style={[styles.filterText, filter === type && styles.filterTextActive]}>
                            {metricName(type)}
                          </Text>
                        </Pressable>
                      ))}
                    </ScrollView>
                    {filteredRecords.length === 0 ? (
                      <Text style={styles.emptyText}>Không có bản ghi thuộc loại chỉ số này.</Text>
                    ) : (
                      <View style={styles.historyList}>
                        {filteredRecords.map(record => {
                          const expanded = selectedRecordId === record.id;
                          return (
                            <View key={record.id} style={styles.historyItem}>
                              <Pressable
                                accessibilityRole="button"
                                accessibilityState={{ expanded }}
                                onPress={() => setSelectedRecordId(expanded ? "" : record.id)}
                                style={styles.historyPressable}
                              >
                                <View style={styles.historyCopy}>
                                  <Text style={styles.historyMetric}>{metricName(record.type)}</Text>
                                  <Text style={styles.historyDate}>{recordDate(record)}</Text>
                                </View>
                                <View style={styles.historyValueWrap}>
                                  <Text style={styles.historyValue}>{recordValue(record)}</Text>
                                  <Text style={styles.historyUnit}>{record.unit}</Text>
                                </View>
                                <Text style={styles.expandMark}>{expanded ? "⌃" : "›"}</Text>
                              </Pressable>
                              {expanded && (
                                <View style={styles.detailPanel}>
                                  <Text style={styles.detailLabel}>Ghi chú</Text>
                                  <Text style={styles.detailText}>{record.note || "Không có ghi chú."}</Text>
                                  {!family && (
                                    <Pressable
                                      accessibilityRole="button"
                                      onPress={() => openEdit(record)}
                                      style={styles.editButton}
                                    >
                                      <Text style={styles.editButtonText}>Chỉnh sửa bản ghi</Text>
                                    </Pressable>
                                  )}
                                </View>
                              )}
                            </View>
                          );
                        })}
                      </View>
                    )}
                  </>
                )}
              </>
            )}
          </>
        )}

        {family && !ownerUid && connections?.length === 0 && !connectionError && (
          <View style={styles.emptyPanel}>
            <Text style={styles.emptyTitle}>Chưa có hồ sơ để theo dõi</Text>
            <Text style={styles.muted}>Hãy kết nối với người cao tuổi để xem các chỉ số sức khỏe được chia sẻ.</Text>
          </View>
        )}

        <Text style={styles.disclaimer}>
          Thông tin chỉ ghi nhận số liệu do người dùng cung cấp, không phải kết luận hoặc chẩn đoán y tế.
        </Text>
      </ScrollView>

      <Modal
        visible={formVisible}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => {
          if (!saving) {
            setFormVisible(false);
            setEditing(null);
          }
        }}
      >
        <SafeAreaView style={styles.modalSafe} edges={["top", "bottom"]}>
          <KeyboardAvoidingView
            style={styles.modalFlex}
            behavior={Platform.OS === "ios" ? "padding" : undefined}
          >
            <View style={styles.modalHeader}>
              <Pressable
                accessibilityRole="button"
                disabled={saving}
                onPress={() => {
                  setFormVisible(false);
                  setEditing(null);
                }}
              >
                <Text style={styles.modalCancel}>Hủy</Text>
              </Pressable>
              <Text style={styles.modalTitle}>{editing ? "Sửa lần đo" : "Ghi nhận chỉ số"}</Text>
              <Pressable accessibilityRole="button" disabled={saving} onPress={() => void saveRecord()}>
                <Text style={[styles.modalSave, saving && styles.disabledText]}>
                  {saving ? "Đang lưu..." : "Lưu"}
                </Text>
              </Pressable>
            </View>
            <ScrollView
              contentContainerStyle={styles.formContent}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              <Text style={styles.fieldLabel}>Loại chỉ số</Text>
              <View style={styles.metricChoices}>
                {METRIC_TYPES.map(type => (
                  <Pressable
                    key={type}
                    accessibilityRole="button"
                    accessibilityState={{ selected: form.type === type }}
                    onPress={() => changeMetric(type)}
                    style={[styles.metricChoice, form.type === type && styles.metricChoiceActive]}
                  >
                    <Text style={[styles.metricChoiceText, form.type === type && styles.metricChoiceTextActive]}>
                      {metricName(type)}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <Text style={styles.fieldLabel}>
                {form.type === "bloodPressure" ? "Huyết áp (mmHg)" : metricName(form.type) + " (" + HEALTH_METRICS[form.type].unit + ")"}
              </Text>
              <View style={styles.inputRow}>
                <View style={styles.inputColumn}>
                  <Text style={styles.inputHint}>
                    {form.type === "bloodPressure" ? "Tâm thu" : "Giá trị"}
                  </Text>
                  <TextInput
                    accessibilityLabel={form.type === "bloodPressure" ? "Huyết áp tâm thu" : "Giá trị đo"}
                    value={form.valueText}
                    onChangeText={value => setForm(current => ({ ...current, valueText: value }))}
                    keyboardType="decimal-pad"
                    placeholder={form.type === "bloodPressure" ? "120" : "Nhập số"}
                    style={styles.input}
                    selectTextOnFocus
                  />
                </View>
                {form.type === "bloodPressure" && (
                  <View style={styles.inputColumn}>
                    <Text style={styles.inputHint}>Tâm trương</Text>
                    <TextInput
                      accessibilityLabel="Huyết áp tâm trương"
                      value={form.secondaryText}
                      onChangeText={value => setForm(current => ({ ...current, secondaryText: value }))}
                      keyboardType="number-pad"
                      placeholder="80"
                      style={styles.input}
                      selectTextOnFocus
                    />
                  </View>
                )}
              </View>

              <Text style={styles.fieldLabel}>Thời gian đo</Text>
              <View style={styles.inputRow}>
                <View style={styles.inputColumn}>
                  <Text style={styles.inputHint}>Ngày (dd/mm/yyyy)</Text>
                  <TextInput
                    accessibilityLabel="Ngày đo"
                    value={form.dateText}
                    onChangeText={value => setForm(current => ({ ...current, dateText: value }))}
                    keyboardType="numbers-and-punctuation"
                    placeholder="30/11/2026"
                    style={styles.input}
                  />
                </View>
                <View style={styles.inputColumn}>
                  <Text style={styles.inputHint}>Giờ (24 giờ)</Text>
                  <TextInput
                    accessibilityLabel="Giờ đo"
                    value={form.timeText}
                    onChangeText={value => setForm(current => ({ ...current, timeText: value }))}
                    keyboardType="numbers-and-punctuation"
                    placeholder="08:30"
                    style={styles.input}
                  />
                </View>
              </View>

              <Text style={styles.fieldLabel}>Ghi chú (không bắt buộc)</Text>
              <TextInput
                accessibilityLabel="Ghi chú lần đo"
                value={form.note}
                onChangeText={value => setForm(current => ({ ...current, note: value }))}
                placeholder="Ví dụ: đo sau khi nghỉ ngơi..."
                multiline
                maxLength={500}
                style={[styles.input, styles.noteInput]}
              />
              <Text style={styles.formHint}>
                Chỉ nhập số liệu đọc được từ thiết bị đo. Ứng dụng không tự chẩn đoán hoặc đề xuất điều trị.
              </Text>
              <Pressable
                accessibilityRole="button"
                disabled={saving}
                onPress={() => void saveRecord()}
                style={[styles.primaryButton, saving && styles.disabledButton]}
              >
                {saving
                  ? <ActivityIndicator color={colors.white} />
                  : <Text style={styles.primaryButtonText}>{editing ? "Lưu thay đổi" : "Lưu chỉ số"}</Text>}
              </Pressable>
            </ScrollView>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  header: { paddingHorizontal: 18, paddingTop: 6, paddingBottom: 10, gap: 5 },
  backButton: { alignSelf: "flex-start", minHeight: 30, justifyContent: "center" },
  backText: { color: colors.primary, fontSize: 15, fontWeight: "700" },
  headerTitle: { color: colors.text, fontSize: 23, fontWeight: "800" },
  content: { paddingHorizontal: 16, paddingTop: 5, paddingBottom: 32, gap: 14 },
  intro: { gap: 4 },
  pageTitle: { color: colors.text, fontSize: 21, fontWeight: "800" },
  muted: { color: colors.muted, fontSize: 13, lineHeight: 19 },
  selectorSection: { gap: 9 },
  sectionTitle: { color: colors.text, fontSize: 17, fontWeight: "800" },
  sectionHint: { color: colors.muted, fontSize: 11, fontWeight: "600" },
  loadingRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8 },
  personList: { gap: 7 },
  personOption: { minHeight: 48, paddingHorizontal: 13, borderWidth: 1, borderColor: colors.border, borderRadius: 12, backgroundColor: colors.surface, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  personOptionActive: { borderColor: colors.primary, backgroundColor: colors.soft },
  personName: { color: colors.text, fontSize: 15, fontWeight: "600" },
  personNameActive: { color: colors.primaryDark, fontWeight: "800" },
  personCheck: { color: colors.primary, fontSize: 19, fontWeight: "800" },
  ownerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  ownerCopy: { flex: 1, gap: 2 },
  ownerLabel: { color: colors.muted, fontSize: 11, fontWeight: "600" },
  ownerName: { color: colors.text, fontSize: 16, fontWeight: "800" },
  addButton: { minHeight: 44, paddingHorizontal: 13, borderRadius: 12, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
  addButtonText: { color: colors.white, fontSize: 13, fontWeight: "800" },
  sectionHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  overviewGrid: { flexDirection: "row", flexWrap: "wrap", gap: 9 },
  metricTile: { width: "48%", flexGrow: 1, minHeight: 92, padding: 11, borderWidth: 1, borderColor: colors.border, borderRadius: 13, backgroundColor: colors.surface, gap: 4 },
  metricTileLabel: { color: colors.muted, fontSize: 12, fontWeight: "700" },
  metricTileValue: { color: colors.primaryDark, fontSize: 19, fontWeight: "800" },
  metricTileUnit: { color: colors.muted, fontSize: 10, fontWeight: "600" },
  metricTileDate: { color: colors.muted, fontSize: 10 },
  metricTileEmpty: { color: colors.muted, fontSize: 13, paddingTop: 7 },
  filterRow: { gap: 7, paddingRight: 8 },
  filterChip: { minHeight: 36, paddingHorizontal: 13, borderRadius: 99, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center" },
  filterChipActive: { borderColor: colors.primary, backgroundColor: colors.soft },
  filterText: { color: colors.muted, fontSize: 12, fontWeight: "700" },
  filterTextActive: { color: colors.primaryDark },
  chartCard: { padding: 13, borderWidth: 1, borderColor: colors.border, borderRadius: 14, backgroundColor: colors.surface, gap: 8 },
  chartTitle: { color: colors.text, fontSize: 15, fontWeight: "800" },
  chartSubtitle: { color: colors.muted, fontSize: 11 },
  chartFrame: { flexDirection: "row", gap: 7, minHeight: 142, paddingTop: 5 },
  chartYAxis: { width: 42, justifyContent: "space-between", alignItems: "flex-end", paddingBottom: 20 },
  axisValue: { color: colors.muted, fontSize: 9, fontVariant: ["tabular-nums"] },
  axisUnit: { color: colors.muted, fontSize: 9 },
  chartPlot: { flex: 1, minHeight: 142, flexDirection: "row", alignItems: "flex-end", justifyContent: "space-around", borderBottomWidth: 1, borderLeftWidth: 1, borderColor: colors.border, paddingHorizontal: 3 },
  chartColumn: { flex: 1, minWidth: 0, alignItems: "center", justifyContent: "flex-end", gap: 4 },
  chartValue: { color: colors.text, fontSize: 9, fontWeight: "700" },
  chartBarTrack: { height: 90, width: "58%", justifyContent: "flex-end", alignItems: "center" },
  chartBar: { width: "100%", borderTopLeftRadius: 5, borderTopRightRadius: 5, backgroundColor: colors.primary },
  chartDate: { color: colors.muted, fontSize: 9, paddingBottom: 3 },
  historyList: { borderWidth: 1, borderColor: colors.border, borderRadius: 13, backgroundColor: colors.surface, overflow: "hidden" },
  historyItem: { borderBottomWidth: 1, borderBottomColor: colors.border },
  historyPressable: { minHeight: 66, paddingHorizontal: 12, paddingVertical: 9, flexDirection: "row", alignItems: "center", gap: 8 },
  historyCopy: { flex: 1, gap: 3 },
  historyMetric: { color: colors.text, fontSize: 14, fontWeight: "800" },
  historyDate: { color: colors.muted, fontSize: 11 },
  historyValueWrap: { alignItems: "flex-end", gap: 1 },
  historyValue: { color: colors.primaryDark, fontSize: 16, fontWeight: "800" },
  historyUnit: { color: colors.muted, fontSize: 10 },
  expandMark: { color: colors.primary, fontSize: 21, fontWeight: "700", paddingLeft: 2 },
  detailPanel: { paddingHorizontal: 13, paddingBottom: 12, gap: 5 },
  detailLabel: { color: colors.muted, fontSize: 11, fontWeight: "700" },
  detailText: { color: colors.text, fontSize: 13, lineHeight: 19 },
  editButton: { alignSelf: "flex-start", marginTop: 5, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 10, backgroundColor: colors.soft },
  editButtonText: { color: colors.primaryDark, fontSize: 12, fontWeight: "800" },
  loadingPanel: { minHeight: 100, alignItems: "center", justifyContent: "center", gap: 9 },
  messageBox: { padding: 12, borderRadius: 12, backgroundColor: "#FEE4E2" },
  errorText: { color: "#B42318", fontSize: 13, lineHeight: 19 },
  emptyPanel: { padding: 16, borderWidth: 1, borderColor: colors.border, borderRadius: 13, backgroundColor: colors.surface, gap: 8 },
  emptyTitle: { color: colors.text, fontSize: 16, fontWeight: "800" },
  emptyText: { color: colors.muted, fontSize: 13, lineHeight: 19, paddingVertical: 6 },
  primaryButton: { minHeight: 48, paddingHorizontal: 15, borderRadius: 12, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center", marginTop: 5 },
  primaryButtonText: { color: colors.white, fontSize: 14, fontWeight: "800" },
  disabledButton: { opacity: 0.55 },
  disclaimer: { color: colors.muted, fontSize: 11, lineHeight: 17, paddingTop: 3 },
  modalSafe: { flex: 1, backgroundColor: colors.background },
  modalFlex: { flex: 1 },
  modalHeader: { minHeight: 54, paddingHorizontal: 17, flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface },
  modalCancel: { color: colors.muted, fontSize: 15, fontWeight: "600" },
  modalTitle: { color: colors.text, fontSize: 16, fontWeight: "800" },
  modalSave: { color: colors.primary, fontSize: 15, fontWeight: "800" },
  disabledText: { opacity: 0.5 },
  formContent: { padding: 17, paddingBottom: 35, gap: 11 },
  fieldLabel: { color: colors.text, fontSize: 14, fontWeight: "800", marginTop: 3 },
  metricChoices: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  metricChoice: { minHeight: 38, paddingHorizontal: 12, borderWidth: 1, borderColor: colors.border, borderRadius: 99, backgroundColor: colors.surface, justifyContent: "center" },
  metricChoiceActive: { borderColor: colors.primary, backgroundColor: colors.soft },
  metricChoiceText: { color: colors.muted, fontSize: 12, fontWeight: "700" },
  metricChoiceTextActive: { color: colors.primaryDark },
  inputRow: { flexDirection: "row", gap: 10 },
  inputColumn: { flex: 1, gap: 5 },
  inputHint: { color: colors.muted, fontSize: 11, fontWeight: "600" },
  input: { minHeight: 48, borderWidth: 1, borderColor: colors.border, borderRadius: 11, backgroundColor: colors.surface, paddingHorizontal: 12, paddingVertical: 10, color: colors.text, fontSize: 16 },
  noteInput: { minHeight: 88, textAlignVertical: "top" },
  formHint: { color: colors.muted, fontSize: 11, lineHeight: 17 },
});