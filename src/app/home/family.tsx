import { useRouter } from "expo-router";
import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { CheckCircle2, ChevronRight, Clock3, HeartPulse, Pill, Sparkles, UserRound, Users } from "lucide-react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuth } from "@/features/auth/AuthProvider";
import { colors } from "@/theme";
import CaregiverBottomNav from "@/features/dashboard/CaregiverBottomNav";
import { useCaregiverDashboardData } from "@/features/dashboard/useCaregiverDashboardData";
import type { ConnectionRecord } from "@/features/connection/connection";

export default function FamilyHomeScreen() {
  const router = useRouter();
  const { user, profile } = useAuth();
  const data = useCaregiverDashboardData(profile?.role === "family" ? user?.uid ?? "" : "");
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
        <ScrollView style={s.scroll} contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
          <View style={s.header}>
            <View style={s.brandMark}><Text style={s.brandSymbol}>✚</Text></View>
            <Text style={s.brandName}>MediCare AI</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Mở tài khoản và hồ sơ cá nhân"
              onPress={() => router.push("/profile")} style={({pressed}) => [s.account, pressed && s.pressed]}>
              <UserRound size={18} color={colors.primaryDark} />
              <Text style={s.accountText}>Tài khoản</Text>
            </Pressable>
          </View>

          <View style={s.greeting}>
            <Text style={s.greetingTitle}>Xin chào, {profile.fullName.trim() || "bạn"}!</Text>
            <Text style={s.greetingDescription}>Cùng quan tâm và chăm sóc sức khỏe người thân.</Text>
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
