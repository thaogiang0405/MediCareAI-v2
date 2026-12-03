import { useEffect, useRef, useState, type ReactNode } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, Share, StyleSheet, Text, View } from "react-native";
import { CalendarDays, ChevronLeft, ChevronRight, Copy, HeartPulse, Link2, Pill, Share2, ShieldCheck, Unlink, UserRoundPlus, Users, X } from "lucide-react-native";
import * as Clipboard from "expo-clipboard";
import { SafeAreaView } from "react-native-safe-area-context";
import type { User } from "firebase/auth";
import { useAuth } from "@/features/auth/AuthProvider";
import type { Profile } from "@/features/profile/profile";
import { connectionErrorMessage, createConnectionInvite, disconnectConnection, INVITE_TTL, watchConnections, watchConnectionInviteSlot, type ConnectionInviteSlot, type ConnectionRecord } from "@/features/connection/connection";
import { invitePresentation, parseRequestedUid } from "@/features/connection/caregiverSelection";
import CaregiverBottomNav from "@/features/dashboard/CaregiverBottomNav";
import { colors } from "@/theme";

type Snapshot<T> = { status: "loading" | "unverified" | "error"; message: string } | { status: "ready"; value: T };
type Notice = { error: boolean; text: string };
type Busy = "create" | "copy" | "share" | "disconnect";
const loading = { status: "loading", message: "Đang xác minh dữ liệu từ máy chủ..." } as const;
const unverified = { status: "unverified", message: "Chưa xác minh được dữ liệu mới nhất. Kiểm tra mạng hoặc thử tải lại." } as const;

export default function FamilyConnectionsScreen() {
  const { user, profile } = useAuth();
  const params = useLocalSearchParams<{ connectionId?: string | string[] }>();
  const initialId = parseRequestedUid(params.connectionId);
  if (!user || profile?.role !== "family") return null;
  return <FamilyPeople key={user.uid + ":" + initialId} user={user} profile={profile} initialId={initialId}/>;
}

function FamilyPeople({ user, profile, initialId }: { user: User; profile: Profile; initialId: string }) {
  const router = useRouter();
  const [peopleSnapshot, setPeopleSnapshot] = useState<Snapshot<ConnectionRecord[]>>(loading);
  const [slotSnapshot, setSlotSnapshot] = useState<Snapshot<ConnectionInviteSlot | null>>(loading);
  const [retry, setRetry] = useState(0);
  const [detailId, setDetailId] = useState(initialId);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [inviteNotice, setInviteNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState<Busy | null>(null);
  const [removedIds, setRemovedIds] = useState<string[]>([]);
  const [waitingForCode, setWaitingForCode] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now);
  const lock = useRef(false);
  const prompt = useRef(false);

  useEffect(() => {
    let active = true;
    const stops: (() => void)[] = [];
    const failPeople = (error: unknown) => {
      if (active) setPeopleSnapshot({ status: "error", message: connectionErrorMessage(error) });
    };
    const failSlot = (error: unknown) => {
      if (active) setSlotSnapshot({ status: "error", message: connectionErrorMessage(error) });
    };
    try {
      stops.push(watchConnections(user.uid, "family", value => {
        if (active) setPeopleSnapshot({ status: "ready", value: value.filter(c => c.familyUid === user.uid && c.status === "connected") });
      }, failPeople, () => { if (active) setPeopleSnapshot(unverified); }));
    } catch (error) {
      failPeople(error);
    }
    try {
      stops.push(watchConnectionInviteSlot(user.uid, value => {
        if (active) setSlotSnapshot({ status: "ready", value });
      }, failSlot, () => { if (active) setSlotSnapshot(unverified); }));
    } catch (error) {
      failSlot(error);
    }
    const timer = setTimeout(() => {
      if (active) {
        setPeopleSnapshot(old => old.status === "loading" ? unverified : old);
        setSlotSnapshot(old => old.status === "loading" ? unverified : old);
      }
    }, 10000);
    return () => { active = false; clearTimeout(timer); stops.forEach(stop => stop()); };
  }, [user.uid, retry]);

  useEffect(() => {
    if (!inviteOpen) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [inviteOpen]);

  const people = peopleSnapshot.status === "ready" ? peopleSnapshot.value.filter(c => !removedIds.includes(c.id)) : null;
  const person = people?.find(c => c.id === detailId);
  const slot = slotSnapshot.status === "ready" ? slotSnapshot.value : null;
  const awaitingSlot = waitingForCode !== null && (!slot || slot.inviteCode === waitingForCode);
  const invite = invitePresentation(slot?.status ?? null, slot?.createdAt?.toMillis?.() ?? null, now, INVITE_TTL);
  const validInvite = slotSnapshot.status === "ready" && !awaitingSlot && invite.state === "active" && !!slot;

  function reload() {
    if (lock.current) return;
    setPeopleSnapshot(loading);
    setSlotSnapshot(loading);
    setRetry(v => v + 1);
  }
  function openInvite() {
    setNow(Date.now());
    setInviteNotice(null);
    setInviteOpen(true);
  }
  function closeDetail() {
    if (busy) return;
    if (initialId && detailId === initialId && router.canGoBack()) router.back();
    else setDetailId("");
  }
  function openProfile(item: ConnectionRecord, destination: "medication" | "health" | "schedule") {
    if (!people?.some(c => c.id === item.id && c.seniorUid === item.seniorUid) || busy) return;
    const pathname = destination === "medication" ? "/caregiver-medications" : destination === "health" ? "/health" : "/medication-schedule";
    router.push({ pathname, params: { seniorUid: item.seniorUid } });
  }
  async function run(action: Busy, task: () => Promise<void>, modal = false) {
    if (lock.current) return;
    lock.current = true;
    setBusy(action);
    const report = modal ? setInviteNotice : setNotice;
    report(null);
    try { await task(); }
    catch (error) { report({ error: true, text: connectionErrorMessage(error) }); }
    finally { lock.current = false; setBusy(null); }
  }
  function createCode() {
    if (slotSnapshot.status !== "ready" || awaitingSlot || lock.current || busy) return;
    void run("create", async () => {
      const previous = slot?.inviteCode ?? "";
      setWaitingForCode(previous);
      try { await createConnectionInvite(user, profile); }
      catch (error) { setWaitingForCode(null); throw error; }
      setInviteNotice({ error: false, text: slot?.status === "active" ? "Đã tạo mã mới. Mã chưa dùng trước đó đã bị vô hiệu hóa. Hãy gửi mã mới cho người cao tuổi." : "Đã tạo mã. Hãy gửi mã cho người cao tuổi để xác nhận." });
    }, true);
  }
  function shareCode(copy: boolean, pressedAt: number) {
    if (!validInvite || !slot || lock.current || busy) return;
    if (invitePresentation(slot.status, slot.createdAt?.toMillis?.() ?? null, pressedAt, INVITE_TTL).state !== "active") {
      setNow(pressedAt);
      return;
    }
    void run(copy ? "copy" : "share", async () => {
      if (copy) {
        await Clipboard.setStringAsync(slot.inviteCode);
        setInviteNotice({ error: false, text: "Đã sao chép mã kết nối." });
      } else {
        await Share.share({ message: `Mã kết nối MediCare AI: ${slot.inviteCode}. Nhập mã và xác nhận trong ứng dụng trước khi mã hết hạn.` });
      }
    }, true);
  }
  function askDisconnect(item: ConnectionRecord) {
    if (lock.current || prompt.current || busy || !people?.some(c => c.id === item.id)) return;
    prompt.current = true;
    Alert.alert(`Hủy kết nối với ${item.seniorDisplayName}?`,
      "Bạn sẽ mất quyền xem hồ sơ, lịch thuốc, ghi nhận uống thuốc, gửi đề xuất thuốc và xem sức khỏe thông qua kết nối này. Hồ sơ, thuốc và lịch sử của người cao tuổi không bị xóa.", [
        { text: "Giữ kết nối", style: "cancel", onPress: () => { prompt.current = false; } },
        { text: "Hủy kết nối", style: "destructive", onPress: () => {
          prompt.current = false;
          void run("disconnect", async () => {
            await disconnectConnection(user, profile, item.id);
            setRemovedIds(ids => [...ids, item.id]);
            setDetailId("");
            setNotice({ error: false, text: `Đã hủy kết nối với ${item.seniorDisplayName}.` });
          });
        } },
      ], { cancelable: true, onDismiss: () => { prompt.current = false; } });
  }
  const closeInvite = () => { if (!lock.current) setInviteOpen(false); };
  return <SafeAreaView style={s.safe} edges={["top", "bottom"]}>
    <View style={s.shell}>
      <ScrollView key={detailId ? "detail:" + detailId : "list"} style={s.scroll} contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
        {detailId ? <>
          <Pressable accessibilityRole="button" accessibilityLabel="Quay lại danh sách người thân" disabled={!!busy} onPress={closeDetail} style={s.back}>
            <ChevronLeft size={23} color={colors.primaryDark}/><Text style={s.link}>Quay lại</Text>
          </Pressable>
          <Text accessibilityRole="header" style={s.title}>Thông tin người thân</Text>
          {person ? <>
            <View style={s.card}>
              <PersonIdentity person={person}/>
              <Text style={s.muted}>Kết nối từ: {person.connectedAt?.toDate?.().toLocaleDateString("vi-VN") ?? "Đang cập nhật"}</Text>
            </View>
            <Text accessibilityRole="header" style={s.heading}>Chăm sóc sức khỏe</Text>
            <View style={s.card}>
              <DetailAction icon={<CalendarDays size={23} color={colors.primaryDark}/>} label="Lịch uống thuốc" onPress={() => openProfile(person, "schedule")} disabled={!!busy}/>
              <DetailAction icon={<Pill size={23} color={colors.primaryDark}/>} label="Danh sách thuốc" onPress={() => openProfile(person, "medication")} disabled={!!busy}/>
              <DetailAction icon={<HeartPulse size={23} color={colors.primaryDark}/>} label="Theo dõi sức khỏe" onPress={() => openProfile(person, "health")} disabled={!!busy}/>
            </View>
            <View style={s.card}>
              <View style={s.row}><ShieldCheck size={22} color={colors.primaryDark}/><Text style={s.heading}>Quyền hỗ trợ chăm sóc</Text></View>
              <Text style={s.body}>Xem thuốc và sức khỏe, ghi nhận uống thuốc, gửi đề xuất thuốc. Người cao tuổi quyết định thay đổi danh sách thuốc.</Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityState={{disabled: !!busy, busy: busy === "disconnect"}} disabled={!!busy} onPress={() => askDisconnect(person)} style={s.danger}>
              {busy === "disconnect" ? <ActivityIndicator color="#A3342B"/> : <Unlink size={22} color="#A3342B"/>}
              <Text style={s.dangerText}>{busy === "disconnect" ? "Đang hủy kết nối..." : "Hủy kết nối"}</Text>
            </Pressable>
          </> : people === null ? <LoadState snapshot={peopleSnapshot} onRetry={reload}/> : <View style={s.card}><Text style={s.body}>Kết nối này không còn hoạt động hoặc bạn không có quyền truy cập.</Text><Button label="Về danh sách" onPress={() => setDetailId("")}/></View>}
        </> : <>
          <View style={s.intro}><Text accessibilityRole="header" style={s.title}>Người thân</Text><Text style={s.muted}>Quản lý những người bạn đang chăm sóc.</Text></View>
          <View style={s.overview}>
            <View style={s.iconBox}><Users size={25} color={colors.primaryDark}/></View>
            <View style={s.flex}><Text style={s.count}>{people === null ? "—" : people.length}</Text><Text style={s.muted}>Đang kết nối chăm sóc</Text></View>
          </View>
          <Button label="Kết nối người thân" icon={<UserRoundPlus size={23} color={colors.white}/>} onPress={openInvite} disabled={!!busy}/>
          <Text accessibilityRole="header" style={s.heading}>Người tôi chăm sóc</Text>
          {people === null ? <LoadState snapshot={peopleSnapshot} onRetry={reload}/> : people.length === 0 ? <View style={[s.card, s.empty]}>
            <Users size={30} color={colors.primaryDark}/><Text style={s.heading}>Bạn chưa kết nối với người thân nào.</Text>
            <Button label="Kết nối người thân" onPress={openInvite} secondary disabled={!!busy}/>
          </View> : people.map(item => <View key={item.id} style={s.card}>
            <Pressable accessibilityRole="button" accessibilityLabel={`Xem thông tin ${item.seniorDisplayName}`} onPress={() => { setNotice(null); setDetailId(item.id); }} disabled={!!busy} style={s.personAction}>
              <PersonIdentity person={item}/><ChevronRight size={23} color={colors.primaryDark}/>
            </Pressable>
            <View style={s.quickRow}>
              <Button secondary label="Xem thuốc" accessibilityLabel={`Xem thuốc của ${item.seniorDisplayName}`} icon={<Pill size={20} color={colors.primaryDark}/>} onPress={() => openProfile(item, "medication")} disabled={!!busy} flex/>
              <Button secondary label="Sức khỏe" accessibilityLabel={`Xem sức khỏe của ${item.seniorDisplayName}`} icon={<HeartPulse size={20} color={colors.primaryDark}/>} onPress={() => openProfile(item, "health")} disabled={!!busy} flex/>
            </View>
          </View>)}
        </>}
        {busy === "disconnect" && <View style={s.row}><ActivityIndicator color={colors.primary}/><Text style={s.body}>Đang cập nhật kết nối...</Text></View>}
        {notice && <NoticeView notice={notice}/>}
      </ScrollView>
      <CaregiverBottomNav active="people" disabled={!!busy} onActivePress={detailId ? () => { setDetailId(""); if (initialId) router.setParams({connectionId:""}); } : undefined}/>
    </View>
    <Modal visible={inviteOpen} animationType="slide" presentationStyle="fullScreen" onRequestClose={closeInvite}>
      <SafeAreaView style={s.safe} edges={["top", "bottom", "left", "right"]}>
        <ScrollView style={s.scroll} contentContainerStyle={s.content}>
          <View style={s.modalHeader}><View style={s.iconBox}><Link2 size={25} color={colors.primaryDark}/></View><Text accessibilityRole="header" style={[s.title, s.flex]}>Kết nối người thân</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Đóng" disabled={!!busy} onPress={closeInvite} style={s.close}><X size={25} color={colors.primaryDark}/></Pressable>
          </View>
          <View style={s.card}>
            <Text style={s.heading}>Cách kết nối</Text>
            <Text style={s.body}>1. Tạo mã kết nối.</Text><Text style={s.body}>2. Gửi mã cho người cao tuổi.</Text><Text style={s.body}>3. Người cao tuổi nhập mã và xác nhận.</Text>
            <Text style={s.muted}>Mỗi mã có 8 ký tự, hiệu lực 15 phút, chỉ dùng một lần. Tạo mã mới vô hiệu hóa mã chưa dùng trước đó.</Text>
          </View>
          {slotSnapshot.status !== "ready" ? <LoadState snapshot={slotSnapshot} onRetry={reload}/> : awaitingSlot ? <View style={s.card}>
            <Text style={s.body}>Đang xác minh mã mới từ máy chủ.</Text>
            <Button secondary label="Tải lại trạng thái mã" onPress={reload} disabled={!!busy}/>
          </View> : validInvite && slot ? <View style={[s.card,s.inviteCard]}>
            <Text style={s.connected}>Đang chờ xác nhận</Text>
            <Text selectable style={s.code}>{slot.inviteCode}</Text>
            <Text style={s.heading}>Còn {formatRemaining(invite.remainingMs)}</Text>
            <Text style={s.muted}>Hết hạn lúc {new Date(slot.createdAt.toMillis() + INVITE_TTL).toLocaleTimeString("vi-VN", {hour:"2-digit",minute:"2-digit"})}</Text>
            <View style={s.quickRow}>
              <Button secondary label={busy === "copy" ? "Đang sao chép..." : "Sao chép mã"} icon={<Copy size={20} color={colors.primaryDark}/>} onPressTime={pressedAt => shareCode(true, pressedAt)} disabled={!!busy} flex/>
              <Button secondary label="Chia sẻ mã" icon={<Share2 size={20} color={colors.primaryDark}/>} onPressTime={pressedAt => shareCode(false, pressedAt)} disabled={!!busy} flex/>
            </View>
          </View> : <View style={s.card}><Text style={s.body}>{invite.state === "expired" ? "Mã đã hết hạn. Hãy tạo mã mới để tiếp tục." : invite.state === "used" ? "Mã đã được sử dụng để xác nhận kết nối." : invite.state === "revoked" ? "Mã đã bị vô hiệu hóa." : invite.state === "unknown" ? "Chưa xác định được thời hạn mã. Hãy tải lại trạng thái." : "Bạn chưa tạo mã kết nối."}</Text>
            {invite.state === "unknown" && <Button secondary label="Tải lại trạng thái mã" onPress={reload} disabled={!!busy}/>}</View>}
          <Button label={busy === "create" ? "Đang tạo mã..." : slot ? "Tạo mã mới" : "Tạo mã kết nối"} onPress={createCode} disabled={!!busy || slotSnapshot.status !== "ready" || awaitingSlot} loading={busy === "create"}/>
          {inviteNotice && <NoticeView notice={inviteNotice}/>}
          <Button secondary label="Đóng" onPress={closeInvite} disabled={!!busy}/>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  </SafeAreaView>;
}

function PersonIdentity({person}: {person: ConnectionRecord}) {
  const name = person.seniorDisplayName.trim() || "Người cao tuổi";
  return <View style={[s.row, s.flex]}><View style={s.avatar}><Text style={s.avatarText}>{name.charAt(0).toUpperCase()}</Text></View><View style={s.flex}><Text style={s.name}>{name}</Text><View style={s.row}><View style={s.dot}/><Text style={s.connected}>Đã kết nối</Text></View></View></View>;
}
function Button({label, onPress, onPressTime, icon, disabled = false, secondary = false, flex = false, loading: spinning = false, accessibilityLabel}: {
  label: string;
  icon?: ReactNode;
  disabled?: boolean;
  secondary?: boolean;
  flex?: boolean;
  loading?: boolean;
  accessibilityLabel?: string;
} & (
  | { onPress: () => void; onPressTime?: never }
  | { onPress?: never; onPressTime: (pressedAt: number) => void }
)) {
  return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label} accessibilityState={{disabled, busy: spinning}} disabled={disabled} onPress={onPressTime ? () => onPressTime(Date.now()) : onPress} style={({pressed}) => [s.button, secondary && s.secondary, flex && s.buttonFlex, disabled && s.disabled, spinning && s.spinning, pressed && s.pressed]}>
    {spinning ? <ActivityIndicator color={colors.white}/> : icon}<Text style={[s.buttonText, secondary && s.link, disabled && !spinning && s.disabledText]}>{label}</Text>
  </Pressable>;
}
function DetailAction({icon,label,onPress,disabled}: {icon:ReactNode;label:string;onPress:()=>void;disabled:boolean}) {
  return <Pressable accessibilityRole="button" onPress={onPress} disabled={disabled} style={s.detailAction}>{icon}<Text style={[s.name,s.flex]}>{label}</Text><ChevronRight size={21} color={colors.primaryDark}/></Pressable>;
}
function LoadState({snapshot,onRetry}: {snapshot: Snapshot<unknown>;onRetry:()=>void}) {
  if (snapshot.status === "ready") return null;
  return <View style={s.card}>{snapshot.status === "loading" && <ActivityIndicator color={colors.primary}/>}<Text style={s.body}>{snapshot.message}</Text>{snapshot.status !== "loading" && <Button secondary label="Thử tải lại" onPress={onRetry}/>}</View>;
}
function NoticeView({notice}: {notice: Notice}) {
  return <View style={[s.notice,notice.error && s.errorNotice]}><Text accessibilityLiveRegion="polite" style={[s.body,notice.error && s.dangerText]}>{notice.text}</Text></View>;
}
function formatRemaining(ms: number) { const n = Math.ceil(ms / 1000); return `${Math.floor(n/60)}:${String(n%60).padStart(2,"0")}`; }
const s = StyleSheet.create({
  safe:{flex:1,backgroundColor:colors.background},shell:{flex:1},scroll:{flex:1},content:{width:"100%",maxWidth:620,alignSelf:"center",padding:16,paddingBottom:24,gap:14},
  intro:{gap:5},title:{color:colors.text,fontSize:26,lineHeight:34,fontWeight:"800"},heading:{color:colors.text,fontSize:18,lineHeight:25,fontWeight:"800",flexShrink:1},
  muted:{color:colors.muted,fontSize:15,lineHeight:22},body:{color:colors.text,fontSize:16,lineHeight:24},flex:{flex:1,minWidth:0,gap:4},row:{flexDirection:"row",alignItems:"center",gap:9},
  overview:{flexDirection:"row",alignItems:"center",gap:13,backgroundColor:colors.soft,padding:14,borderRadius:16},iconBox:{width:48,height:48,borderRadius:14,backgroundColor:colors.soft,alignItems:"center",justifyContent:"center"},count:{fontSize:25,lineHeight:32,fontWeight:"800",color:colors.primaryDark},
  card:{backgroundColor:colors.surface,borderColor:colors.border,borderWidth:1,borderRadius:16,padding:14,gap:12},personAction:{flexDirection:"row",alignItems:"center",gap:10,minHeight:52},
  avatar:{width:48,height:48,borderRadius:15,backgroundColor:colors.soft,alignItems:"center",justifyContent:"center"},avatarText:{fontSize:22,fontWeight:"800",color:colors.primaryDark},name:{fontSize:18,lineHeight:25,fontWeight:"800",color:colors.text},
  dot:{width:8,height:8,borderRadius:4,backgroundColor:"#16834A"},connected:{fontSize:14,lineHeight:20,fontWeight:"700",color:"#176B3A",flexShrink:1},
  quickRow:{flexDirection:"row",flexWrap:"wrap",gap:9},button:{minHeight:52,borderRadius:13,backgroundColor:colors.primaryDark,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:8,paddingHorizontal:12,paddingVertical:11},buttonFlex:{flexGrow:1,flexBasis:125},secondary:{backgroundColor:colors.soft,borderWidth:1,borderColor:colors.border},buttonText:{fontSize:16,lineHeight:23,fontWeight:"800",color:colors.white,textAlign:"center",flexShrink:1},link:{color:colors.primaryDark,fontSize:16,lineHeight:23,fontWeight:"800"},disabled:{backgroundColor:"#E7ECEE",borderColor:colors.border},disabledText:{color:"#52656B"},spinning:{backgroundColor:colors.primaryDark},pressed:{opacity:0.8},
  empty:{alignItems:"center"},back:{alignSelf:"flex-start",minHeight:48,flexDirection:"row",alignItems:"center",gap:4},detailAction:{minHeight:52,flexDirection:"row",alignItems:"center",gap:10,paddingVertical:8},danger:{minHeight:52,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:9,borderWidth:1,borderColor:"#E8C9C6",backgroundColor:"#FFF0EF",borderRadius:13,padding:12},dangerText:{color:"#A3342B",fontSize:16,lineHeight:23,fontWeight:"800",flexShrink:1},
  modalHeader:{flexDirection:"row",alignItems:"center",gap:10},close:{width:48,minHeight:48,alignItems:"center",justifyContent:"center",borderRadius:13,backgroundColor:colors.soft},inviteCard:{backgroundColor:colors.soft},code:{fontSize:32,lineHeight:43,fontWeight:"900",letterSpacing:3,color:colors.text,textAlign:"center"},notice:{padding:12,borderRadius:12,backgroundColor:colors.soft},errorNotice:{backgroundColor:"#FFF0EF"},
});
