import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator, Alert, Pressable, StyleSheet, Text, TextInput, View,
} from "react-native";
import * as Clipboard from "expo-clipboard";
import type { User } from "firebase/auth";
import { useAuth } from "@/features/auth/AuthProvider";
import type { Profile } from "@/features/profile/profile";
import { colors } from "@/theme";
import {
  confirmConnection, connectionErrorMessage, createConnectionInvite, disconnectConnection,
  getConnectionInvitePreview, INVITE_TTL, normalizeConnectionCode, watchConnections,
  watchConnectionInviteSlot, type ConnectionInvitePreview, type ConnectionInviteSlot, type ConnectionRecord,
} from "./connection";

type Notice = { tone: "success" | "error"; text: string };
type BusyAction = "create" | "copy" | "check" | "confirm" | "disconnect" | null;

export default function ConnectionPanel({
  role,
  initialExpandedConnectionId = null,
}: {
  role: Profile["role"];
  initialExpandedConnectionId?: string | null;
}) {
  const { user, profile } = useAuth();
  if (!user || !profile || profile.role !== role) return null;
  return (
    <ConnectionContent
      key={user.uid + ":" + (initialExpandedConnectionId ?? "")}
      user={user}
      profile={profile}
      initialExpandedConnectionId={initialExpandedConnectionId}
    />
  );
}

function ConnectionContent({
  user,
  profile,
  initialExpandedConnectionId,
}: {
  user: User;
  profile: Profile;
  initialExpandedConnectionId: string | null;
}) {
  const family = profile.role === "family";
  const [people, setPeople] = useState<ConnectionRecord[] | null>(null);
  const [slot, setSlot] = useState<ConnectionInviteSlot | null>(null);
  const [slotReady, setSlotReady] = useState(!family);
  const [code, setCode] = useState("");
  const [preview, setPreview] = useState<ConnectionInvitePreview | null>(null);
  const [busyAction, setBusyAction] = useState<BusyAction>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [loadError, setLoadError] = useState("");
  const [retry, setRetry] = useState(0);
  const [expandedConnection, setExpandedConnection] = useState<string | null>(initialExpandedConnectionId);
  const [disconnectingId, setDisconnectingId] = useState<string | null>(null);
  const actionLock = useRef(false);
  const disconnectPromptOpen = useRef(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const stop = watchConnections(
      user.uid,
      profile.role,
      value => { setPeople(value); setLoadError(""); },
      error => setLoadError(connectionErrorMessage(error)),
    );
    const stopSlot = family
      ? watchConnectionInviteSlot(
          user.uid,
          value => { setSlot(value); setSlotReady(true); setLoadError(""); },
          error => setLoadError(connectionErrorMessage(error)),
        )
      : undefined;
    return () => { stop(); stopSlot?.(); };
  }, [user.uid, profile.role, family, retry]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const busy = busyAction !== null;
  const ready = people !== null && slotReady && !loadError;
  const normalizedCodeLength = normalizeConnectionCode(code).length;
  const canCheckCode = ready && !busy && normalizedCodeLength === 8;
  const expiry = slot?.createdAt?.toMillis?.() ?? 0;
  const remainingMs = Math.max(0, expiry + INVITE_TTL - now);
  const active = slot?.status === "active" && remainingMs > 0;
  const title = family ? "Người tôi chăm sóc" : "Người thân của tôi";
  const description = family
    ? "Danh sách người cao tuổi bạn đang hỗ trợ chăm sóc."
    : "Danh sách người thân đang đồng hành và chăm sóc bạn.";
  const personName = (connection: ConnectionRecord) =>
    family ? connection.seniorDisplayName : connection.familyDisplayName;

  async function perform(
    action: Exclude<BusyAction, null>,
    task: () => Promise<void>,
    successText?: string,
    targetConnectionId?: string,
  ) {
    // A ref closes the small window before React renders the busy state.
    if (actionLock.current || busy || !ready) return;
    actionLock.current = true;
    setBusyAction(action);
    if (action === "disconnect") setDisconnectingId(targetConnectionId ?? null);
    setNotice(null);
    try {
      await task();
      if (successText) setNotice({ tone: "success", text: successText });
    } catch (error) {
      setNotice({ tone: "error", text: connectionErrorMessage(error) });
    } finally {
      setDisconnectingId(null);
      setBusyAction(null);
      actionLock.current = false;
    }
  }

  function askDisconnect(connection: ConnectionRecord) {
    if (busy || actionLock.current || disconnectPromptOpen.current) return;
    disconnectPromptOpen.current = true;
    const name = personName(connection);
    Alert.alert(
      "Xác nhận hủy kết nối",
      "Bạn có chắc chắn muốn hủy kết nối với " + name + "?",
      [
        {
          text: "Giữ kết nối",
          style: "cancel",
          onPress: () => { disconnectPromptOpen.current = false; },
        },
        {
          text: "Hủy kết nối",
          style: "destructive",
          onPress: () => {
            disconnectPromptOpen.current = false;
            void perform(
              "disconnect",
              () => disconnectConnection(user, profile, connection.id),
              "Đã hủy kết nối với " + name + ".",
              connection.id,
            );
          },
        },
      ],
      { cancelable: true, onDismiss: () => { disconnectPromptOpen.current = false; } },
    );
  }

  function checkCode() {
    const normalizedCode = normalizeConnectionCode(code);
    if (normalizedCode.length !== 8 || actionLock.current || busy || !ready) return;
    setCode(normalizedCode);
    setPreview(null);
    setNotice(null);
    void perform("check", async () => {
      const result = await getConnectionInvitePreview(user, profile, normalizedCode);
      setPreview(result);
    });
  }

  function askConfirm() {
    if (!preview) return;
    Alert.alert(
      "Xác nhận kết nối",
      "Bạn có muốn kết nối với " + preview.familyDisplayName + " không?",
      [
        { text: "Kiểm tra lại", style: "cancel" },
        {
          text: "Xác nhận",
          onPress: () => void perform("confirm", async () => {
            await confirmConnection(user, profile, preview);
            setPreview(null);
            setCode("");
          }, "Kết nối thành công với " + preview.familyDisplayName + "."),
        },
      ],
    );
  }

  function retryLoading() {
    setPeople(null);
    setSlotReady(!family);
    setLoadError("");
    setNotice(null);
    setRetry(value => value + 1);
  }

  return (
    <View style={styles.stack}>
      <View style={styles.sectionCard}>
        <View style={styles.sectionHeading}>
          <View style={styles.headingCopy}>
            <Text style={styles.sectionTitle}>{title}</Text>
            <Text style={styles.sectionDescription}>{description}</Text>
          </View>
          <View style={styles.countBadge}>
            <Text style={styles.countText}>{people?.length ?? "—"}</Text>
          </View>
        </View>

        {!ready && !loadError && (
          <View style={styles.loadingRow}>
            <ActivityIndicator color={colors.primary} />
            <Text style={styles.mutedText}>Đang tải danh sách kết nối...</Text>
          </View>
        )}

        {!!loadError && (
          <View style={styles.noticeError}>
            <Text style={styles.noticeIcon}>!</Text>
            <Text style={styles.noticeText}>{loadError}</Text>
            <Pressable accessibilityRole="button" style={styles.retryButton} onPress={retryLoading}>
              <Text style={styles.retryText}>Thử tải lại</Text>
            </Pressable>
          </View>
        )}

        {ready && people.length === 0 && (
          <View style={styles.emptyState}>
            <Text style={styles.emptyTitle}>Chưa có kết nối nào</Text>
            <Text style={styles.mutedText}>
              {family
                ? "Bạn có thể kết nối với nhiều người cao tuổi."
                : "Bạn có thể kết nối với nhiều người thân."}
            </Text>
          </View>
        )}

        {ready && people.map(connection => {
          const expanded = expandedConnection === connection.id;
          const name = personName(connection);
          return (
            <View key={connection.id} style={styles.personCard}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={"Xem thông tin kết nối với " + name}
                accessibilityHint={expanded ? "Thu gọn thông tin" : "Mở thông tin kết nối"}
                accessibilityState={{ expanded }}
                style={styles.personMain}
                onPress={() => setExpandedConnection(expanded ? null : connection.id)}
              >
                <View style={styles.avatar}>
                  <Text style={styles.avatarText}>{name.trim().charAt(0).toUpperCase() || "?"}</Text>
                </View>
                <View style={styles.personCopy}>
                  <Text style={styles.personName}>{name}</Text>
                  <View style={styles.statusRow}>
                    <View style={styles.statusDot} />
                    <Text style={styles.connectedText}>Đã kết nối</Text>
                  </View>
                </View>
                <Text style={styles.expandIcon}>{expanded ? "⌃" : "⌄"}</Text>
              </Pressable>

              {expanded && (
                <View style={styles.detailBox}>
                  <Text style={styles.detailText}>
                    {family ? "Vai trò người được chăm sóc" : "Vai trò người thân"}: {family ? "Người cao tuổi bạn chăm sóc" : "Người thân chăm sóc bạn"}
                  </Text>
                  <Text style={styles.detailText}>
                    Kết nối từ: {connection.connectedAt?.toDate?.().toLocaleDateString("vi-VN") ?? "Đang cập nhật"}
                  </Text>
                </View>
              )}

              <View style={styles.personActions}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={disconnectingId === connection.id ? "Đang hủy kết nối với " + name : "Hủy kết nối với " + name}
                  accessibilityState={{ disabled: busy, busy: disconnectingId === connection.id }}
                  disabled={busy}
                  style={[styles.disconnectButton, busy && styles.disconnectButtonDisabled]}
                  onPress={() => askDisconnect(connection)}
                >
                  {disconnectingId === connection.id ? (
                    <View style={styles.buttonLoading}>
                      <ActivityIndicator size="small" color="#A3342B" />
                      <Text style={[styles.disconnectText, styles.disconnectTextDisabled]}>Đang hủy...</Text>
                    </View>
                  ) : (
                    <Text style={[styles.disconnectText, busy && styles.disconnectTextDisabled]}>Hủy kết nối</Text>
                  )}
                </Pressable>
              </View>
            </View>
          );
        })}
      </View>

      {family ? (
        <View style={styles.sectionCard}>
          <View style={styles.sectionHeading}>
            <View style={styles.headingCopy}>
              <Text style={styles.sectionTitle}>Tạo mã kết nối</Text>
              <Text style={styles.sectionDescription}>Mỗi người cao tuổi xác nhận bằng một mã riêng.</Text>
            </View>
            <View style={styles.codeIcon}>
              <Text style={styles.codeIconText}>#</Text>
            </View>
          </View>

          <View style={styles.stepsBox}>
            <Text style={styles.stepsTitle}>Cách kết nối</Text>
            <Text style={styles.stepText}>1. Tạo mã kết nối bên dưới.</Text>
            <Text style={styles.stepText}>2. Gửi mã 8 ký tự cho người cao tuổi.</Text>
            <Text style={styles.stepText}>3. Người cao tuổi nhập mã và xác nhận kết nối.</Text>
          </View>

          {active && slot && (
            <View style={styles.inviteCard}>
              <View style={styles.inviteTopRow}>
                <View style={styles.activeBadge}>
                  <View style={styles.statusDot} />
                  <Text style={styles.activeText}>Mã đang hoạt động</Text>
                </View>
                <Text style={styles.expiryText}>Còn {formatRemaining(remainingMs)}</Text>
              </View>
              <Text selectable style={styles.code}>{slot.inviteCode}</Text>
              <Text style={styles.mutedText}>
                Hết hạn lúc {new Date(expiry + INVITE_TTL).toLocaleTimeString("vi-VN", {
                  hour: "2-digit", minute: "2-digit",
                })}
              </Text>
              <Pressable
                accessibilityRole="button"
                disabled={busy}
                style={[styles.copyButton, busy && styles.disabled]}
                onPress={() => void perform("copy", async () => {
                  await Clipboard.setStringAsync(slot.inviteCode);
                }, "Đã sao chép mã kết nối.")}
              >
                <Text style={styles.copyText}>{busyAction === "copy" ? "Đang sao chép..." : "Sao chép mã"}</Text>
              </Pressable>
            </View>
          )}

          {slot?.status === "active" && !active && (
            <View style={styles.noticeWarning}>
              <Text style={styles.noticeIcon}>!</Text>
              <Text style={styles.noticeText}>Mã đã hết hạn. Hãy tạo mã mới để tiếp tục.</Text>
            </View>
          )}
          {slot?.status === "used" && (
            <View style={styles.noticeSuccess}>
              <Text style={styles.noticeIcon}>✓</Text>
              <Text style={styles.noticeText}>Mã đã được sử dụng để xác nhận kết nối.</Text>
            </View>
          )}

          <Pressable
            accessibilityRole="button"
            disabled={busy || !ready}
            style={[styles.primaryButton, (busy || !ready) && styles.disabled]}
            onPress={() => void perform(
              "create",
              () => createConnectionInvite(user, profile),
              "Đã tạo mã. Hãy gửi mã cho người cao tuổi để xác nhận.",
            )}
          >
            {busyAction === "create"
              ? <ActivityIndicator color={colors.white} />
              : <Text style={styles.primaryButtonText}>{active ? "Tạo mã mới" : "Tạo mã kết nối"}</Text>}
          </Pressable>
          <Text style={styles.hint}>
            Mã gồm 8 chữ cái và chữ số, có hiệu lực 15 phút và chỉ dùng một lần. Tạo mã mới sẽ vô hiệu hóa mã chưa dùng trước đó, không ảnh hưởng kết nối hiện tại.
          </Text>
        </View>
      ) : (
        <View style={styles.sectionCard}>
          <View style={styles.sectionHeading}>
            <View style={styles.headingCopy}>
              <Text style={styles.sectionTitle}>Kết nối với người thân</Text>
              <Text style={styles.sectionDescription}>Nhập mã do người thân gửi cho bạn.</Text>
            </View>
            <View style={styles.codeIcon}>
              <Text style={styles.codeIconText}>#</Text>
            </View>
          </View>

          <View style={styles.stepsBox}>
            <Text style={styles.stepsTitle}>Cách kết nối</Text>
            <Text style={styles.stepText}>1. Nhận mã 8 ký tự từ người thân.</Text>
            <Text style={styles.stepText}>2. Nhập mã và chọn “Kiểm tra mã”.</Text>
            <Text style={styles.stepText}>3. Kiểm tra tên người thân rồi xác nhận.</Text>
          </View>

          <Text style={styles.inputLabel}>Mã kết nối (8 ký tự)</Text>
          <TextInput
            accessibilityLabel="Mã kết nối (8 ký tự)"
            accessibilityHint="Nhập hoặc dán mã do người thân gửi. Có thể dùng chữ hoa hoặc chữ thường."
            value={code}
            editable={!busy}
            onChangeText={value => {
              setCode(normalizeConnectionCode(value).slice(0, 8));
              setPreview(null);
              setNotice(null);
            }}
            autoCapitalize="characters"
            autoCorrect={false}
            placeholder="Ví dụ: ABCD2345"
            placeholderTextColor={colors.muted}
            returnKeyType="done"
            style={styles.input}
          />
          <Text style={styles.hint}>Mã gồm đúng 8 chữ cái hoặc chữ số. Không phân biệt chữ hoa và chữ thường.</Text>

          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: !canCheckCode || busyAction === "check", busy: busyAction === "check" }}
            disabled={!canCheckCode}
            style={[
              styles.primaryButton,
              styles.checkButton,
              canCheckCode || busyAction === "check" ? styles.checkButtonReady : styles.checkButtonDisabled,
            ]}
            onPress={checkCode}
          >
            {busyAction === "check" ? (
              <View style={styles.buttonLoading}>
                <ActivityIndicator color={colors.white} />
                <Text style={styles.primaryButtonText}>Đang kiểm tra mã...</Text>
              </View>
            ) : (
              <Text style={[styles.primaryButtonText, !canCheckCode && styles.checkButtonDisabledText]}>Kiểm tra mã</Text>
            )}
          </Pressable>

          {preview && (
            <View style={styles.previewCard}>
              <View style={styles.activeBadge}>
                <View style={styles.statusDot} />
                <Text style={styles.activeText}>Đã tìm thấy lời mời</Text>
              </View>
              <Text style={styles.previewLabel}>Người thân muốn kết nối</Text>
              <Text style={styles.personName}>{preview.familyDisplayName}</Text>
              <Text style={styles.hint}>Chỉ xác nhận nếu bạn biết và tin tưởng người này.</Text>
              <Pressable
                accessibilityRole="button"
                disabled={busy}
                style={[styles.primaryButton, busy && styles.disabled]}
                onPress={askConfirm}
              >
                {busyAction === "confirm"
                  ? <ActivityIndicator color={colors.white} />
                  : <Text style={styles.primaryButtonText}>Xác nhận kết nối</Text>}
              </Pressable>
            </View>
          )}
        </View>
      )}

      {busyAction === "disconnect" && (
        <View style={styles.loadingRow}>
          <ActivityIndicator color={colors.primary} />
          <Text style={styles.mutedText}>Đang cập nhật kết nối...</Text>
        </View>
      )}

      {notice && (
        <View style={notice.tone === "success" ? styles.noticeSuccess : styles.noticeError}>
          <Text style={styles.noticeIcon}>{notice.tone === "success" ? "✓" : "!"}</Text>
          <Text accessibilityLiveRegion="polite" style={styles.noticeText}>{notice.text}</Text>
        </View>
      )}
    </View>
  );
}

function formatRemaining(milliseconds: number) {
  const totalSeconds = Math.ceil(milliseconds / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return minutes + ":" + String(seconds).padStart(2, "0");
}

const styles = StyleSheet.create({
  stack: { gap: 12 },
  sectionCard: {
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border,
    borderRadius: 18, padding: 16, gap: 14,
  },
  sectionHeading: { flexDirection: "row", alignItems: "center", gap: 10 },
  headingCopy: { flex: 1, gap: 3 },
  sectionTitle: { color: colors.text, fontSize: 18, lineHeight: 24, fontWeight: "800" },
  sectionDescription: { color: colors.muted, fontSize: 15, lineHeight: 22 },
  countBadge: {
    minWidth: 38, height: 38, borderRadius: 12, backgroundColor: colors.soft,
    alignItems: "center", justifyContent: "center", paddingHorizontal: 8,
  },
  countText: { color: colors.primaryDark, fontSize: 15, fontWeight: "800" },
  loadingRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 9, paddingVertical: 10 },
  mutedText: { color: colors.muted, fontSize: 15, lineHeight: 22 },
  emptyState: { backgroundColor: colors.background, borderRadius: 13, padding: 14, gap: 6 },
  emptyTitle: { color: colors.text, fontSize: 17, lineHeight: 24, fontWeight: "800" },
  personCard: { backgroundColor: colors.background, borderRadius: 14, padding: 12, gap: 10 },
  personMain: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 48 },
  avatar: {
    width: 44, height: 44, borderRadius: 14, backgroundColor: colors.soft,
    alignItems: "center", justifyContent: "center",
  },
  avatarText: { color: colors.primaryDark, fontSize: 17, fontWeight: "800" },
  personCopy: { flex: 1, minWidth: 0, gap: 4 },
  personName: { color: colors.text, fontSize: 18, lineHeight: 25, fontWeight: "800" },
  statusRow: { flexDirection: "row", alignItems: "center", gap: 5 },
  statusDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: "#16834A" },
  connectedText: { color: "#176B3A", fontSize: 14, lineHeight: 19, fontWeight: "700" },
  expandIcon: { color: colors.muted, fontSize: 23, paddingHorizontal: 7 },
  detailBox: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 10, gap: 6 },
  detailText: { color: colors.muted, fontSize: 14, lineHeight: 21 },
  personActions: { alignItems: "flex-end" },
  disconnectButton: {
    minHeight: 48, minWidth: 120, justifyContent: "center", paddingHorizontal: 14,
    borderRadius: 11, borderWidth: 1, borderColor: "#E8C9C6", backgroundColor: colors.surface,
  },
  disconnectText: { color: "#A3342B", fontSize: 15, lineHeight: 21, fontWeight: "700" },
  stepsBox: { backgroundColor: colors.soft, borderRadius: 13, padding: 14, gap: 7 },
  stepsTitle: { color: colors.primaryDark, fontSize: 15, lineHeight: 21, fontWeight: "800", marginBottom: 1 },
  stepText: { color: colors.text, fontSize: 15, lineHeight: 22 },
  inviteCard: { backgroundColor: colors.soft, borderRadius: 14, padding: 12, gap: 8 },
  inviteTopRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 6 },
  activeBadge: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start" },
  activeText: { color: "#176B3A", fontSize: 14, lineHeight: 19, fontWeight: "800" },
  expiryText: { color: colors.primaryDark, fontSize: 14, lineHeight: 19, fontWeight: "800" },
  code: { color: colors.text, fontSize: 28, lineHeight: 36, fontWeight: "900", letterSpacing: 4 },
  copyButton: {
    minHeight: 48, borderRadius: 11, borderWidth: 1, borderColor: colors.border,
    backgroundColor: colors.surface, alignItems: "center", justifyContent: "center", paddingHorizontal: 12,
  },
  copyText: { color: colors.primaryDark, fontSize: 16, lineHeight: 22, fontWeight: "800" },
  codeIcon: {
    width: 34, height: 34, borderRadius: 12, backgroundColor: colors.soft,
    alignItems: "center", justifyContent: "center",
  },
  codeIconText: { color: colors.primaryDark, fontSize: 19, fontWeight: "900" },
  noticeWarning: {
    flexDirection: "row", alignItems: "flex-start", gap: 8,
    backgroundColor: "#FFF6E8", borderColor: "#F1D8A8", borderWidth: 1, borderRadius: 12, padding: 11,
  },
  noticeSuccess: {
    flexDirection: "row", alignItems: "flex-start", gap: 8,
    backgroundColor: "#EAF6EE", borderColor: "#B9DEC4", borderWidth: 1, borderRadius: 12, padding: 11,
  },
  noticeError: {
    flexDirection: "row", alignItems: "flex-start", gap: 8,
    backgroundColor: "#FFF0EF", borderColor: "#F0C7C3", borderWidth: 1, borderRadius: 12, padding: 11,
  },
  noticeIcon: { color: colors.primaryDark, fontSize: 15, lineHeight: 20, fontWeight: "900" },
  noticeText: { color: colors.text, flex: 1, fontSize: 15, lineHeight: 22 },
  retryButton: {
    minHeight: 48, alignSelf: "flex-start", justifyContent: "center",
    borderRadius: 10, paddingHorizontal: 10, backgroundColor: colors.surface,
  },
  retryText: { color: colors.primaryDark, fontSize: 15, lineHeight: 21, fontWeight: "800" },
  primaryButton: {
    minHeight: 52, borderRadius: 13, backgroundColor: colors.primary,
    alignItems: "center", justifyContent: "center", paddingHorizontal: 14, paddingVertical: 10,
  },
  primaryButtonText: { color: colors.white, fontSize: 16, lineHeight: 22, fontWeight: "800", textAlign: "center" },
  buttonLoading: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  hint: { color: colors.muted, fontSize: 14, lineHeight: 21 },
  inputLabel: { color: colors.text, fontSize: 15, lineHeight: 21, fontWeight: "800" },
  input: {
    minHeight: 60, backgroundColor: colors.background, borderColor: colors.border,
    borderWidth: 1, borderRadius: 13, paddingHorizontal: 14, color: colors.text,
    fontSize: 20, fontWeight: "800", letterSpacing: 2,
  },
  previewCard: { backgroundColor: colors.background, borderRadius: 14, padding: 14, gap: 10 },
  previewLabel: { color: colors.muted, fontSize: 14, lineHeight: 20, fontWeight: "700" },
  checkButton: { minHeight: 52 },
  checkButtonReady: { backgroundColor: colors.primaryDark, opacity: 1 },
  checkButtonDisabled: { backgroundColor: "#E7ECEE", borderWidth: 1, borderColor: colors.border, opacity: 1 },
  checkButtonDisabledText: { color: "#52656B" },
  disconnectButtonDisabled: { backgroundColor: "#F4F6F7", borderColor: colors.border },
  disconnectTextDisabled: { color: "#52656B" },
  disabled: { opacity: 0.55 },
});
