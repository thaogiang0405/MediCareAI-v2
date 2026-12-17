import { useRouter } from "expo-router";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, Alert, AppState, Linking, Pressable, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { Bell, BellOff, CheckCircle2, ChevronRight, Clock3, HeartPulse, PhoneCall, Pill, Sparkles, UserRound, Users } from "lucide-react-native";
import { MedicationPhoto } from "@/features/medication/MedicationPhoto";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuth } from "@/features/auth/AuthProvider";
import { colors } from "@/theme";
import CaregiverBottomNav from "@/features/dashboard/CaregiverBottomNav";
import { useCaregiverDashboardData } from "@/features/dashboard/useCaregiverDashboardData";
import type { ConnectionRecord } from "@/features/connection/connection";
import { doc, getDocFromServer } from "firebase/firestore";
import { services } from "@/lib/firebase";
import { normalizePhoneNumber, isValidPhoneNumber } from "@/features/profile/phone";
import { CAREGIVER_FOREGROUND_RING_MS } from "@/features/medication/schedule";
import { setAudioModeAsync, useAudioPlaylist, useAudioPlaylistStatus } from "expo-audio";
import { useCaregiverAlertSettings } from "@/features/medication/CaregiverAlertProvider";
import { newCaregiverRingDoseIds } from "@/features/medication/caregiverRingPlan";

export default function FamilyHomeScreen() {
  const router = useRouter();
  const { user, profile } = useAuth();
  const data = useCaregiverDashboardData(profile?.role === "family" ? user?.uid ?? "" : "");
  const caregiverAlerts = useCaregiverAlertSettings();
  const player = useAudioPlaylist({
    sources: [require("../../../assets/sounds/caregiver-alert.wav")], loop: "single",
  });
  const audioStatus = useAudioPlaylistStatus(player);
  const [foreground, setForeground] = useState(AppState.currentState !== "background");
  const [autoRinging, setAutoRinging] = useState(false);
  const [audioError, setAudioError] = useState("");
  const [showAllAlerts, setShowAllAlerts] = useState(false);
  const rungSession = useRef(new Set<string>());
  const autoStopTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const alertItems = [...data.escalationAlerts].sort((a,b) =>
    Number(caregiverAlerts.silencedDoseIds.includes(a.doseId)) -
    Number(caregiverAlerts.silencedDoseIds.includes(b.doseId)) ||
    a.escalatedAt - b.escalatedAt);
  const firstAlert = alertItems[0];
  const otherAlerts = alertItems.slice(1);
  const visibleOtherAlerts = showAllAlerts ? otherAlerts : otherAlerts.slice(0, 3);
  const activeAlertCount = alertItems.filter(item => !caregiverAlerts.silencedDoseIds.includes(item.doseId)).length;
  const notificationError = /^(Không|Chưa|Cần|Bạn chưa)/.test(caregiverAlerts.status);
  const audibleKey = alertItems
    .filter(item => !caregiverAlerts.silencedDoseIds.includes(item.doseId))
    .map(item => item.doseId).sort().join("|");
  const shouldPlay = foreground && caregiverAlerts.enabled && autoRinging && !!audibleKey;

  useEffect(() => {
    const subscription = AppState.addEventListener("change", state => setForeground(state === "active"));
    return () => subscription.remove();
  }, []);

  // Ring once per newly observed overdue batch while this screen is open.
  // The local OS notification is separately scheduled by the caregiver provider.
  // Dismissing audio never changes medication intake confirmation.
  useEffect(() => {
    if (!caregiverAlerts.enabled || !foreground || !user?.uid || !audibleKey) return;
    const fresh = newCaregiverRingDoseIds(user.uid, audibleKey.split("|"), rungSession.current);
    if (!fresh.length) return;
    const timer = setTimeout(() => {
      fresh.forEach(id => rungSession.current.add(user.uid + ":" + id));
      if (autoStopTimer.current) clearTimeout(autoStopTimer.current);
      setAutoRinging(true);
      autoStopTimer.current = setTimeout(() => setAutoRinging(false), CAREGIVER_FOREGROUND_RING_MS);
    }, 0);
    return () => clearTimeout(timer);
  }, [audibleKey, caregiverAlerts.enabled, foreground, user?.uid]);

  // Separate from local system notifications: this sounds only while the
  // caregiver's home screen is active. Load native audio and set its session
  // before starting, including when the app is on iOS silent mode.
  useEffect(() => {
    if (!shouldPlay) {
      player.pause();
      return;
    }
    // Start playback even before isLoaded: native players may begin loading
    // the asset on play(). Retry after isLoaded changes if needed.
    let active = true;
    void setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: false })
      .then(() => {
        if (!active) return;
        try { player.play(); }
        catch { setAudioError("Không mở được âm báo trên thiết bị."); }
      }).catch(() => {
        if (active) setAudioError("Không khởi tạo được âm thanh. Vui lòng kiểm tra âm lượng thiết bị.");
      });
    return () => { active = false; player.pause(); };
  }, [shouldPlay, audioStatus.isLoaded, player]);

  useEffect(() => () => {
    if (autoStopTimer.current) clearTimeout(autoStopTimer.current);
  }, []);

  function stopCurrentSound() {
    if (autoStopTimer.current) clearTimeout(autoStopTimer.current);
    setAutoRinging(false);
  }
  async function silenceDose(doseId: string) {
    stopCurrentSound();
    try { await caregiverAlerts.silenceDose(doseId); }
    catch { Alert.alert("Không thể tắt chuông", "Vui lòng kiểm tra ứng dụng và thử lại."); }
  }
  async function silenceAll() {
    stopCurrentSound();
    try {
      await caregiverAlerts.silenceDoses(alertItems.map(item => item.doseId));
    } catch {
      Alert.alert("Không thể tắt tất cả chuông", "Vui lòng kiểm tra ứng dụng và thử lại.");
    }
  }
  const [phoneBySenior, setPhoneBySenior] = useState<Record<string, string>>({});
  const seniorIds = [...new Set(data.escalationAlerts.map(item => item.connection.seniorUid))].join("|");
  useEffect(() => {
    if (!services || !seniorIds || profile?.role !== "family" || !user?.uid) return;
    let active = true;
    const db = services.db;
    void Promise.all(seniorIds.split("|").map(async seniorUid => {
      try {
        // The connected caregiver can read the senior's canonical profile.
        // Do not rely on an unverified number to launch the phone dialer.
        const snap = await getDocFromServer(doc(db, "users", seniorUid));
        const raw = snap.data()?.phoneNumber;
        const phone = typeof raw === "string" ? normalizePhoneNumber(raw) : "";
        return [seniorUid, isValidPhoneNumber(phone) ? phone : ""] as const;
      } catch { return [seniorUid, ""] as const; }
    })).then(entries => {
      if (active) setPhoneBySenior(Object.fromEntries(entries));
    });
    return () => { active = false; };
  }, [seniorIds, profile?.role, user?.uid]);
  async function callSenior(seniorUid: string, doseId: string) {
    const number = phoneBySenior[seniorUid];
    if (!number || !isValidPhoneNumber(number)) {
      Alert.alert("Chưa có số điện thoại", "Không đọc được số điện thoại đã xác minh. Hãy liên hệ người thân bằng cách khác.");
      return;
    }
    try {
      await Linking.openURL("tel:" + number);
      await silenceDose(doseId);
    }
    catch { Alert.alert("Không thể mở cuộc gọi", "Vui lòng kiểm tra tính năng gọi điện trên thiết bị."); }
  }
  if (!user || profile?.role !== "family") return null;

  const connections = data.connections;
  const ready = data.scheduleStatus === "ready";
  const scheduleCopy = ready
    ? connections?.length === 0
      ? "Kết nối với người cao tuổi để xem lịch uống thuốc."
      : `${data.totalDoses} liều hôm nay · ${data.confirmedDoses} đã xác nhận · ${data.unconfirmedDoses} chưa xác nhận`
    : data.scheduleStatus === "error"
      ? "Chưa đồng bộ được đầy đủ lịch uống thuốc."
      : "Đang đồng bộ lịch uống thuốc từ các hồ sơ đã kết nối.";

  function openPerson(item: ConnectionRecord) {
    router.push({ pathname: "/family-connections", params: { connectionId: item.id } });
  }

  return (
    <SafeAreaView style={s.safe} edges={["top", "bottom"]}>
      <View style={s.shell}>
        <View style={s.topZone}>
          <View style={s.header}>
            <View style={s.brandMark}><Text style={s.brandSymbol}>✚</Text></View>
            <Text style={s.brandName}>MediCare AI</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Mở tài khoản và hồ sơ cá nhân"
              onPress={() => router.push("/profile")} style={({pressed}) => [s.account, pressed && s.pressed]}>
              <UserRound size={18} color={colors.primaryDark} />
              <Text style={s.accountText}>Tài khoản</Text>
            </Pressable>
          </View>

        </View>
        <ScrollView style={s.scroll} contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
          <View style={s.greeting}>
            <Text style={s.greetingTitle}>Xin chào, {profile.fullName.trim() || "bạn"}!</Text>
            <Text style={s.greetingDescription}>Cùng quan tâm và chăm sóc sức khỏe người thân.</Text>
          </View>

          <View style={[s.alertCard, firstAlert && s.alertCardNeedsAttention]}>
            <View style={s.alertHeading}>
              <View style={s.alertSymbol}>
                <Bell size={22} color={firstAlert ? "#AB3C30" : colors.primaryDark}/>
              </View>
              <View style={s.flex}>
                <Text accessibilityRole="header" style={s.alertHeadingTitle}>Cảnh báo uống thuốc</Text>
                <Text style={s.alertHeadingSubtitle}>
                  {data.scheduleStatus !== "ready"
                    ? "Đang kiểm tra lịch thuốc"
                    : firstAlert
                      ? alertItems.length + " liều chưa xác nhận"
                      : "Chưa có liều cần liên hệ"}
                </Text>
              </View>
              {!!firstAlert && <View style={s.alertBadge}><Text style={s.alertBadgeText}>Cần kiểm tra</Text></View>}
            </View>

            {firstAlert ? <View style={s.primaryDoseCard}>
              <Text style={s.primaryLabel}>LIỀU CẦN LIÊN HỆ</Text>
              <Text style={s.primaryPatient}>{firstAlert.connection.seniorDisplayName || "Người cao tuổi"}</Text>
              <MedicationPhoto compact ownerUid={firstAlert.connection.seniorUid} medicationId={firstAlert.medicationId} photo={firstAlert.photo}/>
              <Text style={s.primaryTime}>Liều {firstAlert.scheduledTime} · Chưa xác nhận</Text>
              <Text style={s.primaryHelp}>Vui lòng liên hệ để kiểm tra và hỗ trợ.</Text>
              <View style={s.alertActions}>
                <Pressable accessibilityRole="button"
                  accessibilityLabel={"Gọi nhắc " + (firstAlert.connection.seniorDisplayName || "người cao tuổi")}
                  onPress={() => void callSenior(firstAlert.connection.seniorUid, firstAlert.doseId)}
                  style={({pressed}) => [s.callButton, s.primaryCall, pressed && s.pressed]}>
                  <PhoneCall size={18} color={colors.white}/>
                  <Text style={s.callText}>Gọi nhắc ngay</Text>
                </Pressable>
                <Pressable accessibilityRole="button"
                  accessibilityLabel={"Xem lịch thuốc " + (firstAlert.connection.seniorDisplayName || "người cao tuổi")}
                  onPress={() => router.push({pathname:"/medication-schedule",params:{seniorUid:firstAlert.connection.seniorUid}})}
                  style={({pressed}) => [s.scheduleLink,pressed && s.pressed]}>
                  <Text style={s.scheduleLinkText}>Xem lịch</Text>
                </Pressable>
              </View>
              {caregiverAlerts.silencedDoseIds.includes(firstAlert.doseId)
                ? <Text style={s.silencedLabel}>Đã tắt chuông liều này · Vẫn cần kiểm tra</Text>
                : <Pressable accessibilityRole="button"
                    accessibilityLabel="Đã nhận cảnh báo, tắt chuông cho liều này"
                    onPress={() => void silenceDose(firstAlert.doseId)}
                    style={({pressed}) => [s.muteLink, pressed && s.pressed]}>
                    <BellOff size={17} color={colors.primaryDark}/>
                    <Text style={s.muteLinkText}>Đã nhận cảnh báo · Tắt chuông</Text>
                  </Pressable>}
            </View> : <Text style={s.alertEmpty}>
              {data.scheduleStatus === "loading"
                ? "Đang đồng bộ dữ liệu từ các hồ sơ đã kết nối."
                : data.scheduleStatus === "error"
                  ? "Chưa tải đủ dữ liệu để xác định các liều cần liên hệ."
                  : "Các liều chưa xác nhận sẽ xuất hiện ở đây khi cần kiểm tra."}
            </Text>}

            {autoRinging && <View style={s.ringingRow}>
              <Text style={s.ringingText}>{audioStatus.playing ? "Đang phát chuông" : "Đang chuẩn bị âm báo"}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Dừng ngay âm thanh cảnh báo"
                onPress={stopCurrentSound} style={({pressed}) => [s.ringingStop,pressed && s.pressed]}>
                <BellOff size={17} color={colors.primaryDark}/>
                <Text style={s.muteLinkText}>Dừng âm thanh</Text>
              </Pressable>
            </View>}
            {!!audioError && <Text style={s.audioErrorText}>{audioError}</Text>}
          </View>

          {otherAlerts.length > 0 && <View style={s.otherAlertsCard}>
            <View style={s.sectionHeading}>
              <View style={s.flex}>
                <Text accessibilityRole="header" style={s.sectionTitle}>Các liều cần kiểm tra khác</Text>
                <Text style={s.muted}>{otherAlerts.length} liều chưa xác nhận</Text>
              </View>
              {activeAlertCount > 0 && alertItems.length > 1 &&
                <Pressable accessibilityRole="button" accessibilityLabel="Tắt chuông cho tất cả các liều chưa xác nhận"
                  onPress={() => void silenceAll()} style={({pressed}) => [s.muteAllButton,pressed && s.pressed]}>
                  <BellOff size={16} color={colors.primaryDark}/>
                  <Text style={s.muteAllText}>Tắt tất cả</Text>
                </Pressable>}
            </View>
            {visibleOtherAlerts.map(alert => {
              const seniorUid = alert.connection.seniorUid;
              const muted = caregiverAlerts.silencedDoseIds.includes(alert.doseId);
              return <View key={seniorUid + ":" + alert.doseId} style={s.compactAlertItem}>
                <View style={s.compactAlertTop}>
                  <MedicationPhoto compact ownerUid={seniorUid} medicationId={alert.medicationId} photo={alert.photo}/>
                  <View style={s.flex}>
                    <Text style={s.compactPatient}>{alert.connection.seniorDisplayName || "Người cao tuổi"}</Text>
                    <Text style={s.compactDetail}>Liều {alert.scheduledTime} · {muted ? "Đã tắt chuông" : "Chưa xác nhận"}</Text>
                  </View>
                  {!muted && <View style={s.compactStatus}><Text style={s.compactStatusText}>Cần kiểm tra</Text></View>}
                </View>
                <View style={s.compactActions}>
                  <Pressable accessibilityRole="button"
                    accessibilityLabel={"Gọi nhắc " + (alert.connection.seniorDisplayName || "người cao tuổi") + " liều " + alert.scheduledTime}
                    onPress={() => void callSenior(seniorUid, alert.doseId)}
                    style={({pressed}) => [s.compactCallButton,pressed && s.pressed]}>
                    <PhoneCall size={17} color={colors.white}/><Text style={s.compactCallText}>Gọi</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button"
                    accessibilityLabel={"Xem lịch thuốc " + (alert.connection.seniorDisplayName || "người cao tuổi")}
                    onPress={() => router.push({pathname:"/medication-schedule",params:{seniorUid}})}
                    style={({pressed}) => [s.compactOutlineButton,pressed && s.pressed]}>
                    <Text style={s.compactOutlineText}>Xem lịch</Text>
                  </Pressable>
                  {!muted && <Pressable accessibilityRole="button"
                    accessibilityLabel={"Tắt chuông liều " + alert.scheduledTime}
                    onPress={() => void silenceDose(alert.doseId)}
                    style={({pressed}) => [s.compactMuteButton,pressed && s.pressed]}>
                    <BellOff size={19} color={colors.primaryDark}/>
                  </Pressable>}
                </View>
              </View>;
            })}
            {otherAlerts.length > 3 && <Pressable accessibilityRole="button"
              accessibilityState={{expanded:showAllAlerts}}
              onPress={() => setShowAllAlerts(value => !value)}
              style={({pressed}) => [s.showMoreButton,pressed && s.pressed]}>
              <Text style={s.showMoreText}>{showAllAlerts ? "Thu gọn danh sách" : "Xem tất cả " + otherAlerts.length + " liều"}</Text>
              <ChevronRight size={18} color={colors.primaryDark}/>
            </Pressable>}
          </View>}

          <View style={s.notificationCard}>
            <View style={s.notificationRow}>
              <View style={s.notificationIcon}><Bell size={20} color={colors.primaryDark}/></View>
              <View style={s.flex}>
                <Text style={s.notificationTitle}>Thông báo nhắc thuốc</Text>
                <Text style={s.notificationCaption}>Nhận cảnh báo trên điện thoại này</Text>
              </View>
              <Switch accessibilityLabel="Bật hoặc tắt thông báo liều thuốc chưa xác nhận cho người chăm sóc"
                value={caregiverAlerts.enabled}
                disabled={!caregiverAlerts.supported || caregiverAlerts.busy}
                onValueChange={() => void caregiverAlerts.toggle()}
                trackColor={{true:colors.primary}} />
            </View>
            {!caregiverAlerts.supported
              ? <Text style={s.notificationHint}>Thiết bị chưa hỗ trợ thông báo nhắc thuốc.</Text>
              : <Text style={s.notificationHint}>{caregiverAlerts.enabled
                  ? "Đã bật nhận cảnh báo khi người thân chưa xác nhận."
                  : "Bật để nhận cảnh báo khi người thân chưa xác nhận."}</Text>}
            {notificationError && <Text accessibilityLiveRegion="polite" style={s.notificationError}>{caregiverAlerts.status}</Text>}
          </View>


          <View style={s.card}>
            <View style={s.sectionHeading}>
              <Text style={s.sectionTitle}>Tổng quan hôm nay</Text>
              <Text style={s.caption}>Dữ liệu thực tế</Text>
            </View>
            <View style={s.stats}>
              <Stat icon={<Users size={18} color={colors.primary} />} value={connections === null ? "—" : String(connections.length)} label="Người đang kết nối" />
              <Stat icon={<Pill size={18} color={colors.primary} />} value={data.totalDoses === null ? "—" : String(data.totalDoses)} label="Tổng liều hôm nay" />
              <Stat icon={<CheckCircle2 size={18} color={colors.primary} />} value={data.confirmedDoses === null ? "—" : String(data.confirmedDoses)} label="Đã xác nhận" />
              <Stat icon={<Clock3 size={18} color={colors.primary} />} value={data.unconfirmedDoses === null ? "—" : String(data.unconfirmedDoses)} label="Chưa xác nhận" />
            </View>
            {!!data.connectionError && <InlineError message={data.connectionError} onRetry={data.retry} />}
            {connections !== null && data.scheduleStatus === "error" && (
              <InlineError message="Chưa tải đủ lịch thuốc. Số liệu được để trống để tránh hiển thị thiếu." onRetry={data.retry} />
            )}
            {connections !== null && data.scheduleStatus === "loading" && (
              <View style={s.loading}><ActivityIndicator color={colors.primary} /><Text style={s.muted}>Đang tải lịch thuốc của các hồ sơ...</Text></View>
            )}
            {ready && (data.incompleteMedications ?? 0) > 0 && (
              <Text style={s.muted}>
                Có {data.incompleteMedications} thuốc chưa đủ thông tin lịch; thống kê chỉ gồm thuốc có lịch hợp lệ.
              </Text>
            )}
          </View>

          <View style={s.card}>
            <View style={s.scheduleHead}>
              <View style={s.iconCircle}><Clock3 size={22} color={colors.primary} /></View>
              <View style={s.flex}>
                <Text style={s.scheduleTitle}>Lịch uống thuốc</Text>
                <Text style={s.muted}>Theo dõi lịch dùng thuốc của những người thân đang kết nối.</Text>
              </View>
            </View>
            <Text style={s.scheduleCopy}>{scheduleCopy}</Text>
            <Pressable accessibilityRole="button" onPress={() => router.push("/medication-schedule")}
              style={({pressed}) => [s.primaryButton, pressed && s.pressed]}>
              <Text style={s.primaryButtonText}>Xem lịch uống thuốc</Text>
              <ChevronRight size={20} color={colors.white} />
            </Pressable>
          </View>

          <View style={s.sectionHeading}>
            <Text style={s.sectionTitle}>Truy cập nhanh</Text>
            <Text style={s.caption}>4 chức năng</Text>
          </View>
          <View style={s.grid}>
            <Quick icon={<Users size={22} color={colors.primary} />} title="Người thân" description="Kết nối và quản lý hồ sơ." onPress={() => router.navigate("/family-connections")} />
            <Quick icon={<HeartPulse size={22} color={colors.primary} />} title="Theo dõi sức khỏe" description="Xem chỉ số và lịch sử đo." onPress={() => router.navigate("/health")} />
            <Quick icon={<Pill size={22} color={colors.primary} />} title="Quản lý thuốc" description="Xem thuốc và gửi đề xuất." onPress={() => router.navigate("/caregiver-medications")} />
            <Quick icon={<Sparkles size={22} color={colors.primary} />} title="Trợ lý MediCare AI" description="Hỏi đáp và hỗ trợ sử dụng." onPress={() => router.push("/ai-assistant")} />
          </View>

          <View style={s.sectionHeading}>
            <Text style={s.sectionTitle}>Người tôi chăm sóc</Text>
            <Pressable accessibilityRole="button" onPress={() => router.navigate("/family-connections")} style={s.viewAll}>
              <Text style={s.viewAllText}>Xem tất cả</Text><ChevronRight size={17} color={colors.primary} />
            </Pressable>
          </View>

          {connections === null ? (
            <View style={s.peopleState}>{!data.connectionError && <ActivityIndicator color={colors.primary} />}<Text style={s.muted}>{data.connectionError ? "Chưa tải được danh sách người thân." : "Đang tải danh sách người thân..."}</Text></View>
          ) : connections.length === 0 ? (
            <View style={s.empty}>
              <View style={s.iconCircle}><Users size={22} color={colors.primary} /></View>
              <Text style={s.emptyTitle}>Chưa có người cao tuổi kết nối</Text>
              <Text style={s.muted}>Tạo mã kết nối để người cao tuổi có thể xác nhận kết nối với bạn.</Text>
              <Pressable accessibilityRole="button" onPress={() => router.navigate("/family-connections")} style={s.outlineButton}>
                <Text style={s.outlineText}>Quản lý kết nối</Text>
              </Pressable>
            </View>
          ) : (
            <View style={s.peopleList}>
              {connections.slice(0, 3).map(item => {
                const name = item.seniorDisplayName.trim() || "Người cao tuổi";
                return (
                  <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={`Mở thông tin ${name}`}
                    onPress={() => openPerson(item)} style={({pressed}) => [s.person, pressed && s.pressed]}>
                    <View style={s.avatar}><Text style={s.avatarText}>{name.charAt(0).toUpperCase()}</Text></View>
                    <View style={s.flex}>
                      <Text style={s.personName}>{name}</Text>
                      <View style={s.statusRow}><View style={s.statusDot} /><Text style={s.statusText}>Đã kết nối</Text></View>
                    </View>
                    <ChevronRight size={21} color={colors.primary} />
                  </Pressable>
                );
              })}
              {connections.length > 3 && <Text style={s.more}>Và {connections.length - 3} người cao tuổi khác.</Text>}
            </View>
          )}
        </ScrollView>
        <CaregiverBottomNav active="overview" />
      </View>
    </SafeAreaView>
  );
}

function Stat({icon, value, label}: {icon: ReactNode; value: string; label: string}) {
  return <View style={s.stat}>
    <View style={s.statIcon}>{icon}</View>
    <View style={s.flex}><Text style={s.statValue}>{value}</Text><Text style={s.statLabel}>{label}</Text></View>
  </View>;
}

function Quick({icon, title, description, onPress}: {
  icon: ReactNode; title: string; description: string; onPress: () => void;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={`${title}. ${description}`}
    onPress={onPress} style={({pressed}) => [s.quick, pressed && s.pressed]}>
    <View style={s.iconCircle}>{icon}</View>
    <Text style={s.quickTitle}>{title}</Text>
    <Text style={s.quickDescription}>{description}</Text>
    <ChevronRight size={18} color={colors.primary} style={s.quickArrow} />
  </Pressable>;
}

function InlineError({message, onRetry}: {message: string; onRetry: () => void}) {
  return <View style={s.errorBox}><Text style={s.errorText}>{message}</Text>
    <Pressable accessibilityRole="button" onPress={onRetry} style={s.retry}><Text style={s.retryText}>Thử lại</Text></Pressable>
  </View>;
}

const s = StyleSheet.create({
  topZone:{width:"100%",maxWidth:620,alignSelf:"center",paddingHorizontal:18,paddingTop:8,paddingBottom:6},
  alertCard:{padding:14,borderRadius:18,borderWidth:1,borderColor:colors.border,backgroundColor:colors.surface,gap:12},
  alertCardNeedsAttention:{borderColor:"#E6C8C1"},
  alertHeading:{flexDirection:"row",alignItems:"center",gap:10},
  alertSymbol:{width:42,height:42,borderRadius:13,backgroundColor:colors.soft,alignItems:"center",justifyContent:"center"},
  alertHeadingTitle:{fontSize:18,lineHeight:24,fontWeight:"800",color:colors.text},
  alertHeadingSubtitle:{fontSize:14,lineHeight:20,fontWeight:"600",color:colors.muted},
  alertBadge:{borderRadius:10,backgroundColor:"#FFF0ED",paddingHorizontal:9,paddingVertical:7},
  alertBadgeText:{fontSize:12,lineHeight:17,fontWeight:"800",color:"#9A3A30"},
  primaryDoseCard:{gap:9,padding:14,borderRadius:15,backgroundColor:"#FFF9F7",borderWidth:1,borderColor:"#F1E1DC"},
  primaryLabel:{fontSize:11,lineHeight:16,fontWeight:"800",letterSpacing:0.5,color:"#A34539"},
  primaryPatient:{fontSize:19,lineHeight:26,fontWeight:"800",color:colors.text},
  primaryTime:{fontSize:15,lineHeight:21,fontWeight:"800",color:"#9A3A30"},
  primaryHelp:{fontSize:14,lineHeight:20,color:colors.muted},
  alertActions:{flexDirection:"row",alignItems:"center",gap:9,flexWrap:"wrap",marginTop:3},
  callButton:{minHeight:48,paddingHorizontal:15,borderRadius:12,backgroundColor:"#A83B31",flexDirection:"row",alignItems:"center",justifyContent:"center",gap:8},
  primaryCall:{flexGrow:1},
  callText:{fontSize:15,lineHeight:21,fontWeight:"800",color:colors.white},
  scheduleLink:{minHeight:48,paddingHorizontal:13,borderRadius:12,borderWidth:1,borderColor:colors.primary,justifyContent:"center",backgroundColor:colors.surface},
  scheduleLinkText:{color:colors.primaryDark,fontSize:14,lineHeight:20,fontWeight:"800"},
  muteLink:{minHeight:44,flexDirection:"row",alignItems:"center",alignSelf:"flex-start",gap:8,paddingHorizontal:3},
  muteLinkText:{color:colors.primaryDark,fontSize:14,lineHeight:20,fontWeight:"700"},
  silencedLabel:{fontSize:13,lineHeight:19,color:colors.muted,fontWeight:"600"},
  alertEmpty:{fontSize:14,lineHeight:21,color:colors.muted},
  ringingRow:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:9,flexWrap:"wrap",paddingTop:2},
  ringingText:{color:colors.primaryDark,fontSize:14,lineHeight:20,fontWeight:"700"},
  ringingStop:{minHeight:44,flexDirection:"row",alignItems:"center",gap:8,paddingHorizontal:10,borderRadius:10,borderWidth:1,borderColor:colors.border},
  audioErrorText:{fontSize:13,lineHeight:19,fontWeight:"700",color:"#A3342B"},
  otherAlertsCard:{padding:14,borderRadius:18,borderWidth:1,borderColor:colors.border,backgroundColor:colors.surface,gap:10},
  muteAllButton:{minHeight:44,flexDirection:"row",alignItems:"center",gap:6,paddingHorizontal:8},
  muteAllText:{fontSize:13,fontWeight:"700",color:colors.primaryDark},
  compactAlertItem:{gap:9,paddingVertical:12,borderTopWidth:1,borderTopColor:colors.border},
  compactAlertTop:{flexDirection:"row",alignItems:"center",gap:8},
  compactPatient:{fontSize:16,lineHeight:23,fontWeight:"800",color:colors.text},
  compactDetail:{fontSize:14,lineHeight:20,color:colors.muted},
  compactStatus:{paddingVertical:5,paddingHorizontal:8,borderRadius:8,backgroundColor:"#FFF1ED"},
  compactStatusText:{fontSize:11,lineHeight:16,fontWeight:"700",color:"#9A3A30"},
  compactActions:{flexDirection:"row",alignItems:"center",gap:8,flexWrap:"wrap"},
  compactCallButton:{minHeight:44,paddingHorizontal:15,borderRadius:10,backgroundColor:"#A83B31",flexDirection:"row",alignItems:"center",justifyContent:"center",gap:7},
  compactCallText:{color:colors.white,fontSize:14,fontWeight:"800"},
  compactOutlineButton:{minHeight:44,paddingHorizontal:14,borderWidth:1,borderColor:colors.border,borderRadius:10,justifyContent:"center"},
  compactOutlineText:{color:colors.primaryDark,fontSize:14,fontWeight:"700"},
  compactMuteButton:{width:44,height:44,alignItems:"center",justifyContent:"center",borderWidth:1,borderColor:colors.border,borderRadius:10},
  showMoreButton:{minHeight:44,borderTopWidth:1,borderTopColor:colors.border,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:5,paddingTop:8},
  showMoreText:{color:colors.primaryDark,fontSize:14,lineHeight:20,fontWeight:"800"},
  notificationCard:{padding:14,borderWidth:1,borderColor:colors.border,borderRadius:16,backgroundColor:colors.surface,gap:7},
  notificationRow:{flexDirection:"row",alignItems:"center",gap:10},
  notificationIcon:{width:40,height:40,borderRadius:12,backgroundColor:colors.soft,alignItems:"center",justifyContent:"center"},
  notificationTitle:{fontSize:16,lineHeight:23,fontWeight:"800",color:colors.text},
  notificationCaption:{fontSize:13,lineHeight:19,color:colors.muted},
  notificationHint:{fontSize:13,lineHeight:19,color:colors.muted},
  notificationError:{fontSize:13,lineHeight:19,color:"#9A3A30"},
  safe: {flex:1,backgroundColor:colors.background}, shell:{flex:1}, scroll:{flex:1},
  content:{width:"100%",maxWidth:620,alignSelf:"center",paddingHorizontal:18,paddingTop:8,paddingBottom:20,gap:14},
  header:{minHeight:44,flexDirection:"row",alignItems:"center",gap:9},
  brandMark:{width:34,height:34,borderRadius:11,backgroundColor:colors.primary,alignItems:"center",justifyContent:"center"},
  brandSymbol:{color:colors.white,fontSize:20,fontWeight:"800"}, brandName:{color:colors.primary,fontSize:18,fontWeight:"800",flex:1},
  account:{minHeight:44,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:7,paddingHorizontal:12,borderRadius:12,borderWidth:1,borderColor:colors.border,backgroundColor:colors.surface},
  accountText:{color:colors.primaryDark,fontSize:13,fontWeight:"800"},
  greeting:{gap:3},greetingTitle:{color:colors.text,fontSize:24,lineHeight:31,fontWeight:"800"},
  greetingDescription:{color:colors.muted,fontSize:14,lineHeight:20},
  card:{padding:14,gap:12,borderRadius:18,borderWidth:1,borderColor:colors.border,backgroundColor:colors.surface},
  sectionHeading:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:8},
  sectionTitle:{color:colors.text,fontSize:18,lineHeight:24,fontWeight:"800"},caption:{color:colors.muted,fontSize:12,fontWeight:"700"},
  stats:{flexDirection:"row",flexWrap:"wrap",gap:9},
  stat:{width:"48%",flexGrow:1,minWidth:135,minHeight:72,flexDirection:"row",alignItems:"center",gap:9,padding:10,borderRadius:13,backgroundColor:colors.background},
  statIcon:{width:34,height:34,borderRadius:11,backgroundColor:colors.soft,alignItems:"center",justifyContent:"center"},
  statValue:{color:colors.primaryDark,fontSize:21,lineHeight:26,fontWeight:"800"},statLabel:{color:colors.muted,fontSize:11,lineHeight:15,fontWeight:"600"},
  flex:{flex:1,minWidth:0,gap:3},muted:{color:colors.muted,fontSize:13,lineHeight:19},
  loading:{flexDirection:"row",alignItems:"center",gap:8},errorBox:{padding:10,borderRadius:12,backgroundColor:"#FFF1F0",gap:6},
  errorText:{color:"#A3342B",fontSize:13,lineHeight:19},retry:{alignSelf:"flex-start",minHeight:40,justifyContent:"center",paddingHorizontal:8},
  retryText:{color:colors.primaryDark,fontSize:14,fontWeight:"800"},
  scheduleHead:{flexDirection:"row",alignItems:"center",gap:11},iconCircle:{width:42,height:42,borderRadius:13,backgroundColor:colors.soft,alignItems:"center",justifyContent:"center"},
  scheduleTitle:{color:colors.text,fontSize:18,lineHeight:24,fontWeight:"800"},scheduleCopy:{color:colors.primaryDark,fontSize:14,lineHeight:20,fontWeight:"700"},
  primaryButton:{minHeight:50,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:7,borderRadius:13,paddingHorizontal:12,backgroundColor:colors.primary},
  primaryButtonText:{color:colors.white,fontSize:15,fontWeight:"800"},
  grid:{flexDirection:"row",flexWrap:"wrap",gap:10},
  quick:{width:"48%",flexGrow:1,minWidth:145,minHeight:136,padding:12,gap:7,borderRadius:16,borderWidth:1,borderColor:colors.border,backgroundColor:colors.surface},
  quickTitle:{color:colors.text,fontSize:15,lineHeight:20,fontWeight:"800"},quickDescription:{color:colors.muted,fontSize:12,lineHeight:17,flex:1},
  quickArrow:{alignSelf:"flex-end",marginTop:-2},viewAll:{minHeight:42,flexDirection:"row",alignItems:"center",gap:1},
  viewAllText:{color:colors.primary,fontSize:13,fontWeight:"800"},
  peopleList:{paddingHorizontal:12,borderRadius:16,borderWidth:1,borderColor:colors.border,backgroundColor:colors.surface},
  person:{minHeight:70,flexDirection:"row",alignItems:"center",gap:11,borderBottomWidth:1,borderBottomColor:colors.border,paddingVertical:10},
  avatar:{width:42,height:42,borderRadius:15,backgroundColor:colors.soft,alignItems:"center",justifyContent:"center"},
  avatarText:{color:colors.primaryDark,fontSize:18,fontWeight:"800"},personName:{color:colors.text,fontSize:16,lineHeight:22,fontWeight:"800"},
  statusRow:{flexDirection:"row",alignItems:"center",gap:6},statusDot:{width:7,height:7,borderRadius:4,backgroundColor:"#26945A"},
  statusText:{color:"#176B3A",fontSize:12,fontWeight:"700"},more:{color:colors.muted,fontSize:12,paddingVertical:10},
  peopleState:{minHeight:78,alignItems:"center",justifyContent:"center",gap:8},
  empty:{padding:15,borderRadius:16,borderWidth:1,borderColor:colors.border,backgroundColor:colors.surface,alignItems:"flex-start",gap:8},
  emptyTitle:{color:colors.text,fontSize:16,lineHeight:22,fontWeight:"800"},
  outlineButton:{minHeight:46,paddingHorizontal:14,justifyContent:"center",borderRadius:12,borderWidth:1,borderColor:colors.primary},
  outlineText:{color:colors.primaryDark,fontSize:14,fontWeight:"800"},pressed:{opacity:0.78},
});
