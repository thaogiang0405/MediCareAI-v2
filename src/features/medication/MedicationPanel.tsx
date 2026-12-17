import { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator, Alert, Image, Keyboard, KeyboardAvoidingView, Modal, PanResponder, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
} from "react-native";
import type { User } from "firebase/auth";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { ChevronRight, ChevronDown, MoreHorizontal, Plus, Camera, History, Clock, Image as ImageIcon } from "lucide-react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useAuth } from "@/features/auth/AuthProvider";
import type { Profile } from "@/features/profile/profile";
import { colors } from "@/theme";
import SeniorMedicationDetail from "./SeniorMedicationDetail";
import MedicationTimePicker from "./MedicationTimePicker";
import { MedicationPhoto, MedicationPhotoField } from "./MedicationPhoto";
import type { MedicationPhotoChange } from "./medicationPhotoStorage";
import { watchConnections, type ConnectionRecord } from "@/features/connection/connection";
import { selectRequestedConnection } from "@/features/connection/caregiverSelection";
import {
  createMedicationRequest, deleteMedication, medicationErrorMessage,
  MedicationPhotoConflictError,
  reactivateMedication, reviewMedicationRequest, saveMedication, stopMedication,
  watchMedicationIntakeLogs, watchMedicationNotifications, watchMedicationRequests,
  watchMedications, type MedicationIntakeLogRecord, type MedicationNotificationRecord,
  type MedicationRecord, type MedicationRequestRecord, type MedicationRequestType,
} from "./medication";
import {
  loadPrescriptionImage, prescriptionErrorMessage, watchPrescriptions,
  type PrescriptionRecord,
} from "./prescriptions";
import {
  MEDICATION_FORMS, medicationValidationError, normalizeMedicationDraft, isCalendarDate,
  type MedicationDraft, type MedicationForm,
} from "./validation";

const EMPTY: MedicationDraft = {
  name: "", strengthText: "", dosage: "", dosageUnit: "viên", dosageForm: "tablet",
  frequency: 1, intakeTimes: ["08:00"], directionsText: "", startDate: "", endDate: "", notes: "",
};

export type MedicationPanelView = "medications" | "updates";

export default function MedicationPanel({
  compact = false,
  view = "medications",
  detailId = null,
  requestedSeniorUid = "",
  onDetailChange,
}: {
  compact?: boolean;
  view?: MedicationPanelView;
  detailId?: string | null;
  requestedSeniorUid?: string;
  onDetailChange?: (id: string | null) => void;
} = {}) {
  const { user, profile } = useAuth();
  if (!user || !profile) return null;
  return (
    <MedicationContent
      key={user.uid + ":" + (profile.role === "family" ? requestedSeniorUid : "")}
      user={user}
      profile={profile}
      compact={compact}
      view={view}
      detailId={detailId}
      requestedSeniorUid={profile.role === "family" ? requestedSeniorUid : ""}
      onDetailChange={onDetailChange}
    />
  );
}

function MedicationContent({
  user,
  profile,
  compact,
  view,
  detailId,
  requestedSeniorUid,
  onDetailChange,
}: {
  user: User;
  profile: Profile;
  compact: boolean;
  view: MedicationPanelView;
  detailId: string | null;
  requestedSeniorUid: string;
  onDetailChange?: (id: string | null) => void;
}) {
  const family = profile.role === "family";
  const seniorPage = !family && compact && view === "medications";
  const [showHistory, setShowHistory] = useState(false);
  const [profilePickerOpen, setProfilePickerOpen] = useState(false);
  const [expandedSection, setExpandedSection] = useState<"notifications" | "requests" | "history" | null>(null);
  const [openMedicationActions, setOpenMedicationActions] = useState<string | null>(null);
  const [formError, setFormError] = useState("");
  const [photoChange, setPhotoChange] = useState<MedicationPhotoChange>();
  const [photoPicking, setPhotoPicking] = useState(false);
  const savedTimes = useRef<string[]>([]);
  const router = useRouter();
  const [connections, setConnections] = useState<ConnectionRecord[] | null>(family ? null : []);
  const [seniorConnections, setSeniorConnections] = useState<ConnectionRecord[]>([]);
  const [seniorUid, setSeniorUid] = useState(family ? requestedSeniorUid : user.uid);
  const [medicationSnapshot, setMedicationSnapshot] = useState<{
    scope: string;
    medications: MedicationRecord[];
  } | null>(null);
  const [medicationFailure, setMedicationFailure] = useState<{
    scope: string;
    message: string;
  } | null>(null);
  const [connectionError, setConnectionError] = useState("");
  const [tab, setTab] = useState<"active" | "inactive">("active");
  const [editor, setEditor] = useState(false);
  const [editing, setEditing] = useState<MedicationRecord | null>(null);
  const [draft, setDraft] = useState<MedicationDraft>(EMPTY);
  const [busy, setBusy] = useState(false);
  const actionLock = useRef(false);
  const [retry, setRetry] = useState(0);
  const [editorOwner, setEditorOwner] = useState("");
  const [calendar, setCalendar] = useState<"startDate" | "endDate" | null>(null);
  const [requestReason, setRequestReason] = useState("");
  const [requestSnapshot, setRequestSnapshot] = useState<{ scope: string; items: MedicationRequestRecord[] } | null>(null);
  const [intakeSnapshot, setIntakeSnapshot] = useState<{ scope: string; items: MedicationIntakeLogRecord[] } | null>(null);
  const [notificationSnapshot, setNotificationSnapshot] = useState<{ scope: string; items: MedicationNotificationRecord[] } | null>(null);
  const [requestError, setRequestError] = useState("");
  const [intakeError, setIntakeError] = useState("");
  const [notificationError, setNotificationError] = useState("");
  const [prescriptionSnapshot, setPrescriptionSnapshot] = useState<{ scope: string; items: PrescriptionRecord[] } | null>(null);
  const [prescriptionFailure, setPrescriptionFailure] = useState<{ scope: string; message: string } | null>(null);
  const [sourceImageLoading, setSourceImageLoading] = useState<{ scope: string; prescriptionId: string } | null>(null);
  const [sourceImage, setSourceImage] = useState<{ scope: string; uri: string; medicationName: string } | null>(null);

  useEffect(() => {
    if (!family) return;
    return watchConnections(
      user.uid,
      "family",
      value => {
        setConnections(value);
        setConnectionError("");
      },
      error => { setConnections(null); setConnectionError(medicationErrorMessage(error)); },
      requestedSeniorUid ? () => { setConnections(null); setConnectionError("Chưa xác minh được kết nối. Kiểm tra mạng hoặc thử tải lại."); } : undefined,
    );
  }, [family, user.uid, retry, requestedSeniorUid]);

  // Names from authorized connections are a fallback for older events outside the feed.
  useEffect(() => {
    if (family) return;
    return watchConnections(user.uid, "senior", setSeniorConnections, () => setSeniorConnections([]), () => setSeniorConnections([]));
  }, [family, user.uid, retry]);

  const selectedConnection = family && !connectionError
    ? requestedSeniorUid
      ? selectRequestedConnection(connections, user.uid, requestedSeniorUid)
      : connections?.find(item => item.seniorUid === seniorUid)
    : undefined;
  const selectedSeniorUid = family ? selectedConnection?.seniorUid ?? "" : user.uid;
  const scope = selectedSeniorUid ? selectedSeniorUid + ":" + (selectedConnection?.id ?? "self") + ":" + retry : "";

  useEffect(() => {
    if (!selectedSeniorUid) return;
    return watchMedications(
      selectedSeniorUid,
      value => {
        setMedicationSnapshot({ scope, medications: value });
        setMedicationFailure(null);
      },
      error => {
        setMedicationSnapshot(null);
        setMedicationFailure({ scope, message: medicationErrorMessage(error) });
      },
    );
  }, [selectedSeniorUid, scope]);

  useEffect(() => {
    if (!selectedSeniorUid) return;
    return watchMedicationRequests(
      selectedSeniorUid,
      user.uid,
      profile.role,
      value => {
        setRequestSnapshot({ scope, items: value });
        setRequestError("");
      },
      error => {
        setRequestSnapshot(null);
        setRequestError(medicationErrorMessage(error));
      },
    );
  }, [selectedSeniorUid, scope, user.uid, profile.role]);

  useEffect(() => {
    if (!selectedSeniorUid) return;
    return watchMedicationIntakeLogs(
      selectedSeniorUid,
      value => {
        setIntakeSnapshot({ scope, items: value });
        setIntakeError("");
      },
      error => {
        setIntakeSnapshot(null);
        setIntakeError(medicationErrorMessage(error));
      },
    );
  }, [selectedSeniorUid, scope]);

  useEffect(() => {
    if (!selectedSeniorUid) return;
    return watchMedicationNotifications(
      selectedSeniorUid,
      value => {
        setNotificationSnapshot({ scope, items: value });
        setNotificationError("");
      },
      error => {
        setNotificationSnapshot(null);
        setNotificationError(medicationErrorMessage(error));
      },
    );
  }, [selectedSeniorUid, scope]);

  useEffect(() => {
    if (!selectedSeniorUid) return;
    return watchPrescriptions(
      selectedSeniorUid,
      value => {
        setPrescriptionSnapshot({ scope, items: value });
        setPrescriptionFailure(null);
      },
      error => {
        setPrescriptionSnapshot(null);
        setPrescriptionFailure({ scope, message: prescriptionErrorMessage(error) });
      },
    );
  }, [selectedSeniorUid, scope]);

  const prescriptions = scope && prescriptionSnapshot?.scope === scope ? prescriptionSnapshot.items : null;
  const prescriptionError = scope && prescriptionFailure?.scope === scope ? prescriptionFailure.message : "";
  const requests = scope && requestSnapshot?.scope === scope ? requestSnapshot.items : null;
  const intakeLogs = scope && intakeSnapshot?.scope === scope ? intakeSnapshot.items : null;
  const notifications = scope && notificationSnapshot?.scope === scope ? notificationSnapshot.items : null;

  const medications = scope && medicationSnapshot?.scope === scope
    ? medicationSnapshot.medications
    : null;
  const medicationError = scope && medicationFailure?.scope === scope
    ? medicationFailure.message
    : "";
  const loadError = connectionError || medicationError;

  const visible = useMemo(
    () => (medications ?? []).filter(item => item.status === tab),
    [medications, tab],
  );
  const activeCount = (medications ?? []).filter(item => item.status === "active").length;
  const pendingRequests = requests?.filter(item => item.status === "pending") ?? null;
  const pendingRequestCount = pendingRequests?.length ?? null;
  const inboxNotifications = filterProposalNotifications(notifications, pendingRequests);
  const displayedRequests = pendingRequests;

  function senderName(request: MedicationRequestRecord) {
    return resolveProposalSender(request, user.uid, profile.fullName, notifications, family ? connections ?? [] : seniorConnections);
  }

  function openCreate() {
    setFormError("");
    setPhotoChange(undefined);
    savedTimes.current = [];
    setEditorOwner(scope);
    setCalendar(null);
    setEditing(null);
    setRequestReason("");
    setDraft(seniorPage ? { ...EMPTY, intakeTimes: [""] } : EMPTY);
    setEditor(true);
  }

  function openEdit(item: MedicationRecord) {
    setFormError("");
    setPhotoChange(undefined);
    savedTimes.current = [...item.intakeTimes];
    setEditorOwner(scope);
    setCalendar(null);
    // Keep the photo reference from the moment the editor opens.
    setEditing(item);
    setRequestReason("");
    setDraft({
      name: item.name, strengthText: item.strengthText, dosage: item.dosage,
      dosageUnit: item.dosageUnit, dosageForm: item.dosageForm,
      frequency: item.frequency, intakeTimes: seniorPage ? Array.from({length: item.frequency}, (_, i) => item.intakeTimes[i] ?? "") : item.intakeTimes.length ? item.intakeTimes : ["08:00"],
      directionsText: item.directionsText, startDate: item.startDate,
      endDate: item.endDate, notes: item.notes,
    });
    setEditor(true);
  }

  function patch<K extends keyof MedicationDraft>(key: K, value: MedicationDraft[K]) {
    if (seniorPage) setFormError("");
    setDraft(current => ({ ...current, [key]: value }));
  }

  function changeFrequency(count: number) {
    if (count < 1 || count > 6) return;
    if (seniorPage) {
      draft.intakeTimes.forEach((time, index) => { savedTimes.current[index] = time; });
      setFormError("");
      setDraft(current => ({ ...current, frequency: count, intakeTimes: Array.from({ length: count }, (_, index) => current.intakeTimes[index] ?? savedTimes.current[index] ?? "") }));
      return;
    }
    setDraft(current => ({
      ...current,
      frequency: count,
      intakeTimes: Array.from({ length: count }, (_, index) => current.intakeTimes[index] ?? ""),
    }));
  }

  async function submit() {
    if (actionLock.current || photoPicking || !isReady || editorOwner !== scope) return;
    const error = medicationValidationError(draft);
    if (error) {
      if (seniorPage) setFormError(error);
      Alert.alert("Thông tin thuốc", error);
      return;
    }
    actionLock.current = true;
    setBusy(true);
    try {
      const normalized = normalizeMedicationDraft(draft);
      if (family) {
        await createMedicationRequest(
          user, profile, selectedSeniorUid,
          editing ? "update" : "create",
          editing?.id ?? null,
          normalized.name,
          normalized,
          requestReason,
        );
      } else {
        await saveMedication(user, profile, selectedSeniorUid, editing, normalized, photoChange);
      }
      setEditor(false);
      Alert.alert("Quản lý thuốc", family
        ? "Đã gửi đề xuất. Người cao tuổi và những người chăm sóc đang kết nối sẽ thấy thông báo trong ứng dụng."
        : (editing ? "Đã cập nhật thông tin thuốc." : "Đã thêm thuốc mới."));
    } catch (error) {
      const message = medicationErrorMessage(error);
      if (error instanceof MedicationPhotoConflictError) {
        Alert.alert("Ảnh thuốc đã thay đổi", message, [{
          text: "Tải lại danh sách",
          onPress: () => {
            setEditor(false);
            setCalendar(null);
            setRetry(value => value + 1);
          },
        }]);
        return;
      }
      if (photoChange && seniorPage) setFormError(message);
      Alert.alert("Quản lý thuốc", message);
    } finally {
      actionLock.current = false;
      setBusy(false);
    }
  }

  function confirmStop(item: MedicationRecord) {
    const title = family ? "Đề xuất ngừng thuốc?" : "Ngừng sử dụng thuốc?";
    const message = family
      ? "Đề xuất sẽ được gửi cho người cao tuổi. Thuốc vẫn được giữ nguyên cho đến khi họ quyết định."
      : "Thuốc sẽ chuyển sang mục Đã ngừng. Ứng dụng ghi lại thời điểm và thông báo cho những người chăm sóc đang kết nối.";
    Alert.alert(title, seniorPage ? item.name + "\n\n" + message : message, [
      { text: "Để sau", style: "cancel" },
      {
        text: family ? "Gửi đề xuất" : "Ngừng sử dụng",
        style: "destructive",
        onPress: () => void perform(async () => {
          if (family) {
            await createMedicationRequest(user, profile, selectedSeniorUid, "stop", item.id, item.name, null, "Đề xuất ngừng sử dụng thuốc.");
          } else {
            await stopMedication(user, profile, selectedSeniorUid, item);
            setTab("inactive");
            if (seniorPage) onDetailChange?.(null);
          }
        }, family
          ? "Đã gửi đề xuất ngừng thuốc và thông báo cho gia đình."
          : "Đã ngừng sử dụng thuốc và thông báo cho những người chăm sóc đang kết nối."),
      },
    ]);
  }

  function confirmReactivate(item: MedicationRecord, closeEditor = false) {
    Alert.alert(
      "Sử dụng lại thuốc?",
      "Thuốc sẽ chuyển từ mục Đã ngừng sang Đang sử dụng. Ứng dụng sẽ ghi lại thời điểm và thông báo cho những người chăm sóc đang kết nối.",
      [
        { text: "Để sau", style: "cancel" },
        {
          text: "Sử dụng lại",
          onPress: () => void perform(async () => {
            await reactivateMedication(user, profile, selectedSeniorUid, item);
            setTab("active");
            if (seniorPage) onDetailChange?.(null);
            if (closeEditor) setEditor(false);
          }, "Đã khôi phục thuốc và gửi thông báo cho người chăm sóc."),
        },
      ],
    );
  }

  function confirmDelete(item: MedicationRecord) {
    const title = family ? "Đề xuất xóa thuốc?" : "Xóa thuốc?";
    const message = family
      ? "Đề xuất sẽ được gửi cho người cao tuổi. Thuốc chưa bị xóa khỏi danh sách."
      : "Thuốc sẽ được ẩn khỏi danh sách. Dữ liệu không bị xóa vĩnh viễn.";
    Alert.alert(title, seniorPage ? item.name + "\n\n" + message : message, [
      { text: "Hủy", style: "cancel" },
      {
        text: family ? "Gửi đề xuất" : "Xóa thuốc",
        style: "destructive",
        onPress: () => void perform(
          () => family
            ? createMedicationRequest(user, profile, selectedSeniorUid, "delete", item.id, item.name, null, "Đề xuất xóa thuốc.")
            : deleteMedication(user, profile, selectedSeniorUid, item).then(() => { if (seniorPage) onDetailChange?.(null); }),
          family ? "Đã gửi đề xuất xóa thuốc và thông báo cho gia đình." : "Đã chuyển thuốc vào mục đã xóa.",
        ),
      },
    ]);
  }

  function confirmReview(item: MedicationRequestRecord, decision: "approved" | "rejected") {
    const approve = decision === "approved";
    Alert.alert(
      approve ? "Duyệt đề xuất?" : "Từ chối đề xuất?",
      approve
        ? "Nếu đồng ý, thay đổi sẽ được áp dụng vào danh sách thuốc chính thức."
        : "Đề xuất sẽ được đánh dấu từ chối; danh sách thuốc không thay đổi.",
      [
        { text: "Để sau", style: "cancel" },
        {
          text: approve ? "Đồng ý" : "Từ chối",
          style: approve ? "default" : "destructive",
          onPress: () => void perform(
            () => reviewMedicationRequest(user, profile, selectedSeniorUid, item, decision),
            approve ? "Đã duyệt và áp dụng đề xuất." : "Đã từ chối đề xuất.",
          ),
        },
      ],
    );
  }

  function openSchedule() {
    if (!isReady) return;
    router.push({pathname:"/medication-schedule",params:{seniorUid:selectedSeniorUid}});
  }

  async function openSourceImage(record: PrescriptionRecord, medicationName: string) {
    if (!scope || !selectedSeniorUid || sourceImageLoading?.scope === scope) return;
    const targetScope = scope;
    const targetSeniorUid = selectedSeniorUid;
    setSourceImageLoading({ scope: targetScope, prescriptionId: record.id });
    try {
      const uri = await loadPrescriptionImage(user, profile, targetSeniorUid, record);
      setSourceImage({ scope: targetScope, uri, medicationName });
    } catch (error) {
      Alert.alert("Ảnh đơn thuốc gốc", prescriptionErrorMessage(error));
      setSourceImage(current => current?.scope === targetScope ? null : current);
    } finally {
      setSourceImageLoading(current => current?.scope === targetScope && current.prescriptionId === record.id ? null : current);
    }
  }

  async function perform(task: () => Promise<void>, success: string) {
    if (actionLock.current || !isReady) return;
    actionLock.current = true;
    setBusy(true);
    try {
      await task();
      Alert.alert("Quản lý thuốc", success);
    } catch (error) {
      Alert.alert("Quản lý thuốc", medicationErrorMessage(error));
    } finally {
      actionLock.current = false;
      setBusy(false);
    }
  }

  const isReady = !!selectedSeniorUid && medications !== null && !loadError;
  const detailOpen = seniorPage && detailId !== null;
  const detailItem = detailOpen ? medications?.find(item => item.id === detailId && item.status !== "deleted") : undefined;
  const detailPrescription = detailItem ? prescriptions?.find(record => record.linkedMedicationIds.includes(detailItem.id)) : undefined;

  const notificationPanel = (
    <View style={[styles.requestPanel, family && styles.caregiverSection]}>
      {family ? (
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: expandedSection === "notifications" }}
          style={styles.sectionToggle} onPress={() => setExpandedSection(value => value === "notifications" ? null : "notifications")}>
          <View style={styles.flex}>
            <Text style={styles.accessibleSectionHeading}>Thông báo thuốc</Text>
            <Text style={styles.accessibleSupportingText}>Xem kết quả và cập nhật về thuốc.</Text>
          </View>
          <ChevronDown size={21} color={colors.primaryDark}/>
        </Pressable>
      ) : <Text style={styles.accessibleSectionHeading}>Thông báo thuốc</Text>}
      {(!family || expandedSection === "notifications") && (
        <>
          <Text style={styles.accessibleSupportingText}>Đánh dấu đã đọc, sau đó vuốt sang trái để xóa.</Text>
          {notificationError ? <Text style={styles.error}>{notificationError}</Text> : inboxNotifications === null
            ? <View style={styles.loading}><ActivityIndicator color={colors.primary}/><Text style={styles.muted}>Đang tải thông báo...</Text></View>
            : <MedicationNotificationList key={user.uid + ":" + selectedSeniorUid + ":" + profile.role}
                storageKey={family ? "medicare:caregiver-notification-preferences:v1:" + user.uid + ":" + selectedSeniorUid : notificationPreferenceKey(user.uid)}
                notifications={inboxNotifications} requests={requestError ? null : requests}/>}
        </>
      )}
    </View>
  );
  const requestPanel = (
    <View style={[styles.requestPanel, family && styles.caregiverSection]}>
            {family ? (
              <Pressable accessibilityRole="button" accessibilityState={{ expanded: expandedSection === "requests" }}
                style={styles.sectionToggle} onPress={() => setExpandedSection(value => value === "requests" ? null : "requests")}>
                <View style={styles.flex}>
                  <Text style={styles.accessibleSectionHeading}>Đề xuất chờ duyệt</Text>
                  <Text style={styles.accessibleSupportingText}>{pendingRequestCount === null ? "Đang tải..." : pendingRequestCount + " đề xuất chờ người cao tuổi quyết định"}</Text>
                </View>
                <ChevronDown size={21} color={colors.primaryDark}/>
              </Pressable>
            ) : <Text style={styles.accessibleSectionHeading}>Đề xuất cần duyệt</Text>}
            {requestError ? <Text style={styles.error}>{requestError}</Text> : displayedRequests === null
              ? <View style={styles.loading}><ActivityIndicator color={colors.primary} /><Text style={styles.muted}>Đang tải đề xuất...</Text></View>
              : displayedRequests.length === 0
                ? <Text style={styles.muted}>Không có đề xuất chờ duyệt.</Text>
                : family && expandedSection !== "requests"
                  ? <View style={styles.sectionSummary}>
                      <Text style={styles.accessibleBody}>{requestTypeLabel(displayedRequests[0].requestType)}: {displayedRequests[0].medicationName}</Text>
                      <Text style={styles.accessibleMeta}>Người gửi: {senderName(displayedRequests[0])}</Text>
                      <Text style={styles.accessibleMeta}>{formatMedicationTimestamp(displayedRequests[0].createdAt?.toDate())} · {requestStatusLabel(displayedRequests[0].status)}</Text>
                    </View>
                  : displayedRequests.map(request => {
                  const currentMedication = request.medicationId
                    ? medications?.find(item => item.id === request.medicationId)
                    : undefined;
                  const proposal = request.proposedData;
                  return (
                    <View key={request.id} style={styles.accessibleRequestCard}>
                      <Text style={styles.accessibleCardTitle}>{requestTypeLabel(request.requestType)}: {request.medicationName}</Text>
                      <Text style={styles.accessibleMeta}>Người gửi: {senderName(request)} · {requestStatusLabel(request.status)}</Text>
                      {!!currentMedication && <Text style={styles.accessibleBody}>
                        Thông tin hiện tại: {currentMedication.name} · {currentMedication.dosage} {currentMedication.dosageUnit} · {currentMedication.frequency} lần/ngày
                      </Text>}
                      {!!proposal && (
                        <View style={styles.accessibleRequestDetails}>
                          <Text style={styles.accessibleSubheading}>Thông tin đề xuất</Text>
                          <Text style={styles.accessibleBody}>Tên thuốc: {proposal.name}{proposal.strengthText ? " · " + proposal.strengthText : ""}</Text>
                          <Text style={styles.accessibleBody}>Liều dùng: {proposal.dosage} {proposal.dosageUnit} · Dạng: {MEDICATION_FORMS.find(form => form.value === proposal.dosageForm)?.label ?? "Khác"}</Text>
                          <Text style={styles.accessibleBody}>Số lần: {proposal.frequency} lần/ngày · Giờ: {proposal.intakeTimes.join(" · ")}</Text>
                          {!!proposal.directionsText && <Text style={styles.accessibleBody}>Hướng dẫn: {proposal.directionsText}</Text>}
                          <Text style={styles.accessibleBody}>Thời gian: {proposal.startDate || "Chưa đặt ngày bắt đầu"} – {proposal.endDate || "Không đặt ngày kết thúc"}</Text>
                          {!!proposal.notes && <Text style={styles.accessibleBody}>Ghi chú: {proposal.notes}</Text>}
                        </View>
                      )}
                      {!!request.reason && <Text style={styles.accessibleBody}>Lý do: {request.reason}</Text>}
                      {!!request.reviewNote && <Text style={styles.accessibleBody}>Phản hồi: {request.reviewNote}</Text>}
                      {!family && request.status === "pending" && (
                        <View style={styles.actions}>
                          <Pressable accessibilityRole="button" disabled={busy} style={[styles.primaryButton, styles.accessibleReviewButton]} onPress={() => confirmReview(request, "approved")}><Text style={[styles.primaryText, styles.accessiblePrimaryActionText]}>Duyệt và áp dụng</Text></Pressable>
                          <Pressable accessibilityRole="button" disabled={busy} style={[styles.deleteButton, styles.accessibleRejectButton]} onPress={() => confirmReview(request, "rejected")}><Text style={[styles.deleteText, styles.accessibleRejectText]}>Từ chối</Text></Pressable>
                        </View>
                      )}
                    </View>
                  );
                })}
          </View>
  );

  return (
    <View style={[styles.panel, (seniorPage || family) && styles.standalonePanel]}>
      {!detailOpen && !family && <View style={[styles.heading, seniorPage && styles.overview]}>
        <View style={styles.flex}>
          <Text style={[styles.title, compact && view === "updates" && styles.updatesTitle]}>
            {family
              ? "Quản lý thuốc người thân"
              : compact && view === "updates"
                ? "Thông tin từ người thân"
                : seniorPage ? "Thuốc đang sử dụng" : "Thuốc của tôi"}
          </Text>
          <Text style={[styles.subtitle, compact && view === "updates" && styles.updatesSubtitle]}>
            {family
              ? "Bạn có thể xem thuốc, ghi nhận đã uống và gửi đề xuất. Chỉ người cao tuổi quyết định thay đổi danh sách thuốc."
              : compact && view === "updates"
                ? "Thông báo thuốc và đề xuất từ người chăm sóc đang kết nối."
                : compact
                  ? "Danh sách thuốc, ảnh đơn thuốc và lịch sử sử dụng."
                  : "Bạn quyết định và quản lý danh sách thuốc của mình. Người chăm sóc chỉ có thể gửi đề xuất."}
          </Text>
        </View>
        <View style={[styles.count, compact && view === "updates" && styles.pendingCount]}>
          <Text style={[styles.countText, compact && view === "updates" && styles.updatesCountText]}>
            {compact && view === "updates"
              ? pendingRequestCount === null ? "—" : pendingRequestCount
              : isReady ? activeCount : "—"}
          </Text>
          {compact && view === "updates" && <Text style={styles.updatesCountLabel}>Chờ duyệt</Text>}
        </View>
      </View>}

      {family && (
        <View style={styles.profileCard}>
          <View style={styles.profileHeader}>
            <View style={styles.flex}>
              <Text style={styles.fieldLabel}>Hồ sơ đang theo dõi</Text>
              <Text style={styles.profileName}>
                {selectedConnection?.seniorDisplayName ?? (connections === null ? "Đang tải hồ sơ..." : requestedSeniorUid ? "Đang xác minh hồ sơ" : "Chọn người cao tuổi")}
              </Text>
              {!!selectedConnection && <Text style={styles.profileMeta}>
                {medications === null ? "Đang tải danh sách thuốc..." : activeCount + " thuốc đang sử dụng"}
              </Text>}
            </View>
            {!requestedSeniorUid && !!selectedConnection && (connections?.length ?? 0) > 1 && (
              <Pressable accessibilityRole="button" accessibilityState={{ expanded: profilePickerOpen }} disabled={busy}
                style={styles.profileSwitch} onPress={() => setProfilePickerOpen(value => !value)}>
                <Text style={styles.profileSwitchText}>{profilePickerOpen ? "Đóng" : "Đổi hồ sơ"}</Text>
                <ChevronDown size={19} color={colors.primaryDark}/>
              </Pressable>
            )}
          </View>
          {connections === null && <View style={styles.loading}><ActivityIndicator color={colors.primary}/><Text style={styles.muted}>Đang tải kết nối...</Text></View>}
          {connections?.length === 0 && <Text style={styles.muted}>Bạn chưa có kết nối đang hoạt động.</Text>}
          {!requestedSeniorUid && !!connections?.length && (profilePickerOpen || !selectedConnection) && (
            <View style={styles.profileOptions}>
              {connections.map(person => (
                <Pressable key={person.id} accessibilityRole="button" accessibilityState={{ selected: seniorUid === person.seniorUid }}
                  disabled={busy} onPress={() => {
                    setSeniorUid(person.seniorUid);
                    setProfilePickerOpen(false);
                    setOpenMedicationActions(null);
                    setExpandedSection(null);
                    setEditor(false);
                    setCalendar(null);
                    setRetry(value => value + 1);
                  }} style={[styles.personOption, seniorUid === person.seniorUid && styles.personSelected]}>
                  <Text style={styles.personOptionText}>{person.seniorDisplayName}</Text>
                  <Text style={styles.personCheck}>{seniorUid === person.seniorUid ? "✓" : "›"}</Text>
                </Pressable>
              ))}
            </View>
          )}
          {requestedSeniorUid && connections !== null && !selectedConnection && <Text style={styles.error}>Hồ sơ này không còn kết nối hoặc bạn không có quyền truy cập.</Text>}
        </View>
      )}

      {!!loadError && <View style={styles.field}><Text style={styles.error}>{loadError}</Text><Pressable style={styles.secondaryButton} onPress={() => { setEditor(false); setCalendar(null); setRetry(value => value + 1); }}><Text style={styles.secondaryText}>Thử tải lại</Text></Pressable></View>}
      {!selectedSeniorUid && family && connections?.length === 0 && <Text style={styles.empty}>Kết nối với người cao tuổi để bắt đầu theo dõi thuốc.</Text>}
      {selectedSeniorUid && medications === null && !loadError && <View style={styles.loading}><ActivityIndicator color={colors.primary} /><Text style={styles.muted}>Đang tải danh sách thuốc...</Text></View>}

      {isReady && (
        <>
          {(!compact || view === "medications") && (
            <>
              {family ? (
                <View style={styles.quickActions}>
                  <Pressable accessibilityRole="button" disabled={busy} style={styles.quickAction} onPress={() => router.push({ pathname: "/ocr-probe", params: { seniorUid: selectedSeniorUid } })}>
                    <Camera size={21} color={colors.primaryDark}/>
                    <Text style={styles.quickActionText}>Nhập thuốc từ ảnh đơn thuốc</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" disabled={busy} style={styles.quickAction} onPress={() => router.push({ pathname: "/prescriptions", params: { seniorUid: selectedSeniorUid } })}>
                    <ImageIcon size={21} color={colors.primaryDark}/>
                    <Text style={styles.quickActionText}>Ảnh đơn thuốc đã lưu</Text>
                  </Pressable>
                </View>
              ) : !seniorPage && <Pressable disabled={busy} style={styles.secondaryButton} onPress={() => router.push({ pathname: "/ocr-probe", params: { seniorUid: selectedSeniorUid } })}><Text style={styles.secondaryText}>Nhập thuốc từ ảnh đơn thuốc</Text></Pressable>}
              {!family && !seniorPage && <Pressable disabled={busy} style={styles.secondaryButton} onPress={() => router.push({ pathname: "/prescriptions", params: { seniorUid: selectedSeniorUid } })}><Text style={styles.secondaryText}>Xem ảnh đơn thuốc đã lưu</Text></Pressable>}
              {!detailOpen && !!prescriptionError && <Text style={styles.error}>Không thể tải liên kết ảnh đơn thuốc: {prescriptionError}</Text>}
            </>
          )}
          {(!compact || view === "updates") && (
            <>
          {requestPanel}{notificationPanel}
            </>
          )}
          {(!compact || view === "medications") && (
            <>
          {!seniorPage && <>
          {!!intakeError && <Text style={styles.error}>{intakeError}</Text>}
          <View style={[styles.requestPanel, family && styles.caregiverSection]}>
            {family ? (
              <Pressable accessibilityRole="button" accessibilityState={{ expanded: expandedSection === "history" }}
                style={styles.sectionToggle} onPress={() => setExpandedSection(value => value === "history" ? null : "history")}>
                <View style={styles.flex}>
                  <Text style={styles.requestHeading}>Lịch sử ghi nhận uống thuốc</Text>
                  <Text style={styles.muted}>{intakeLogs === null ? "Đang tải..." : intakeLogs.length + " bản ghi gần nhất"}</Text>
                </View>
                <ChevronDown size={21} color={colors.primaryDark}/>
              </Pressable>
            ) : <Text style={styles.requestHeading}>Lịch sử ghi nhận uống thuốc</Text>}
            <Text style={styles.muted}>{family ? "Nhật ký do người dùng ghi nhận, không phải xác minh y tế độc lập." : "Nhật ký do người cao tuổi hoặc người chăm sóc ghi nhận; không phải xác minh y tế độc lập."}</Text>
            {intakeLogs === null
              ? <View style={styles.loading}><ActivityIndicator color={colors.primary} /><Text style={styles.muted}>Đang tải lịch sử...</Text></View>
              : intakeLogs.length === 0
                ? <Text style={styles.muted}>Chưa có lần uống thuốc nào được ghi nhận.</Text>
                : family && expandedSection !== "history"
                  ? <View style={styles.sectionSummary}>
                      <Text style={styles.detail}>{intakeLogs[0].medicationName}</Text>
                      <Text style={styles.muted}>{formatMedicationTimestamp(intakeLogs[0].takenAt?.toDate())} · {intakeLogs[0].recordedByRole === "caregiver" ? "Người chăm sóc" : "Người cao tuổi"}</Text>
                    </View>
                  : intakeLogs.slice(0, 10).map(log => (
                  <View key={log.id} style={styles.historyRow}>
                    <View style={styles.flex}>
                      <Text style={styles.detail}>{log.medicationName}</Text>
                      <Text style={styles.muted}>{family ? formatMedicationTimestamp(log.takenAt?.toDate()) : log.takenAt?.toDate().toLocaleString("vi-VN") ?? "Đang cập nhật"}</Text>
                    </View>
                    <Text style={styles.historyActor}>{log.recordedByRole === "caregiver" ? "Người chăm sóc" : "Người cao tuổi"}</Text>
                  </View>
                ))}
          </View>
          </>}
            </>
          )}
          {detailOpen && (detailItem ? <SeniorMedicationDetail
            key={detailItem.id}
            item={detailItem}
            busy={busy}
            notifications={notifications}
            notificationError={notificationError}
            intakeLogs={intakeLogs}
            intakeError={intakeError}
            prescriptionError={prescriptionError}
            prescriptionsLoading={prescriptions === null}
            imageBusy={!!sourceImageLoading && sourceImageLoading.scope === scope}
            onOpenPrescription={detailPrescription ? () => void openSourceImage(detailPrescription, detailItem.name) : undefined}
            onSchedule={openSchedule}
            onEdit={() => openEdit(detailItem)}
            onStop={() => confirmStop(detailItem)}
            onReactivate={() => confirmReactivate(detailItem)}
            onDelete={() => confirmDelete(detailItem)}
          /> : <Text style={styles.empty}>Thuốc không còn trong danh sách hiện tại.</Text>)}
          {(!compact || view === "medications") && !detailOpen && (
            <>
          {seniorPage && !detailOpen && <>
            <Pressable accessibilityRole="button" disabled={busy} style={styles.primaryButton} onPress={openCreate}><View style={styles.inlineAction}><Plus size={20} color={colors.white}/><Text style={styles.primaryText}>Thêm thuốc</Text></View></Pressable>
            <Pressable accessibilityRole="button" disabled={busy} style={styles.seniorAction} onPress={() => router.push({pathname:"/ocr-probe",params:{seniorUid:selectedSeniorUid}})}><View style={styles.inlineAction}><Camera size={20} color={colors.primary}/><Text style={styles.seniorActionText}>Nhập thuốc từ ảnh đơn thuốc</Text></View><Text style={styles.muted}>Chụp hoặc chọn ảnh, kiểm tra thông tin rồi xác nhận lưu.</Text></Pressable>
          </>}
          {!detailOpen && <View style={styles.tabs}>
            <Pressable onPress={() => { setTab("active"); setOpenMedicationActions(null); }} style={[styles.tab, tab === "active" && styles.tabActive]}>
              <Text style={[styles.tabText, family && styles.familyTabText, tab === "active" && styles.tabTextActive]}>Đang sử dụng ({activeCount})</Text>
            </Pressable>
            <Pressable onPress={() => { setTab("inactive"); setOpenMedicationActions(null); }} style={[styles.tab, tab === "inactive" && styles.tabActive]}>
              <Text style={[styles.tabText, family && styles.familyTabText, tab === "inactive" && styles.tabTextActive]}>Đã ngừng ({(medications ?? []).filter(item => item.status === "inactive").length})</Text>
            </Pressable>
          </View>}
          {visible.length === 0 ? (
            <Text style={styles.empty}>{tab === "active" ? "Chưa có thuốc nào. Hãy thêm thuốc đầu tiên." : "Chưa có thuốc nào đã ngừng sử dụng."}</Text>
          ) : visible.map(item => (
            <View key={item.id} style={[styles.medicationCard, family && styles.caregiverCard, seniorPage && styles.seniorCard]}>
              <View style={styles.medicationTop}>
                <MedicationPhoto compact transparent={seniorPage} ownerUid={selectedSeniorUid} medicationId={item.id} photo={item.photo} />
                <View style={styles.flex}>
                  <Text style={[styles.medicationName, family && styles.caregiverName, seniorPage && styles.seniorName]}>{item.name}</Text>
                  {!!item.strengthText && <Text style={[styles.muted, family && styles.caregiverStrength, seniorPage && styles.seniorStrength]}>{item.strengthText}</Text>}
                </View>
                {!seniorPage && <Text style={[styles.status, family && styles.caregiverStatus, item.status === "active" ? styles.statusActive : styles.statusInactive]}>{item.status === "active" ? "Đang dùng" : "Đã ngừng"}</Text>}
              </View>
              {seniorPage && <View style={{alignSelf:"flex-start"}}><Text style={[styles.status,styles.seniorStatus, item.status === "active" ? styles.statusActive : styles.statusInactive]}>{item.status === "active" ? "Đang dùng" : "Đã ngừng"}</Text></View>}
              <Text style={[styles.detail, family && styles.caregiverDetail, seniorPage && styles.seniorDetail]}>{seniorPage ? "Liều mỗi lần" : "Liều dùng"}: {item.dosage} {item.dosageUnit}</Text>
              <Text style={[styles.detail, family && styles.caregiverDetail, seniorPage && styles.seniorDetail]}>Giờ uống: {item.intakeTimes.length ? item.intakeTimes.join(" · ") : "Chưa thiết lập"}</Text>
              {seniorPage && !detailOpen ? (
                <Pressable
                  accessibilityRole="button"
                  style={styles.seniorAction}
                  onPress={() => {
                    if (onDetailChange) onDetailChange(item.id);
                  }}
                >
                  <View style={styles.inlineAction}>
                    <Text style={styles.seniorActionText}>Xem chi tiết</Text>
                    <ChevronRight size={20} color={colors.primary} />
                  </View>
                </Pressable>
              ) : <>
              {!!item.directionsText && <Text style={[styles.detail, family && styles.caregiverDetail]}>Hướng dẫn: {item.directionsText}</Text>}
              {!!item.startDate && <Text style={[styles.detail, family && styles.caregiverDetail]}>Bắt đầu: {item.startDate}{item.endDate ? "  •  Kết thúc: " + item.endDate : ""}</Text>}
              {!!item.notes && <Text style={[styles.detail, family && styles.caregiverDetail]}>Ghi chú: {item.notes}</Text>}
              {(() => {
                const latestStatusEvent = notifications?.find(event =>
                  event.medicationId === item.id
                  && (event.eventType === "medication_stopped" || event.eventType === "medication_reactivated")
                );
                if (!latestStatusEvent) return null;
                return <Text style={[styles.muted, family && styles.caregiverDetail]}>
                  {latestStatusEvent.eventType === "medication_stopped" ? "Đã ngừng" : "Đã sử dụng lại"} ngày
                  {" "}{family ? formatMedicationTimestamp(latestStatusEvent.createdAt?.toDate()) : latestStatusEvent.createdAt?.toDate().toLocaleString("vi-VN") ?? "đang cập nhật"}
                  {" · "}{latestStatusEvent.actorName}
                </Text>;
              })()}
              {(() => {
                const latestLog = intakeLogs?.find(log => log.medicationId === item.id);
                return latestLog ? <Text style={styles.muted}>
                  Ghi nhận gần nhất: {latestLog.takenAt?.toDate().toLocaleString("vi-VN") ?? "Đang cập nhật"}
                  {" · "}{latestLog.recordedByRole === "caregiver" ? "Người chăm sóc" : "Người cao tuổi"}
                </Text> : null;
              })()}
              {(() => {
                const sourcePrescription = prescriptions?.find(record => record.linkedMedicationIds.includes(item.id));
                if (!sourcePrescription) return null;
                const loading = sourceImageLoading?.scope === scope && sourceImageLoading.prescriptionId === sourcePrescription.id;
                return (
                  <Pressable
                    accessibilityRole="button"
                    disabled={!!sourceImageLoading && sourceImageLoading.scope === scope}
                    style={[styles.sourceImageButton, family && styles.caregiverSourceImage]}
                    onPress={() => void openSourceImage(sourcePrescription, item.name)}
                  >
                    {loading
                      ? <ActivityIndicator color={colors.primaryDark} />
                      : <Text style={[styles.sourceImageButtonText, family && styles.caregiverSourceImageText]}>Xem ảnh đơn thuốc gốc</Text>}
                  </Pressable>
                );
              })()}
              {family ? (
                <>
                  <View style={styles.caregiverActions}>
                    {item.status === "active" && (
                      <Pressable accessibilityRole="button" disabled={busy} style={[styles.primaryButton, styles.caregiverPrimary]} onPress={openSchedule}>
                        <Clock size={19} color={colors.white}/>
                        <Text style={styles.primaryText}>Ghi nhận đã uống</Text>
                      </Pressable>
                    )}
                    <Pressable accessibilityRole="button" accessibilityState={{ expanded: openMedicationActions === item.id }}
                      disabled={busy} style={styles.moreButton} onPress={() => setOpenMedicationActions(value => value === item.id ? null : item.id)}>
                      <MoreHorizontal size={21} color={colors.primaryDark}/>
                      <Text style={styles.moreButtonText}>Thao tác khác</Text>
                    </Pressable>
                  </View>
                  {openMedicationActions === item.id && (
                    <View style={styles.actionMenu}>
                      <Pressable accessibilityRole="button" disabled={busy} style={styles.menuAction} onPress={() => { setOpenMedicationActions(null); openEdit(item); }}>
                        <Text style={styles.menuActionText}>Đề xuất chỉnh sửa</Text>
                      </Pressable>
                      {item.status === "active" && <Pressable accessibilityRole="button" disabled={busy} style={styles.menuAction} onPress={() => { setOpenMedicationActions(null); confirmStop(item); }}>
                        <Text style={styles.menuActionText}>Đề xuất ngừng</Text>
                      </Pressable>}
                      <Pressable accessibilityRole="button" disabled={busy} style={[styles.menuAction, styles.menuDelete]} onPress={() => { setOpenMedicationActions(null); confirmDelete(item); }}>
                        <Text style={styles.menuDeleteText}>Đề xuất xóa</Text>
                      </Pressable>
                    </View>
                  )}
                </>
              ) : (
                <View style={[styles.actions, seniorPage && styles.detailActions]}>
                  {item.status === "active" && <Pressable disabled={busy} style={[styles.secondaryButton,seniorPage&&styles.largeAction]} onPress={openSchedule}><Text style={[styles.secondaryText,seniorPage&&styles.seniorActionText]}>Xác nhận theo lịch</Text></Pressable>}
                  <Pressable disabled={busy} style={[styles.secondaryButton,seniorPage&&styles.largeAction]} onPress={() => openEdit(item)}><Text style={[styles.secondaryText,seniorPage&&styles.seniorActionText]}>Chỉnh sửa</Text></Pressable>
                  {item.status === "active" && <Pressable disabled={busy} style={[styles.secondaryButton,seniorPage&&styles.largeAction]} onPress={() => confirmStop(item)}><Text style={[styles.secondaryText,seniorPage&&styles.seniorActionText]}>Ngừng dùng</Text></Pressable>}
                  {!family && item.status === "inactive" && <Pressable disabled={busy} style={styles.primaryButton} onPress={() => confirmReactivate(item)}><Text style={styles.primaryText}>Sử dụng lại</Text></Pressable>}
                  <Pressable disabled={busy} style={[styles.deleteButton,seniorPage&&styles.largeAction]} onPress={() => confirmDelete(item)}><Text style={[styles.deleteText,seniorPage&&styles.seniorDeleteText]}>Xóa</Text></Pressable>
                </View>
              )}
              </>}
            </View>
          ))}
          {!seniorPage && <Pressable style={styles.primaryButton} onPress={openCreate}><Text style={styles.primaryText}>{family ? "＋  Đề xuất thêm thuốc" : "＋  Thêm thuốc"}</Text></Pressable>}
          {seniorPage && !detailOpen && <>
            <Pressable accessibilityRole="button" disabled={busy} style={styles.seniorAction} onPress={()=>router.push({pathname:"/prescriptions",params:{seniorUid:selectedSeniorUid}})}><View style={styles.inlineAction}><ImageIcon size={20} color={colors.primary}/><Text style={styles.seniorActionText}>Ảnh đơn thuốc đã lưu</Text><ChevronRight size={20} color={colors.primary}/></View></Pressable>
            <Pressable accessibilityRole="button" accessibilityState={{expanded:showHistory}} style={styles.seniorAction} onPress={()=>setShowHistory(v=>!v)}><View style={styles.inlineAction}><History size={20} color={colors.primary}/><Text style={styles.seniorActionText}>{showHistory?"Thu gọn lịch sử uống thuốc":"Lịch sử uống thuốc"}</Text></View></Pressable>
            {showHistory && <>
          {!!intakeError && <Text style={styles.error}>{intakeError}</Text>}
          <View style={styles.requestPanel}>
            <Text style={styles.requestHeading}>Lịch sử ghi nhận uống thuốc (30 lần gần nhất)</Text>
            <Text style={styles.muted}>Nhật ký do người cao tuổi hoặc người chăm sóc ghi nhận; không phải xác minh y tế độc lập.</Text>
            {intakeLogs === null
              ? <View style={styles.loading}><ActivityIndicator color={colors.primary} /><Text style={styles.muted}>Đang tải lịch sử...</Text></View>
              : intakeLogs.length === 0
                ? <Text style={styles.muted}>Chưa có lần uống thuốc nào được ghi nhận.</Text>
                : intakeLogs.map(log => (
                  <View key={log.id} style={styles.historyRow}>
                    <View style={styles.flex}>
                      <Text style={styles.detail}>{log.medicationName}</Text>
                      <Text style={styles.muted}>{log.takenAt?.toDate().toLocaleString("vi-VN",{timeZone:"Asia/Ho_Chi_Minh"}) ?? "Đang cập nhật"}</Text>
                      {!!log.scheduledTime && <Text style={styles.detail}>Liều theo lịch: {log.scheduledDate ?? ""} {log.scheduledTime}{log.dosage ? " · " + log.dosage + " " + (log.dosageUnit ?? "") : ""}</Text>}
                    </View>
                    <Text style={styles.historyActor}>{log.recordedByRole === "caregiver" ? "Người chăm sóc" : "Người cao tuổi"}</Text>
                  </View>
                ))}
          </View>
            </>}
          </>}
            </>
          )}
        </>
      )}

      <Modal visible={editor && isReady && editorOwner === scope} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => { if (!busy && !photoPicking) { setEditor(false); setCalendar(null); } }}>
        <SafeAreaView style={styles.modal} edges={seniorPage ? ["bottom", "left", "right"] : []}>
        <KeyboardAvoidingView style={styles.modal} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <View style={styles.modalHeader}>
            <Pressable disabled={busy || photoPicking} style={seniorPage&&styles.headerAction} onPress={() => setEditor(false)}><Text style={styles.modalCancel}>Đóng</Text></Pressable>
            <Text style={styles.modalTitle}>{family
              ? (editing ? "Đề xuất thay đổi thuốc" : "Đề xuất thêm thuốc")
              : (editing ? "Chỉnh sửa thuốc" : "Thêm thuốc mới")}</Text>
            <Pressable disabled={busy || photoPicking} style={seniorPage&&styles.headerAction} onPress={() => void submit()}><Text style={styles.modalSave}>{busy ? "Đang lưu..." : "Lưu"}</Text></Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
            {seniorPage && <Text style={styles.formSection}>1. Thông tin thuốc</Text>}
            <Field label="Tên thuốc *" senior={seniorPage} error={seniorPage && formError.toLowerCase().includes("tên thuốc") ? formError : undefined} value={draft.name} onChange={value => patch("name", value)} placeholder="Ví dụ: Paracetamol" />
            <Field label="Hàm lượng" senior={seniorPage} error={seniorPage && formError.toLowerCase().includes("hàm lượng") ? formError : undefined} value={draft.strengthText} onChange={value => patch("strengthText", value)} placeholder="Ví dụ: 500 mg" />
            {!seniorPage && <>
            <View style={styles.row}>
              <View style={styles.half}><Field label="Liều lượng *" value={draft.dosage} onChange={value => patch("dosage", value)} placeholder="Ví dụ: 1" /></View>
              <View style={styles.half}><Field label="Đơn vị *" senior={seniorPage} error={seniorPage && formError.toLowerCase().includes("đơn vị") ? formError : undefined} value={draft.dosageUnit} onChange={value => patch("dosageUnit", value)} placeholder="viên" /></View>
            </View>
            </>}
            <Text style={styles.fieldLabel}>Dạng thuốc</Text>
            <View style={styles.formChoices}>{MEDICATION_FORMS.map(form => <Pressable key={form.value} onPress={() => patch("dosageForm", form.value as MedicationForm)} style={[styles.choice, draft.dosageForm === form.value && styles.choiceActive]}><Text style={[styles.choiceText, draft.dosageForm === form.value && styles.choiceTextActive]}>{form.label}</Text></Pressable>)}</View>
            {!family && editor && <MedicationPhotoField disabled={busy} transparent={seniorPage} change={photoChange}
              stored={editing?.photo ? { ownerUid: selectedSeniorUid, medicationId: editing.id, photo: editing.photo } : undefined}
              onChange={change => { setFormError(""); setPhotoChange(change); }} onPicking={setPhotoPicking} />}
            {seniorPage && <>
              <Text style={styles.formSection}>2. Liều dùng và lịch uống</Text>
            <View style={styles.row}>
              <View style={styles.half}><Field label="Liều mỗi lần *" senior={seniorPage} error={seniorPage && formError.toLowerCase().includes("liều lượng") ? formError : undefined} value={draft.dosage} onChange={value => patch("dosage", value)} placeholder="Ví dụ: 1/2" /></View>
              <View style={styles.half}><Field label="Đơn vị *" senior={seniorPage} error={seniorPage && formError.toLowerCase().includes("đơn vị") ? formError : undefined} value={draft.dosageUnit} onChange={value => patch("dosageUnit", value)} placeholder="viên" /></View>
            </View>
            </>}
            <Text style={styles.fieldLabel}>Số lần sử dụng trong ngày</Text>
            {seniorPage && /số lần|khung giờ|giờ uống/i.test(formError) && <Text style={styles.error}>{formError}</Text>}
            <View style={styles.frequencyRow}>
              <Pressable accessibilityLabel="Giảm số lần" disabled={busy || draft.frequency <= 1} onPress={() => changeFrequency(draft.frequency - 1)} style={[styles.stepButton, draft.frequency <= 1 && styles.disabled]}><Text style={styles.stepText}>−</Text></Pressable>
              <Text style={styles.frequencyValue}>{draft.frequency} lần/ngày</Text>
              <Pressable accessibilityLabel="Tăng số lần" disabled={busy || draft.frequency >= 6} onPress={() => changeFrequency(draft.frequency + 1)} style={[styles.stepButton, draft.frequency >= 6 && styles.disabled]}><Text style={styles.stepText}>+</Text></Pressable>
            </View>
            <Text style={styles.muted}>Chọn từ 1 đến 6 lần theo đơn thuốc.</Text>
            {draft.intakeTimes.map((time, index) => (
              <MedicationTimePicker
                key={index}
                label={"Giờ uống lần " + (index + 1)}
                value={time}
                disabled={busy}
                large={seniorPage}
                onChange={value => patch("intakeTimes", draft.intakeTimes.map((current, i) => i === index ? value : current))}
              />
            ))}
            {seniorPage && <><Text style={styles.muted}>Kiểm tra tất cả giờ uống theo đơn thuốc trước khi lưu.</Text><Text style={styles.formSection}>3. Thời gian và hướng dẫn</Text></>}
            <Field label="Hướng dẫn sử dụng" senior={seniorPage} error={seniorPage && formError.toLowerCase().includes("hướng dẫn sử dụng") ? formError : undefined} value={draft.directionsText} onChange={value => patch("directionsText", value)} placeholder="Theo chỉ định của bác sĩ" multiline />
            {seniorPage && /ngày bắt đầu|ngày kết thúc/i.test(formError) && <Text style={styles.error}>{formError}</Text>}
            <CalendarField label="Ngày bắt đầu" value={draft.startDate} expanded={calendar === "startDate"} onToggle={() => { Keyboard.dismiss(); setCalendar(calendar === "startDate" ? null : "startDate"); }} onSelect={value => { patch("startDate", value); setCalendar(null); }} />
            <CalendarField label="Ngày kết thúc (nếu có)" value={draft.endDate} minDate={draft.startDate} expanded={calendar === "endDate"} onToggle={() => { Keyboard.dismiss(); setCalendar(calendar === "endDate" ? null : "endDate"); }} onSelect={value => { patch("endDate", value); setCalendar(null); }} />
            <Field label="Ghi chú" senior={seniorPage} error={seniorPage && formError.toLowerCase().includes("ghi chú") ? formError : undefined} value={draft.notes} onChange={value => patch("notes", value)} placeholder="Ghi chú thêm" multiline />
            {family && <Field label="Lý do/ghi chú đề xuất" value={requestReason} onChange={setRequestReason} placeholder="Nêu lý do cần người cao tuổi xem xét" multiline />}
            {!family && editing?.status === "inactive" && (
              <Pressable disabled={busy || photoPicking} style={styles.primaryButton} onPress={() => confirmReactivate(editing, true)}>
                <Text style={styles.primaryText}>Sử dụng lại thuốc này</Text>
              </Pressable>
            )}
            {seniorPage && !!formError && <Text accessibilityRole="alert" style={styles.error}>{formError}</Text>}
            <Text style={styles.disclaimer}>{family
              ? "Đây chỉ là đề xuất. Danh sách thuốc không thay đổi cho đến khi người cao tuổi duyệt."
              : "Thông tin thuốc cần căn cứ đơn thuốc hoặc chỉ định chuyên môn. Ứng dụng không tự đề xuất hay thay đổi liều thuốc."}</Text>
            <Pressable disabled={busy || photoPicking} style={[styles.primaryButton, (busy || photoPicking) && styles.disabled]} onPress={() => void submit()}><Text style={styles.primaryText}>{busy ? "Đang xử lý..." : family ? "Gửi đề xuất" : "Lưu thuốc"}</Text></Pressable>
          </ScrollView>
        </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>

      <Modal
        visible={!!sourceImage && sourceImage.scope === scope}
        transparent
        animationType="fade"
        onRequestClose={() => setSourceImage(null)}
      >
        <View style={styles.imageModalBackdrop}>
          <View style={styles.imageModalCard}>
            <View style={styles.imageModalHeader}>
              <View style={styles.flex}>
                <Text style={styles.imageModalTitle}>Ảnh đơn thuốc gốc</Text>
                {!!sourceImage?.medicationName && <Text style={styles.muted}>Thuốc: {sourceImage.medicationName}</Text>}
              </View>
              <Pressable accessibilityRole="button" onPress={() => setSourceImage(null)}>
                <Text style={styles.imageModalClose}>Đóng</Text>
              </Pressable>
            </View>
            {sourceImage?.scope === scope && (
              <Image source={{ uri: sourceImage.uri }} style={styles.sourceImage} resizeMode="contain" />
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
}

function formatMedicationTimestamp(value?: Date) {
  if (!value) return "Đang cập nhật";
  const time = value.toLocaleTimeString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", hour12: false });
  const date = value.toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", year: "numeric" });
  return time + " - " + date;
}

type NotificationPreference = "read" | "hidden";
type NotificationPreferences = Record<string, NotificationPreference>;
const notificationPreferenceQueue = new Map<string, Promise<void>>();

function notificationPreferenceKey(uid: string) {
  return "medicare:senior-notification-preferences:v1:" + uid;
}

async function readNotificationPreferences(key: string): Promise<NotificationPreferences> {
  const raw = await AsyncStorage.getItem(key);
  const parsed: unknown = raw ? JSON.parse(raw) : {};
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("invalid-notification-preferences");
  }
  return Object.fromEntries(Object.entries(parsed).filter((entry): entry is [string, NotificationPreference] =>
    entry[1] === "read" || entry[1] === "hidden"));
}

async function loadNotificationPreferences(key: string) {
  await notificationPreferenceQueue.get(key);
  return readNotificationPreferences(key);
}

async function saveNotificationPreference(key: string, id: string, preference: NotificationPreference) {
  const operation = (notificationPreferenceQueue.get(key) ?? Promise.resolve()).then(async () => {
    const current = await readNotificationPreferences(key);
    const next: NotificationPreferences = { ...current, [id]: preference };
    await AsyncStorage.setItem(key, JSON.stringify(next));
    return next;
  });
  const tail = operation.then(() => {}, () => {});
  notificationPreferenceQueue.set(key, tail);
  try {
    return await operation;
  } finally {
    if (notificationPreferenceQueue.get(key) === tail) notificationPreferenceQueue.delete(key);
  }
}

function resolveProposalSender(
  request: MedicationRequestRecord,
  viewerUid: string,
  viewerName: string,
  notifications: MedicationNotificationRecord[] | null,
  connections: ConnectionRecord[],
) {
  if (request.requestedByUid === viewerUid && viewerName.trim()) return viewerName.trim();
  const submitted = notifications?.find(event => event.eventType === "proposal_submitted"
    && event.requestId === request.id && event.actorUid === request.requestedByUid);
  const name = submitted?.actorName?.trim();
  if (name && name !== "Người dùng") return name;
  const connectionName = connections.find(connection => connection.familyUid === request.requestedByUid)?.familyDisplayName?.trim();
  return connectionName || "Người chăm sóc";
}

function filterProposalNotifications(
  notifications: MedicationNotificationRecord[] | null,
  pendingRequests: MedicationRequestRecord[] | null,
) {
  if (notifications === null) return null;
  const pendingIds = new Set((pendingRequests ?? []).map(request => request.id));
  const reviewedIds = new Set(notifications.filter(event => event.eventType === "proposal_reviewed").map(event => event.requestId));
  return notifications.filter(item => item.eventType !== "proposal_submitted" || !item.requestId
    || (!pendingIds.has(item.requestId) && !reviewedIds.has(item.requestId)));
}

function canDismissNotification(item: MedicationNotificationRecord, requests: MedicationRequestRecord[] | null) {
  if (item.eventType !== "proposal_submitted") return true;
  if (!item.requestId || !requests) return false;
  const request = requests.find(value => value.id === item.requestId);
  return request?.status === "approved" || request?.status === "rejected";
}

function MedicationNotificationList({ storageKey, notifications, requests }: {
  storageKey: string;
  notifications: MedicationNotificationRecord[];
  requests: MedicationRequestRecord[] | null;
}) {
  const [preferences, setPreferences] = useState<NotificationPreferences | null>(null);
  const [storageError, setStorageError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [retry, setRetry] = useState(0);
  const writeLock = useRef(false);
  const active = useRef(false);

  useEffect(() => {
    active.current = true;
    let canceled = false;
    void loadNotificationPreferences(storageKey).then(next => {
      if (!canceled) { setPreferences(next); setStorageError(false); }
    }).catch(() => {
      if (!canceled) setStorageError(true);
    });
    return () => { canceled = true; active.current = false; };
  }, [storageKey, retry]);

  async function savePreference(id: string, preference: NotificationPreference) {
    if (!active.current || writeLock.current || !preferences || storageError) return;
    writeLock.current = true;
    setSaving(true);
    try {
      const next = await saveNotificationPreference(storageKey, id, preference);
      if (active.current) setPreferences(next);
    } catch {
      if (active.current) Alert.alert("Chưa lưu được", "Vui lòng thử lại.");
    } finally {
      writeLock.current = false;
      if (active.current) setSaving(false);
    }
  }

  function confirmDismiss(item: MedicationNotificationRecord) {
    if (saving || writeLock.current || preferences?.[item.id] !== "read" || !canDismissNotification(item, requests)) return;
    Alert.alert("Xóa thông báo?", "Thông báo sẽ được ẩn trên thiết bị này. Đề xuất và lịch sử thuốc vẫn được giữ.", [
      { text: "Hủy", style: "cancel" },
      { text: "Xóa", style: "destructive", onPress: () => void savePreference(item.id, "hidden") },
    ]);
  }

  const visible = notifications.filter(item => preferences?.[item.id] !== "hidden" || !canDismissNotification(item, requests));
  const disabled = !preferences || storageError || saving;

  return <>
    {storageError && <View style={styles.field}>
      <Text style={styles.error}>Chưa tải được trạng thái thông báo trên thiết bị.</Text>
      <Pressable accessibilityRole="button" style={styles.secondaryButton} onPress={() => setRetry(value => value + 1)}>
        <Text style={styles.secondaryText}>Thử lại</Text>
      </Pressable>
    </View>}
    {!preferences && !storageError && <ActivityIndicator accessibilityLabel="Đang tải trạng thái thông báo" color={colors.primary}/>}
    {visible.length === 0 ? <Text style={styles.muted}>Không còn thông báo.</Text> : visible.slice(0, 10).map(item => {
      const read = preferences?.[item.id] === "read" || preferences?.[item.id] === "hidden";
      const removable = canDismissNotification(item, requests);
      return <MedicationNotificationCard key={item.id} item={item} read={read} removable={removable} disabled={disabled}
        onRead={() => void savePreference(item.id, "read")} onDismiss={() => confirmDismiss(item)}/>;
    })}
  </>;
}

function MedicationNotificationCard({ item, read, removable, disabled, onRead, onDismiss }: {
  item: MedicationNotificationRecord;
  read: boolean;
  removable: boolean;
  disabled: boolean;
  onRead: () => void;
  onDismiss: () => void;
}) {
  const canSwipe = read && removable && !disabled;
  const swipe = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, gesture) =>
      canSwipe && gesture.dx < -18 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.6,
    onPanResponderRelease: (_, gesture) => {
      if (canSwipe && gesture.dx < -56 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.6) onDismiss();
    },
    onPanResponderTerminationRequest: () => true,
  }), [canSwipe, onDismiss]);

  return <View {...swipe.panHandlers} style={[styles.notificationCard, styles.accessibleNotificationCard, !read && styles.unreadNotificationCard]}>
    <Text style={styles.accessibleBody}>{notificationMessage(item)}</Text>
    <Text style={styles.accessibleMeta}>{formatMedicationTimestamp(item.createdAt?.toDate())} · {item.actorRole === "caregiver" ? "Người chăm sóc" : "Người cao tuổi"}</Text>
    <View style={styles.notificationActionRow}>
      <Text style={[styles.accessibleStatus, !read && styles.unreadNotificationText]}>{read ? "Đã đọc" : "Chưa đọc"}</Text>
      {!read ? <Pressable accessibilityRole="button" accessibilityLabel="Đánh dấu thông báo đã đọc" disabled={disabled}
        onPress={onRead} style={[styles.notificationAction, styles.accessibleNotificationAction]}>
        <Text style={styles.accessibleActionText}>Đã đọc</Text>
      </Pressable> : removable ? <Pressable accessibilityRole="button" accessibilityLabel="Xóa thông báo đã đọc" disabled={disabled}
        onPress={onDismiss} style={[styles.notificationAction, styles.accessibleNotificationAction]}>
        <Text style={[styles.notificationDeleteText, styles.accessibleRejectText]}>Xóa</Text>
      </Pressable> : <Text style={styles.accessibleMeta}>Đề xuất cần xử lý</Text>}
    </View>
  </View>;
}

function requestAction(type: MedicationRequestType | null) {
  switch (type) {
    case "create": return "thêm";
    case "update": return "chỉnh sửa";
    case "stop": return "ngừng";
    case "delete": return "xóa";
    default: return "thay đổi";
  }
}

function notificationMessage(item: MedicationNotificationRecord) {
  switch (item.eventType) {
    case "proposal_submitted":
      return item.actorName + " đã đề xuất " + requestAction(item.requestType) + " thuốc " + item.medicationName + ".";
    case "proposal_reviewed":
      return (item.actorName?.trim() || "Người cao tuổi") + " đã " + (item.decision === "approved" ? "duyệt" : "từ chối")
        + " đề xuất " + requestAction(item.requestType) + " thuốc " + item.medicationName + ".";
    case "medication_stopped":
      return item.actorName + " đã ngừng sử dụng thuốc " + item.medicationName + ".";
    case "medication_reactivated":
      return item.actorName + " đã sử dụng lại thuốc " + item.medicationName + ".";
  }
}

function requestTypeLabel(type: MedicationRequestType) {
  switch (type) {
    case "create": return "Đề xuất thêm thuốc";
    case "update": return "Đề xuất chỉnh sửa";
    case "stop": return "Đề xuất ngừng thuốc";
    case "delete": return "Đề xuất xóa thuốc";
  }
}

function requestStatusLabel(status: MedicationRequestRecord["status"]) {
  switch (status) {
    case "pending": return "Chờ người cao tuổi quyết định";
    case "approved": return "Đã được đồng ý";
    case "rejected": return "Đã bị từ chối";
  }
}

function formatDate(value: string) {
  return isCalendarDate(value) ? value.split("-").reverse().join("/") : "Chọn ngày";
}

function CalendarField({ label, value, minDate, expanded, onToggle, onSelect }: {
  label: string; value: string; minDate?: string; expanded: boolean;
  onToggle: () => void; onSelect: (value: string) => void;
}) {
  return <View style={styles.field}>
    <Text style={styles.fieldLabel}>{label}</Text>
    <Pressable accessibilityRole="button" onPress={onToggle} style={[styles.input, styles.dateButton]}>
      <Text style={styles.dateText}>{formatDate(value)}</Text><Text style={styles.secondaryText}>{expanded ? "Đóng lịch" : "Chọn lịch"}</Text>
    </Pressable>
    {expanded && <Calendar value={value} minDate={minDate} onSelect={onSelect} />}
  </View>;
}

export function Calendar({ value, minDate, onSelect, allowClear = true }: { value: string; minDate?: string; onSelect: (value: string) => void; allowClear?: boolean }) {
  const now = new Date();
  const today = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, "0"), String(now.getDate()).padStart(2, "0")].join("-");
  const anchor = isCalendarDate(value) ? value : minDate && isCalendarDate(minDate) && minDate > today ? minDate : today;
  const [month, setMonth] = useState(() => Number(anchor.slice(0, 4)) * 12 + Number(anchor.slice(5, 7)) - 1);
  const year = Math.floor(month / 12);
  const monthIndex = month % 12;
  const offset = (new Date(year, monthIndex, 1).getDay() + 6) % 7;
  const count = new Date(year, monthIndex + 1, 0).getDate();
  const weeks = Math.ceil((offset + count) / 7);
  return <View style={styles.calendar}>
    <View style={styles.frequencyRow}>
      <Pressable accessibilityLabel="Tháng trước" disabled={month <= 2000 * 12} onPress={() => setMonth(m => m - 1)} style={styles.stepButton}><Text style={styles.stepText}>‹</Text></Pressable>
      <Text style={styles.fieldLabel}>Tháng {monthIndex + 1}/{year}</Text>
      <Pressable accessibilityLabel="Tháng sau" disabled={month >= 2099 * 12 + 11} onPress={() => setMonth(m => m + 1)} style={styles.stepButton}><Text style={styles.stepText}>›</Text></Pressable>
    </View>
    <View style={styles.calendarRow}>{["T2","T3","T4","T5","T6","T7","CN"].map(day => <Text key={day} style={styles.weekday}>{day}</Text>)}</View>
    {Array.from({ length: weeks }, (_, week) => <View key={week} style={styles.calendarRow}>
      {Array.from({ length: 7 }, (_, column) => {
        const day = week * 7 + column - offset + 1;
        if (day < 1 || day > count) return <View key={column} style={styles.calendarCell} />;
        const iso = [year, String(monthIndex + 1).padStart(2, "0"), String(day).padStart(2, "0")].join("-");
        const disabled = !!minDate && iso < minDate;
        return <Pressable key={column} accessibilityLabel={formatDate(iso)} accessibilityState={{ selected: iso === value, disabled }} disabled={disabled} onPress={() => onSelect(iso)} style={[styles.calendarCell, iso === value && styles.choiceActive, disabled && styles.disabled]}><Text style={styles.calendarDay}>{day}</Text></Pressable>;
      })}
    </View>)}
    <View style={styles.frequencyRow}>
      {allowClear && <Pressable style={styles.secondaryButton} onPress={() => onSelect("")}><Text style={styles.secondaryText}>Bỏ chọn ngày</Text></Pressable>}
      <Pressable style={[styles.secondaryButton, !!minDate && today < minDate && styles.disabled]} disabled={!!minDate && today < minDate} onPress={() => onSelect(today)}><Text style={styles.secondaryText}>Hôm nay</Text></Pressable>
    </View>
  </View>;
}

function Field({ label, value, onChange, placeholder, keyboardType, multiline, senior = false, error }: {
  label: string; value: string; onChange: (value: string) => void;
  placeholder?: string; keyboardType?: "default" | "number-pad"; multiline?: boolean; senior?: boolean; error?: string;
}) {
  const [focused,setFocused]=useState(false);
  return <View style={styles.field}><Text style={styles.fieldLabel}>{label}</Text><TextInput accessibilityLabel={label} value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={senior ? colors.muted : undefined} onFocus={()=>setFocused(true)} onBlur={()=>setFocused(false)} keyboardType={keyboardType} multiline={multiline} maxLength={500} style={[styles.input, senior && styles.seniorInput, multiline && styles.multiline, senior && focused && styles.focusedInput, !!error && styles.invalidInput]} />{!!error && <Text style={styles.error}>{error}</Text>}</View>;
}

const styles = StyleSheet.create({
  standalonePanel:{backgroundColor:colors.background,borderWidth:0,padding:0,gap:14},
  overview:{backgroundColor:colors.soft,borderRadius:16,padding:16},
  seniorCard:{backgroundColor:colors.surface,padding:16,gap:9},
  seniorAction:{minHeight:48,borderWidth:1,borderColor:colors.border,borderRadius:13,backgroundColor:colors.surface,padding:12,justifyContent:"center",gap:4},
  seniorActionText:{color:colors.primaryDark,fontSize:15,fontWeight:"700",flexShrink:1},
  inlineAction:{flexDirection:"row",alignItems:"center",justifyContent:"center",gap:8},
  detailActions:{flexDirection:"column",alignItems:"stretch",gap:10},
  seniorName:{fontSize:19,lineHeight:26},seniorStrength:{fontSize:15,lineHeight:21},seniorStatus:{fontSize:13},seniorDetail:{fontSize:16,lineHeight:23},largeAction:{minHeight:48,alignItems:"center",justifyContent:"center"},seniorDeleteText:{fontSize:15},
  headerAction:{minHeight:48,justifyContent:"center",paddingHorizontal:6},
  formSection:{color:colors.primaryDark,fontSize:17,fontWeight:"800",marginTop:8},
  seniorInput:{minHeight:54,fontSize:16},focusedInput:{borderColor:colors.primary,borderWidth:2},invalidInput:{borderColor:"#B42318"},
  panel: { gap: 12, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 20, padding: 15 },
  updatesTitle: { fontSize: 24, lineHeight: 31 },
  updatesSubtitle: { fontSize: 17, lineHeight: 25 },
  updatesCountText: { fontSize: 22 },
  updatesCountLabel: { color: colors.primaryDark, fontSize: 15, lineHeight: 21, fontWeight: "700", textAlign: "center" },
  accessibleSectionHeading: { color: colors.text, fontSize: 22, lineHeight: 29, fontWeight: "800" },
  accessibleSupportingText: { color: colors.muted, fontSize: 17, lineHeight: 25 },
  accessibleCardTitle: { color: colors.text, fontSize: 20, lineHeight: 28, fontWeight: "800" },
  accessibleSubheading: { color: colors.text, fontSize: 20, lineHeight: 28, fontWeight: "800" },
  accessibleBody: { color: colors.text, fontSize: 18, lineHeight: 27 },
  accessibleMeta: { color: colors.muted, fontSize: 17, lineHeight: 25 },
  accessibleStatus: { color: colors.muted, fontSize: 17, lineHeight: 24, fontWeight: "700" },
  accessibleRequestCard: { gap: 10, padding: 14, borderRadius: 14, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  accessibleRequestDetails: { gap: 7, padding: 12, borderRadius: 12, backgroundColor: colors.background },
  accessibleNotificationCard: { gap: 9, padding: 14 },
  accessibleNotificationAction: { minHeight: 56, minWidth: 76, paddingHorizontal: 16, paddingVertical: 10 },
  accessibleActionText: { color: colors.primaryDark, fontSize: 18, lineHeight: 24, fontWeight: "800" },
  accessiblePrimaryActionText: { color: colors.white, fontSize: 18, lineHeight: 24, fontWeight: "800" },
  accessibleRejectText: { color: "#B42318", fontSize: 18, lineHeight: 24, fontWeight: "800" },
  accessibleReviewButton: { minHeight: 58, paddingHorizontal: 17, flexGrow: 1 },
  accessibleRejectButton: { minHeight: 58, paddingHorizontal: 17, justifyContent: "center" },
  heading: { flexDirection: "row", alignItems: "center", gap: 12 },
  flex: { flex: 1 },
  title: { color: colors.text, fontSize: 19, fontWeight: "800" },
  subtitle: { color: colors.muted, fontSize: 13, lineHeight: 19, marginTop: 3 },
  count: { minWidth: 38, height: 38, borderRadius: 13, backgroundColor: colors.soft, alignItems: "center", justifyContent: "center", paddingHorizontal: 8 },
  countText: { color: colors.primaryDark, fontWeight: "800", fontSize: 16 },
  pendingCount: { height: "auto", minHeight: 48, paddingVertical: 6, flexShrink: 0, gap: 2 },
  selectorGroup: { gap: 7 },
  profileCard: { gap: 12, padding: 15, borderRadius: 16, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  profileHeader: { flexDirection: "row", alignItems: "center", gap: 10 },
  profileName: { color: colors.text, fontSize: 19, lineHeight: 25, fontWeight: "800", marginTop: 2 },
  profileMeta: { color: colors.muted, fontSize: 14, lineHeight: 20, marginTop: 2 },
  profileSwitch: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 10, borderRadius: 11, backgroundColor: colors.soft },
  profileSwitchText: { color: colors.primaryDark, fontSize: 14, fontWeight: "800" },
  profileOptions: { gap: 8, paddingTop: 2 },
  quickActions: { flexDirection: "row", gap: 10 },
  quickAction: { flex: 1, minWidth: 0, minHeight: 58, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingHorizontal: 10, paddingVertical: 10, borderRadius: 13, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  quickActionText: { flexShrink: 1, color: colors.primaryDark, fontSize: 14, lineHeight: 19, fontWeight: "800" },
  sectionToggle: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: 10 },
  sectionSummary: { gap: 4, paddingTop: 9, borderTopWidth: 1, borderTopColor: colors.border },
  caregiverSection: { backgroundColor: colors.surface, padding: 14, gap: 10 },
  caregiverCard: { padding: 16, gap: 10, backgroundColor: colors.surface },
  caregiverName: { fontSize: 20, lineHeight: 26 },
  caregiverStrength: { fontSize: 15, lineHeight: 21 },
  caregiverStatus: { fontSize: 13, paddingHorizontal: 10, paddingVertical: 6 },
  caregiverDetail: { fontSize: 16, lineHeight: 23 },
  caregiverSourceImage: { minHeight: 48, paddingHorizontal: 14 },
  caregiverSourceImageText: { fontSize: 14 },
  caregiverActions: { flexDirection: "row", alignItems: "stretch", gap: 9, marginTop: 4 },
  caregiverPrimary: { flex: 1, minHeight: 50, flexDirection: "row", gap: 8 },
  moreButton: { minHeight: 50, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, paddingHorizontal: 11, borderRadius: 13, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.soft },
  moreButtonText: { color: colors.primaryDark, fontSize: 14, fontWeight: "800" },
  actionMenu: { gap: 7, padding: 9, borderRadius: 13, backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border },
  menuAction: { minHeight: 46, justifyContent: "center", paddingHorizontal: 13, borderRadius: 10, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  menuActionText: { color: colors.primaryDark, fontSize: 15, fontWeight: "700" },
  menuDelete: { backgroundColor: "#FFF0F0", borderColor: "#F3C9C7" },
  menuDeleteText: { color: "#A52822", fontSize: 15, fontWeight: "800" },
  requestPanel: { gap: 12, padding: 14, borderRadius: 14, backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border },
  requestHeading: { color: colors.text, fontSize: 16, fontWeight: "800" },
  requestCard: { gap: 6, padding: 10, borderRadius: 12, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  requestDetails: { gap: 4, padding: 9, borderRadius: 10, backgroundColor: colors.background },
  notificationCard: { gap: 5, padding: 10, borderRadius: 12, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  unreadNotificationCard: { borderColor: colors.primary, borderLeftWidth: 3 },
  unreadNotificationText: { color: colors.primaryDark, fontWeight: "800" },
  notificationActionRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10 },
  notificationAction: { minHeight: 48, minWidth: 48, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, backgroundColor: colors.soft, justifyContent: "center", alignItems: "center" },
  notificationDeleteText: { color: "#B42318", fontSize: 15, fontWeight: "800" },
  historyRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: colors.border },
  historyActor: { color: colors.primaryDark, fontSize: 11, fontWeight: "700" },
  fieldLabel: { color: colors.text, fontSize: 14, fontWeight: "700", marginBottom: 5 },
  personOption: { minHeight: 46, borderWidth: 1, borderColor: colors.border, borderRadius: 12, paddingHorizontal: 12, flexDirection: "row", alignItems: "center" },
  personSelected: { borderColor: colors.primary, backgroundColor: colors.soft },
  personOptionText: { flex: 1, color: colors.text, fontSize: 15, fontWeight: "600" },
  personCheck: { color: colors.primary, fontSize: 19, fontWeight: "800" },
  muted: { color: colors.muted, fontSize: 13, lineHeight: 19 },
  error: { color: "#B42318", fontSize: 13 },
  loading: { flexDirection: "row", alignItems: "center", gap: 9, paddingVertical: 12 },
  empty: { color: colors.muted, textAlign: "center", paddingVertical: 18, lineHeight: 21 },
  tabs: { flexDirection: "row", gap: 8 },
  tab: { flex: 1, borderRadius: 12, paddingVertical: 11, paddingHorizontal: 6, backgroundColor: colors.background, alignItems: "center" },
  tabActive: { backgroundColor: colors.soft, borderWidth: 1, borderColor: colors.primary },
  tabText: { color: colors.muted, fontSize: 12, fontWeight: "700" },
  familyTabText: { fontSize: 14, lineHeight: 19 },
  tabTextActive: { color: colors.primaryDark },
  medicationCard: { borderWidth: 1, borderColor: colors.border, borderRadius: 15, padding: 12, gap: 6 },
  sourceImageButton: { alignSelf: "flex-start", borderWidth: 1, borderColor: colors.primary, backgroundColor: colors.soft, borderRadius: 10, minHeight: 42, paddingHorizontal: 12, paddingVertical: 9, alignItems: "center", justifyContent: "center", marginTop: 4 },
  sourceImageButtonText: { color: colors.primaryDark, fontSize: 13, fontWeight: "800" },
  imageModalBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.72)", padding: 12, justifyContent: "center" },
  imageModalCard: { backgroundColor: colors.surface, borderRadius: 16, padding: 12, height: "92%" },
  imageModalHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, paddingBottom: 10 },
  imageModalTitle: { color: colors.text, fontSize: 17, fontWeight: "800" },
  imageModalClose: { color: colors.primary, fontSize: 15, fontWeight: "800", padding: 8 },
  sourceImage: { flex: 1, width: "100%", minHeight: 300, backgroundColor: "#111111", borderRadius: 8 },
  medicationTop: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  medicationName: { color: colors.text, fontSize: 17, fontWeight: "800" },
  status: { fontSize: 10, fontWeight: "800", borderRadius: 99, paddingHorizontal: 8, paddingVertical: 5, overflow: "hidden" },
  statusActive: { backgroundColor: colors.soft, color: colors.primaryDark },
  statusInactive: { backgroundColor: "#F2F4F7", color: colors.muted },
  detail: { color: colors.text, fontSize: 13, lineHeight: 19 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 8 },
  secondaryButton: { borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 9 },
  secondaryText: { color: colors.primaryDark, fontSize: 12, fontWeight: "700" },
  deleteButton: { backgroundColor: "#FFF1F0", borderRadius: 10, paddingHorizontal: 10, paddingVertical: 9 },
  deleteText: { color: "#B42318", fontSize: 12, fontWeight: "700" },
  primaryButton: { backgroundColor: colors.primary, minHeight: 48, alignItems: "center", justifyContent: "center", borderRadius: 13, paddingHorizontal: 15 },
  primaryText: { color: colors.white, fontSize: 15, fontWeight: "800" },
  disabled: { opacity: 0.55 },
  modal: { flex: 1, backgroundColor: colors.background },
  modalHeader: { minHeight: 58, paddingHorizontal: 17, flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface },
  modalCancel: { color: colors.muted, fontSize: 15, fontWeight: "600" },
  modalTitle: { color: colors.text, fontSize: 16, fontWeight: "800" },
  modalSave: { color: colors.primary, fontSize: 15, fontWeight: "800" },
  form: { padding: 18, gap: 13, paddingBottom: 35 },
  field: { gap: 2 },
  input: { minHeight: 46, borderWidth: 1, borderColor: colors.border, borderRadius: 12, backgroundColor: colors.surface, paddingHorizontal: 12, paddingVertical: 10, color: colors.text, fontSize: 15 },
  multiline: { minHeight: 78, textAlignVertical: "top" },
  row: { flexDirection: "row", gap: 10 },
  half: { flex: 1 },
  formChoices: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  choice: { borderWidth: 1, borderColor: colors.border, borderRadius: 99, paddingVertical: 8, paddingHorizontal: 12 },
  choiceActive: { borderColor: colors.primary, backgroundColor: colors.soft },
  choiceText: { color: colors.muted, fontSize: 13, fontWeight: "600" },
  choiceTextActive: { color: colors.primaryDark },
  frequencyRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 },
  stepButton: { minWidth: 48, minHeight: 48, alignItems: "center", justifyContent: "center", backgroundColor: colors.soft, borderRadius: 12 },
  stepText: { color: colors.primaryDark, fontSize: 27, fontWeight: "800" },
  frequencyValue: { color: colors.text, fontSize: 20, fontWeight: "800" },
  dateButton: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  dateText: { color: colors.text, fontSize: 16, fontWeight: "600" },
  calendar: { padding: 8, gap: 8, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 12 },
  calendarRow: { flexDirection: "row" },
  weekday: { flex: 1, textAlign: "center", color: colors.muted, fontSize: 12, fontWeight: "700" },
  calendarCell: { flex: 1, minHeight: 44, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  calendarDay: { color: colors.text, fontSize: 16, fontWeight: "600" },
  disclaimer: { color: colors.muted, fontSize: 12, lineHeight: 18 },
});
