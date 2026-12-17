import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { Pill, Clock, CalendarCheck, Image as ImageIcon, History, ChevronDown, ChevronRight, Pencil, Pause, Play, Trash2, Activity } from "lucide-react-native";
import { colors } from "@/theme";
import { MEDICATION_FORMS } from "./validation";
import type { MedicationRecord, MedicationNotificationRecord, MedicationIntakeLogRecord } from "./medication";

type Props = {
  item: MedicationRecord;
  busy: boolean;
  notifications: MedicationNotificationRecord[] | null;
  notificationError: string;
  intakeLogs: MedicationIntakeLogRecord[] | null;
  intakeError: string;
  prescriptionError: string;
  prescriptionsLoading: boolean;
  imageBusy: boolean;
  onOpenPrescription?: () => void;
  onOpenMedicationImage?: () => void;
  onSchedule: () => void;
  onEdit: () => void;
  onStop: () => void;
  onReactivate: () => void;
  onDelete: () => void;
};
const timeLabel = (value: Date | undefined) => value?.toLocaleString("vi-VN", {timeZone:"Asia/Ho_Chi_Minh"}) ?? "Đang cập nhật";
const dateLabel = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) ? value.split("-").reverse().join("/") : value;

type Tone = "primary" | "edit" | "stop" | "delete" | "link";
const tones = {
  primary: {bg:colors.primaryDark,fg:colors.white,border:colors.primaryDark},
  edit: {bg:colors.soft,fg:colors.primaryDark,border:colors.border},
  stop: {bg:"#FFF3DE",fg:"#83520E",border:"#F1D5A4"},
  delete: {bg:"#FFF0F0",fg:"#A52822",border:"#F3C9C7"},
  link: {bg:colors.surface,fg:colors.primaryDark,border:colors.border},
};
function Action({label,icon:Icon,onPress,tone="link",disabled=false,loading=false,expanded,arrow=false}:{label:string;icon:typeof Pill;onPress:()=>void;tone?:Tone;disabled?:boolean;loading?:boolean;expanded?:boolean;arrow?:boolean}) {
  const c=tones[tone];
  return <Pressable accessibilityRole="button" accessibilityState={{disabled:disabled||loading,expanded}} disabled={disabled||loading} onPress={onPress} style={({pressed})=>[s.action,{backgroundColor:c.bg,borderColor:c.border},(disabled||loading)&&s.disabled,pressed&&s.pressed]}>
    {loading?<ActivityIndicator color={c.fg}/>:<Icon size={21} color={c.fg} strokeWidth={2}/>}
    <Text style={[s.actionText,{color:c.fg}]}>{label}</Text>
    {arrow && (expanded?<ChevronDown size={21} color={c.fg}/>:<ChevronRight size={21} color={c.fg}/>) }
  </Pressable>;
}
function Fact({label,value}:{label:string;value:string}) {
  return <View style={s.fact}><Text style={s.label}>{label}</Text><Text style={s.copy}>{value}</Text></View>;
}
export default function SeniorMedicationDetail({item,busy,notifications,notificationError,intakeLogs,intakeError,prescriptionError,prescriptionsLoading,imageBusy,onOpenPrescription,onOpenMedicationImage,onSchedule,onEdit,onStop,onReactivate,onDelete}:Props) {
  const [expanded,setExpanded]=useState<"status"|"intake"|null>(null);
  const events=notifications?.filter(event=>event.medicationId===item.id&&(event.eventType==="medication_stopped"||event.eventType==="medication_reactivated"));
  const logs=intakeLogs?.filter(log=>log.medicationId===item.id);
  const active=item.status==="active";
  const form=MEDICATION_FORMS.find(f=>f.value===item.dosageForm)?.label;
  return <View style={s.page}>
    <View style={s.card}>
      <View style={s.overview}>
        <View style={s.iconBox}><Pill size={27} color={colors.primary} strokeWidth={2}/></View>
        <View style={s.nameGroup}>
          <Text accessibilityRole="header" style={s.name}>{item.name}</Text>
          {!!item.strengthText && <Text style={s.strength}>{item.strengthText}</Text>}
          <View style={[s.status,active?s.active:s.inactive]}><Text style={[s.statusText,{color:active?colors.primaryDark:colors.muted}]}>{active?"Đang dùng":"Đã ngừng"}</Text></View>
        </View>
      </View>
    </View>
    <View style={s.card}>
      <Text accessibilityRole="header" style={s.heading}>Liều dùng và lịch uống</Text>
      <View style={s.metrics}>
        <View style={s.metric}><Text style={s.label}>Liều mỗi lần</Text><Text style={s.value}>{[item.dosage,item.dosageUnit].filter(Boolean).join(" ") || "Chưa thiết lập"}</Text></View>
        <View style={s.metric}><Text style={s.label}>Số lần sử dụng</Text><Text style={s.value}>{item.frequency} lần/ngày</Text></View>
      </View>
      <View style={s.fact}>
        <View style={s.row}><Clock size={21} color={colors.primary}/><Text style={s.label}>Giờ uống</Text></View>
        {item.intakeTimes.length ? <View style={s.times}>{item.intakeTimes.map((time,i)=><View key={i} style={s.time}><Text style={s.timeText}>{time}</Text></View>)}</View> : <Text style={s.copy}>Chưa thiết lập</Text>}
      </View>
      {!!form && <Fact label="Dạng thuốc" value={form}/>}
      {!!item.startDate && <Fact label="Ngày bắt đầu" value={dateLabel(item.startDate)}/>}
      {!!item.endDate && <Fact label="Ngày kết thúc" value={dateLabel(item.endDate)}/>}
      {!!item.directionsText && <Fact label="Hướng dẫn sử dụng" value={item.directionsText}/>}
      {!!item.notes && <Fact label="Ghi chú" value={item.notes}/>}
    </View>
    {active && <Action label="Xác nhận theo lịch" icon={CalendarCheck} tone="primary" disabled={busy} onPress={onSchedule}/>}
    <View style={s.section}>
      <Text accessibilityRole="header" style={s.heading}>Lịch sử và đơn thuốc</Text>
      {!!prescriptionError && <Text style={s.error}>{prescriptionError}</Text>}
      {prescriptionsLoading && !prescriptionError && <Text style={s.muted}>Đang tải liên kết đơn thuốc...</Text>}
      {onOpenPrescription && <Action label="Ảnh đơn thuốc gốc" icon={ImageIcon} disabled={busy} loading={imageBusy} onPress={onOpenPrescription} arrow/>}
      {onOpenMedicationImage && <Action label="Ảnh nhận diện thuốc" icon={ImageIcon} disabled={busy} loading={imageBusy} onPress={onOpenMedicationImage} arrow/>}
      <Action label="Lịch sử trạng thái" icon={Activity} expanded={expanded==="status"} onPress={()=>setExpanded(v=>v==="status"?null:"status")} arrow/>
      {expanded==="status" && <View style={s.card}>
        <Text style={s.muted}>Trong 100 thông báo gần nhất của hồ sơ này.</Text>
        {notificationError ? <Text style={s.error}>{notificationError}</Text> : !events ? <ActivityIndicator color={colors.primary}/> : !events.length ? <Text style={s.copy}>Chưa có thay đổi trạng thái gần đây.</Text> : events.map(event=><View key={event.id} style={s.entry}><Text style={s.entryTitle}>{event.eventType==="medication_stopped"?"Đã ngừng":"Đã sử dụng lại"}</Text><Text style={s.copy}>{timeLabel(event.createdAt?.toDate())}</Text>{!!event.actorName&&<Text style={s.muted}>{event.actorName}</Text>}</View>)}
      </View>}
      <Action label="Lịch sử uống thuốc" icon={History} expanded={expanded==="intake"} onPress={()=>setExpanded(v=>v==="intake"?null:"intake")} arrow/>
      {expanded==="intake" && <View style={s.card}>
        <Text style={s.muted}>Trong 30 bản ghi gần nhất của hồ sơ này. Nhật ký do người dùng ghi nhận, không phải xác minh y tế độc lập.</Text>
        {intakeError ? <Text style={s.error}>{intakeError}</Text> : !logs ? <ActivityIndicator color={colors.primary}/> : !logs.length ? <Text style={s.copy}>Chưa tìm thấy ghi nhận uống thuốc gần đây.</Text> : logs.map(log=><View key={log.id} style={s.entry}><Text style={s.entryTitle}>{log.medicationName}</Text><Text style={s.copy}>{timeLabel(log.takenAt?.toDate())}</Text><Text style={s.muted}>{log.recordedByRole==="caregiver"?"Người chăm sóc":"Người cao tuổi"}</Text>{!!log.scheduledTime&&<Text style={s.copy}>Liều theo lịch: {log.scheduledDate?dateLabel(log.scheduledDate)+" ":""}{log.scheduledTime}{log.dosage?" · "+log.dosage+" "+(log.dosageUnit??""):""}</Text>}{!!log.note&&<Text style={s.copy}>{log.note}</Text>}</View>)}
      </View>}
    </View>
    <View style={s.section}>
      <Text accessibilityRole="header" style={s.heading}>Quản lý thuốc</Text>
      <Action label="Chỉnh sửa thuốc" icon={Pencil} tone="edit" disabled={busy} onPress={onEdit}/>
      {active?<Action label="Ngừng dùng" icon={Pause} tone="stop" disabled={busy} onPress={onStop}/>:<Action label="Sử dụng lại" icon={Play} tone="primary" disabled={busy} onPress={onReactivate}/>}
      <Action label="Xóa thuốc" icon={Trash2} tone="delete" disabled={busy} onPress={onDelete}/>
    </View>
  </View>;
}
const s=StyleSheet.create({
  page:{gap:16},card:{backgroundColor:colors.surface,borderWidth:1,borderColor:colors.border,borderRadius:16,padding:16,gap:13},
  overview:{flexDirection:"row",alignItems:"flex-start",gap:12},iconBox:{width:50,height:50,borderRadius:15,backgroundColor:colors.soft,alignItems:"center",justifyContent:"center"},nameGroup:{flex:1,minWidth:0,gap:5},name:{fontSize:24,fontWeight:"800",color:colors.text},strength:{fontSize:17,color:colors.muted},
  status:{alignSelf:"flex-start",paddingHorizontal:12,paddingVertical:6,borderRadius:10,maxWidth:"100%"},active:{backgroundColor:colors.soft},inactive:{backgroundColor:"#F0F3F5"},statusText:{fontSize:14,fontWeight:"700"},
  heading:{fontSize:19,fontWeight:"800",color:colors.text},metrics:{flexDirection:"row",flexWrap:"wrap",gap:10},metric:{flexGrow:1,flexBasis:125,minWidth:0,backgroundColor:colors.background,borderRadius:12,padding:12,gap:5},label:{fontSize:15,fontWeight:"600",color:colors.muted},value:{fontSize:19,fontWeight:"800",color:colors.text},fact:{gap:4},copy:{fontSize:16,color:colors.text},row:{flexDirection:"row",alignItems:"center",gap:8},times:{flexDirection:"row",flexWrap:"wrap",gap:8,marginTop:4},time:{borderRadius:10,backgroundColor:colors.soft,paddingHorizontal:12,paddingVertical:8},timeText:{fontSize:18,fontWeight:"800",color:colors.primaryDark},
  section:{gap:10},action:{minHeight:54,borderRadius:13,borderWidth:1,flexDirection:"row",alignItems:"center",gap:10,paddingHorizontal:14,paddingVertical:13},actionText:{flex:1,minWidth:0,fontSize:16,fontWeight:"700"},disabled:{opacity:0.55},pressed:{opacity:0.78},entry:{borderTopWidth:1,borderColor:colors.border,paddingTop:10,gap:4},entryTitle:{fontSize:16,fontWeight:"800",color:colors.text},muted:{fontSize:14,color:colors.muted},error:{fontSize:14,color:"#A52822"},
});
