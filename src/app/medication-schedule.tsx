import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import {ActivityIndicator,Alert,Image,Pressable,ScrollView,StyleSheet,Switch,Text,View} from "react-native";
import {SafeAreaView} from "react-native-safe-area-context";
import {AlertCircle,Bell,CalendarDays,CheckCircle2,Info,LockKeyhole,Pill,ShieldCheck} from "lucide-react-native";
import {useFocusEffect,useLocalSearchParams,useRouter} from "expo-router";
import * as Speech from "expo-speech";
import type {User} from "firebase/auth";
import {useAuth} from "@/features/auth/AuthProvider";
import type {Profile} from "@/features/profile/profile";
import {watchConnections,type ConnectionRecord} from "@/features/connection/connection";
import {parseRequestedUid,selectRequestedConnection} from "@/features/connection/caregiverSelection";
import {colors} from "@/theme";
import CaregiverBottomNav from "@/features/dashboard/CaregiverBottomNav";
import {Calendar} from "@/features/medication/MedicationPanel";
import {confirmScheduledDose,type MedicationIntakeLogRecord} from "@/features/medication/medication";
import {buildDoses,doseStatus,shiftDate,spokenSchedule,validDate,vietnamDate,type Dose} from "@/features/medication/schedule";
import {useClock,useScheduleData} from "@/features/medication/useScheduleData";
import {useReminderSettings} from "@/features/medication/ReminderProvider";
import {loadPrescriptionImage,watchPrescriptions,type PrescriptionRecord} from "@/features/medication/prescriptions";
const dateLabel=(date:string)=>date.split("-").reverse().join("/");
function MedicationPhoto({uri}:{uri:string|null}){
  return uri
    ? <Image accessibilityLabel="Ảnh nhận diện thuốc" source={{uri}} style={s.medicationPhoto} resizeMode="contain"/>
    : <View style={s.medicationIcon} accessible={false}><Pill size={26} strokeWidth={2.1} color={colors.primaryDark}/></View>;
}
function recorder(log:MedicationIntakeLogRecord,profile:Profile,uid:string,name:string){
  const actor=log.recordedByUid===profile.uid?"Bạn":log.recordedByUid===uid?name:log.recordedByRole==="caregiver"?"Người chăm sóc ("+log.recordedByUid.slice(0,6)+")":"Người cao tuổi";
  return actor+" · "+(log.takenAt?.toDate().toLocaleString("vi-VN",{timeZone:"Asia/Ho_Chi_Minh"})??"Đang cập nhật");
}
function Action({label,onPress,primary=false,disabled=false}:{label:string;onPress:()=>void;primary?:boolean;disabled?:boolean}){
  return <Pressable accessibilityRole="button" accessibilityState={{disabled}} disabled={disabled} onPress={onPress}
    style={[s.button,primary&&s.primary,disabled&&s.disabled]}><Text style={[s.buttonText,primary&&s.primaryText]}>{label}</Text></Pressable>;
}
export default function MedicationScheduleScreen(){
  const router=useRouter(),{user,profile}=useAuth();
  const params=useLocalSearchParams<{seniorUid?:string|string[]}>();
  const requestedUid=profile?.role==="family"?parseRequestedUid(params.seniorUid):"";
  if(!user||!profile)return null;
  return <SafeAreaView style={s.safe} edges={["top","bottom"]}>
    <View style={s.screenShell}>
      <View style={s.mainContent}>
        <View style={s.header}><Action label="‹  Quay lại" onPress={()=>{if(router.canGoBack())router.back();else router.replace(profile.role==="senior"?"/home/senior":"/home/family");}}/><Text style={s.headerTitle}>Lịch uống thuốc</Text></View>
        <Owner key={user.uid+":"+requestedUid} user={user} profile={profile} requestedUid={requestedUid}/>
      </View>
      {profile.role === "family" && <CaregiverBottomNav active="medication" subpage/>}
    </View>
  </SafeAreaView>;
}
function Owner({user,profile,requestedUid}:{user:User;profile:Profile;requestedUid:string}){
  const family=profile.role==="family";
  const [connections,setConnections]=useState<ConnectionRecord[]|null>(null);
  const [error,setError]=useState(false),[retry,setRetry]=useState(0),[chosen,setChosen]=useState(requestedUid),[picker,setPicker]=useState(false);
  useEffect(()=>{
    if(!family)return;
    let active=true;
    const stop=watchConnections(user.uid,"family",items=>{if(active){setConnections(items);setError(false);}},()=>{if(active){setConnections(null);setError(true);}},requestedUid?()=>{if(active){setConnections(null);setError(true);}}:undefined);
    return()=>{active=false;stop();};
  },[family,user.uid,retry,requestedUid]);
  const selected=requestedUid?selectRequestedConnection(connections,user.uid,requestedUid):connections?.find(item=>item.seniorUid===chosen)??connections?.[0];
  const uid=family?selected?.seniorUid??"":user.uid;
  const name=family?selected?.seniorDisplayName??"":profile.fullName;
  return <ScrollView style={s.ownerScroll} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
    {family&&<View style={s.card}>
      <Text style={s.muted}>Hồ sơ đang theo dõi</Text><Text style={s.title}>{name||"Chưa chọn người thân"}</Text>
      {!requestedUid&&connections&&connections.length>1&&<Action label={picker?"Đóng danh sách":"Đổi người thân"} onPress={()=>setPicker(v=>!v)}/>}
      {!requestedUid&&picker&&connections?.map(item=><Action key={item.id} label={(uid===item.seniorUid?"✓  ":"")+item.seniorDisplayName} onPress={()=>{setChosen(item.seniorUid);setPicker(false);}}/>)}
      {!connections&&!error&&<ActivityIndicator color={colors.primary}/>}
      {error&&<><Text style={s.error}>Không thể tải kết nối.</Text><Action label="Thử lại" onPress={()=>setRetry(v=>v+1)}/></>}
      {connections?.length===0&&<Text style={s.muted}>Hãy kết nối người cao tuổi trước khi theo dõi lịch.</Text>}
      {!!requestedUid&&connections!==null&&!selected&&<Text style={s.error}>Hồ sơ này không còn kết nối hoặc bạn không có quyền truy cập.</Text>}
    </View>}
    {!!uid&&<Content key={uid+":"+(selected?.id??"self")} user={user} profile={profile} uid={uid} name={name}/>}
  </ScrollView>;
}
function Content({user,profile,uid,name}:{user:User;profile:Profile;uid:string;name:string}){
  const now=useClock(),today=vietnamDate(now),family=profile.role==="family";
  const [date,setDate]=useState(today),[calendar,setCalendar]=useState(false),[retry,setRetry]=useState(0),[busy,setBusy]=useState(false),[speaking,setSpeaking]=useState(false),[expanded,setExpanded]=useState<string|null>(null);
  const actionLock=useRef(false),speechVersion=useRef(0),mounted=useRef(true);
  const {medications,logs,incomplete,medicationError,logError}=useScheduleData(uid,date,retry);
  const [prescriptionRecords,setPrescriptionRecords]=useState<PrescriptionRecord[]|null>(null);
  const [medicationPhotoUris,setMedicationPhotoUris]=useState<Record<string,string>>({});
  useEffect(()=>{
    let active=true;
    const stop=watchPrescriptions(uid,items=>{if(active)setPrescriptionRecords(items);},()=>{if(active)setPrescriptionRecords(null);});
    return()=>{active=false;stop();};
  },[uid]);
  useEffect(()=>{
    if(!prescriptionRecords||!medications){setMedicationPhotoUris({});return;}
    let active=true;
    const imageIds=Array.from(new Set(medications.map(item=>item.imageId).filter((id):id is string=>typeof id==="string"&&!!id)));
    void Promise.all(imageIds.map(async id=>{
      const record=prescriptionRecords.find(item=>item.id===id&&item.imageKind==="medication");
      if(!record)return null;
      try{return [id,await loadPrescriptionImage(user,profile,uid,record)] as const;}catch{return null;}
    })).then(entries=>{
      if(active)setMedicationPhotoUris(Object.fromEntries(entries.filter((entry):entry is readonly [string,string]=>entry!==null)));
    });
    return()=>{active=false;};
  },[prescriptionRecords,medications,user,profile,uid]);
  const reminders=useReminderSettings();
  const past=date<today;
  const doses=useMemo(()=>past?[]:buildDoses(medications??[],date),[past,medications,date]);
  const confirmed=useMemo(()=>new Map((logs??[]).filter(l=>l.scheduledDate===date).map(l=>[l.id,l])),[logs,date]);
  const count=doses.filter(d=>confirmed.has(d.id)).length;
  const overdue=doses.filter(d=>!confirmed.has(d.id)&&doseStatus(d,false,now)==="Quá giờ — chưa xác nhận").length;
  const dueNow=doses.filter(d=>!confirmed.has(d.id)&&doseStatus(d,false,now)==="Đến giờ uống").length;
  const ready=logs!==null&&(past||medications!==null);
  const history=(logs??[]).filter(log=>past||!doses.some(d=>d.id===log.id));
  const reminderNeedsAttention=/^(Thiết bị chưa|Chưa đồng bộ|Không thể|Không đọc)/.test(reminders.message);
  const stopSpeech=useCallback(()=>{speechVersion.current++;void Speech.stop().catch(()=>{});setSpeaking(false);},[]);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;void Speech.stop().catch(()=>{});};},[]);
  useFocusEffect(useCallback(()=>()=>{stopSpeech();},[stopSpeech]));
  function chooseDate(value:string){if(validDate(value)){stopSpeech();setDate(value);setExpanded(null);setCalendar(false);}}
  async function speak(){
    if(!ready||date!==today||family)return;
    if(speaking){stopSpeech();return;}
    const ticket=++speechVersion.current;setSpeaking(true);
    try{
      await Speech.stop();
      const voices=await Speech.getAvailableVoicesAsync();
      if(ticket!==speechVersion.current||!mounted.current)return;
      const voice=voices.find(v=>v.language.toLowerCase().startsWith("vi"));
      if(!voice){setSpeaking(false);Alert.alert("Giọng nói tiếng Việt","Thiết bị chưa có giọng tiếng Việt. Kiểm tra cài đặt giọng nói trên iPhone.");return;}
      const finish=()=>{if(mounted.current&&ticket===speechVersion.current)setSpeaking(false);};
      const text=spokenSchedule(date,doses,new Set(confirmed.keys()));
      const chunks=text.match(/.{1,1400}(?:\s|$)|\S+/g)??[text];
      const next=(index:number)=>{
        if(!mounted.current||ticket!==speechVersion.current)return;
        if(index>=chunks.length){finish();return;}
        Speech.speak(chunks[index],{language:"vi-VN",voice:voice.identifier,rate:0.87,onDone:()=>next(index+1),onStopped:finish,onError:()=>{finish();if(mounted.current&&ticket===speechVersion.current)Alert.alert("Giọng nói","Kiểm tra âm lượng và chế độ im lặng.");}});
      };next(0);
    }catch{if(ticket===speechVersion.current&&mounted.current){setSpeaking(false);Alert.alert("Giọng nói","Không thể đọc lịch trên thiết bị này.");}}
  }
  function snooze(dose:Dose){
    if(actionLock.current||!reminders.enabled)return;
    actionLock.current=true;setBusy(true);
    void reminders.snoozeDose(dose).then(()=>{
      if(mounted.current)Alert.alert("Đã hoãn nhắc thuốc","Ứng dụng sẽ nhắc lại sau 10 phút nếu còn trong khung giờ 60 phút. Thuốc chưa được xác nhận đã uống.");
    }).catch(()=>{
      if(mounted.current)Alert.alert("Không thể hoãn","Vui lòng tải lại lịch hoặc kiểm tra cài đặt nhắc nhở.");
    }).finally(()=>{actionLock.current=false;if(mounted.current)setBusy(false);});
  }
  function confirm(dose:Dose){
    if(!ready||date!==today||confirmed.has(dose.id)||actionLock.current)return;
    Alert.alert("Xác nhận liều "+dose.time+"?",name+" · "+dose.medication.name+". Chỉ xác nhận khi thuốc thực tế đã được uống.",[
      {text:"Để sau",style:"cancel"},
      {text:"Đã uống",onPress:()=>{
        if(actionLock.current||!mounted.current)return;
        actionLock.current=true;setBusy(true);
        void confirmScheduledDose(user,profile,uid,dose).then(result=>{
          if(mounted.current)Alert.alert("Lịch uống thuốc",result==="created"?"Đã ghi nhận liều thuốc.":"Liều này đã được ghi nhận trước đó.");
        }).catch(error=>{
          if(!mounted.current)return;
          const code=error instanceof Error?error.message:"";
          Alert.alert("Không thể xác nhận",code==="dose-changed"?"Thông tin thuốc đã thay đổi. Hãy tải lại lịch.":code==="dose-date"?"Chỉ xác nhận liều trong ngày hiện tại.":"Kiểm tra mạng, quyền truy cập và Firestore Rules Phase 05.");
        }).finally(()=>{actionLock.current=false;if(mounted.current)setBusy(false);});
      }}
    ]);
  }
  return <>
    <View style={s.card}>
      <Text style={s.muted}>{family?"Lịch của "+name:"Lịch của bạn"} · Giờ Việt Nam</Text>
      <View style={s.dateRow}><Action label="‹" disabled={date==="2000-01-01"} onPress={()=>chooseDate(shiftDate(date,-1))}/><View style={s.center}><Text style={s.title}>{date===today?"Hôm nay":past?"Lịch sử":"Lịch dự kiến"}</Text><Text style={s.muted}>{dateLabel(date)}</Text></View><Action label="›" disabled={date==="2099-12-31"} onPress={()=>chooseDate(shiftDate(date,1))}/></View>
      <View style={s.row}><View style={s.flex}><Action label="Chọn ngày" onPress={()=>setCalendar(v=>!v)}/></View><View style={s.flex}><Action label="Hôm nay" onPress={()=>chooseDate(today)}/></View></View>
      {calendar&&<Calendar value={date} onSelect={chooseDate} allowClear={false}/>}
    </View>
    {!ready&&(medicationError||logError)?<View style={s.card}><Text style={s.error}>Chưa tải được dữ liệu từ máy chủ. Không hiển thị trạng thái chưa xác minh.</Text><Action label="Thử lại" onPress={()=>setRetry(v=>v+1)}/></View>:!ready?<View style={s.card}><ActivityIndicator color={colors.primary}/><Text style={s.muted}>Đang tải lịch...</Text></View>:<>
      {past?<View style={s.card}><Text style={s.title}>Nhật ký thực tế · {logs?.length??0} bản ghi</Text><Text style={s.muted}>Không tái tạo lịch cũ từ thuốc hiện tại; chưa thể tính số liều thiếu trong quá khứ.</Text></View>:<>
        <View style={[s.card,s.stats]}>{[[doses.length,"Tổng liều"],[count,"Đã uống"],[overdue,"Quá giờ chưa xác nhận"]].map(([n,label])=><View key={label} style={s.metric}><Text style={s.number}>{n}</Text><Text style={s.metricLabel}>{label}</Text></View>)}</View>
        {!family&&date===today&&dueNow>0&&<View style={s.dueWarning}>
          <Text style={s.dueTitle}>Có {dueNow} liều thuốc đến giờ nhưng chưa xác nhận</Text>
          <Text style={s.dueCopy}>Hãy chỉ xác nhận khi thuốc thực tế đã uống. Bạn có thể hoãn nhắc 10 phút.</Text>
        </View>}
        {incomplete>0&&<Text style={s.warning}>{incomplete} thuốc đang dùng chưa đủ thông tin lịch hoặc liều lượng hợp lệ. Cập nhật thuốc theo chỉ định chuyên môn.</Text>}
        {!family&&date===today&&<Action primary label={speaking?"■  Dừng đọc":"▷  Đọc lịch hôm nay"} onPress={()=>void speak()}/>}
        {doses.length===0&&<View style={s.card}><Text style={s.title}>Không có liều trong lịch ngày này</Text><Text style={s.muted}>Lịch chỉ lấy từ thuốc đang sử dụng, đủ thông tin và đúng thời gian.</Text></View>}
        {doses.map((dose,index)=>{
          const log=confirmed.get(dose.id),status=doseStatus(dose,!!log,now),m=dose.medication;
          return <View key={dose.id} style={s.group}>
            {(index===0||doses[index-1].time!==dose.time)&&<Text style={s.slot}>{dose.time}</Text>}
            <View style={[s.card,s.medicationCard]}>
              <View style={s.medicationOverview}>
                <MedicationPhoto uri={m.imageId ? medicationPhotoUris[m.imageId] ?? null : null}/>
                <View style={s.medicationDetails}>
                  <View style={s.medicationHeadingRow}>
                    <View style={s.medicationNameGroup}>
                      <Text style={s.title}>{log?.medicationName??m.name}</Text>
                      {!!(log?.strengthText??m.strengthText)&&<Text style={s.muted}>{log?.strengthText??m.strengthText}</Text>}
                    </View>
                    <Text style={[s.status,log?s.green:status==="Chưa đến giờ"?s.neutral:status==="Sắp đến giờ"?s.blue:status==="Đến giờ uống"?s.orange:s.red]}>{status}</Text>
                  </View>
                  <Text style={s.dosage}>Liều dùng: {log?.dosage??m.dosage} {log?.dosageUnit??m.dosageUnit}</Text>
                </View>
              </View>
              {!log&&!!m.directionsText&&<><Pressable accessibilityRole="button" accessibilityState={{expanded:expanded===dose.id}} onPress={()=>setExpanded(v=>v===dose.id?null:dose.id)} style={s.detailButton}><Text style={s.buttonText}>{expanded===dose.id?"Ẩn hướng dẫn":"Xem hướng dẫn sử dụng"}</Text></Pressable>{expanded===dose.id&&<Text style={s.muted}>{m.directionsText}</Text>}</>}
              {log?<Text style={s.muted}>Ghi nhận: {recorder(log,profile,uid,name)}</Text>:date===today&&(status==="Đến giờ uống"||status==="Quá giờ — chưa xác nhận")&&<>
                <Action primary disabled={busy} label={busy?"Đang xử lý...":"✓  Xác nhận đã uống"} onPress={()=>confirm(dose)}/>
                {!family&&status==="Đến giờ uống"&&reminders.enabled&&<Action disabled={busy} label="◷  Nhắc lại sau 10 phút" onPress={()=>snooze(dose)}/>}
              </>}
            </View>
          </View>;
        })}
      </>}
      {!!history.length&&<View style={s.card}><Text style={s.title}>{past?"Các lần ghi nhận":"Ghi nhận ngoài lịch hiện tại"}</Text>{history.map(log=><View key={log.id} style={s.history}>
        <Text style={s.dosage}>{log.medicationName}{log.strengthText?" · "+log.strengthText:""}</Text>
        {!!log.scheduledTime&&<Text style={s.muted}>Liều {log.scheduledTime}{log.dosage?" · "+log.dosage+" "+(log.dosageUnit??""):""}</Text>}
        <Text style={s.muted}>{recorder(log,profile,uid,name)}</Text>{!log.scheduledTime&&<Text style={s.muted}>Nhật ký cũ — không xác định liều theo lịch.</Text>}{!!log.note&&<Text style={s.muted}>{log.note}</Text>}
      </View>)}</View>}
      {past&&!history.length&&<View style={s.card}><Text style={s.muted}>Không có ghi nhận trong ngày này.</Text></View>}
    </>}
    {!family&&<View style={[s.card,s.reminderCard]}>
      <View style={s.reminderHeader}>
        <View style={s.reminderIcon} accessible={false}>
          <Bell size={25} color={colors.primaryDark} strokeWidth={2.1}/>
        </View>
        <View style={s.reminderHeading}>
          <Text style={s.reminderTitle}>Nhắc uống thuốc</Text>
          <Text style={s.muted}>Thông báo trên thiết bị này</Text>
        </View>
        <Switch
          accessibilityLabel="Bật hoặc tắt nhắc uống thuốc"
          value={reminders.enabled}
          disabled={reminders.busy||!reminders.supported}
          onValueChange={()=>void reminders.toggle()}
          trackColor={{true:colors.primary}}
        />
      </View>

      {reminders.supported?<View style={s.reminderStatusBar} accessibilityRole="summary">
        {reminderNeedsAttention&&reminders.enabled
          ?<AlertCircle size={21} color={colors.primaryDark}/>
          :<CheckCircle2 size={21} color={reminders.enabled?"#13855C":colors.muted}/>}
        <Text style={[s.reminderStatusText,reminders.enabled&&!reminderNeedsAttention&&s.reminderStatusOn]}>
          {reminderNeedsAttention&&reminders.enabled?"Cần kiểm tra":reminders.enabled?"Đã bật":"Đã tắt"}
        </Text>
        {reminders.enabled&&reminders.lastSyncedAt!==null&&<Text style={s.reminderSyncText}>
          Đồng bộ {new Date(reminders.lastSyncedAt).toLocaleTimeString("vi-VN",{timeZone:"Asia/Ho_Chi_Minh",hour:"2-digit",minute:"2-digit"})}
        </Text>}
      </View>:<Text style={s.reminderHelp}>Thiết bị này chưa hỗ trợ nhắc uống thuốc.</Text>}

      {reminders.supported&&<>
        {reminderNeedsAttention&&reminders.enabled&&<Text accessibilityLiveRegion="polite" style={s.reminderFeedback}>{reminders.message}</Text>}
        <View style={s.reminderHelpRow}>
          <CalendarDays size={21} color={colors.primaryDark}/>
          <Text style={s.reminderHelp}>{reminders.enabled
            ?"Nhắc theo lịch đã đặt. Xác nhận đã uống để dừng các lời nhắc tiếp theo."
            :"Bật nhắc uống thuốc để nhận thông báo theo lịch đã đặt."}</Text>
        </View>
        <View style={s.settingsDivider}/>
        <View style={s.reminderDetailsRow}>
          <View style={s.reminderSmallIcon} accessible={false}>
            <LockKeyhole size={21} color={colors.primaryDark}/>
          </View>
          <View style={s.reminderDetailText}>
            <Text style={s.reminderSettingTitle}>Hiển thị tên thuốc và liều dùng</Text>
            <Text style={s.muted}>Có thể xuất hiện trên màn hình khóa</Text>
          </View>
          <Switch
            accessibilityLabel="Hiển thị tên thuốc và liều dùng trong thông báo"
            value={reminders.showDetails}
            disabled={reminders.busy}
            onValueChange={()=>void reminders.toggleDetails()}
            trackColor={{true:colors.primary}}
          />
        </View>
        <View style={s.settingsDivider}/>
        <View style={s.reminderFootnote}>
          <Info size={19} color={colors.muted}/>
          <Text style={s.muted}>Thông báo chỉ hỗ trợ nhắc lịch.</Text>
        </View>
      </>}
    </View>}
    <View style={s.medicalNote}>
      <ShieldCheck size={20} color={colors.muted}/>
      <Text style={s.medicalNoteText}>Xác nhận do người dùng khai báo. Không tự đổi liều hoặc uống bù dựa trên trạng thái lịch.</Text>
    </View>
  </>;
}
const s=StyleSheet.create({
  safe:{flex:1,backgroundColor:colors.background},screenShell:{flex:1},mainContent:{flex:1},ownerScroll:{flex:1},header:{flexDirection:"row",alignItems:"center",gap:12,paddingHorizontal:16,paddingVertical:6},
  headerTitle:{flex:1,color:colors.text,fontSize:21,fontWeight:"800"},content:{width:"100%",maxWidth:620,alignSelf:"center",padding:16,gap:12,paddingBottom:28},
  card:{padding:14,gap:10,borderRadius:15,borderWidth:1,borderColor:colors.border,backgroundColor:colors.surface},
  title:{color:colors.text,fontSize:17,fontWeight:"800",lineHeight:23},muted:{color:colors.muted,fontSize:14,lineHeight:20},
  row:{flexDirection:"row",alignItems:"center",gap:9,flexWrap:"wrap"},flex:{flex:1,minWidth:0},center:{flex:1,alignItems:"center",gap:3},
  dateRow:{flexDirection:"row",alignItems:"center",gap:10},button:{minHeight:46,borderRadius:11,borderWidth:1,borderColor:colors.border,backgroundColor:colors.surface,alignItems:"center",justifyContent:"center",paddingHorizontal:12,paddingVertical:9},
  buttonText:{color:colors.primaryDark,fontSize:15,fontWeight:"800",textAlign:"center"},primary:{backgroundColor:colors.primaryDark,borderColor:colors.primaryDark},primaryText:{color:colors.white},disabled:{opacity:0.45},
  stats:{flexDirection:"row",alignItems:"center",paddingVertical:13},metric:{flex:1,alignItems:"center",gap:4},number:{fontSize:24,fontWeight:"800",color:colors.primaryDark},metricLabel:{fontSize:12,color:colors.muted,textAlign:"center",lineHeight:17},
  group:{gap:6},slot:{fontSize:18,color:colors.primaryDark,fontWeight:"800",marginTop:4},dosage:{fontSize:16,color:colors.text,fontWeight:"700",lineHeight:23},
  status:{maxWidth:"48%",fontSize:12,fontWeight:"800",textAlign:"center",paddingVertical:6,paddingHorizontal:9,borderRadius:8,overflow:"hidden"},
  green:{backgroundColor:"#E7F5EB",color:"#20613A"},neutral:{backgroundColor:"#F0F2F4",color:"#59636E"},blue:{backgroundColor:"#E9F1FA",color:"#24567F"},orange:{backgroundColor:"#FFF0DA",color:"#86540F"},red:{backgroundColor:"#FCE8E6",color:"#A3342B"},
  medicationCard:{padding:16,gap:12},
  medicationOverview:{flexDirection:"row",alignItems:"flex-start",gap:12},
  medicationIcon:{width:56,height:56,borderRadius:13,backgroundColor:colors.soft,alignItems:"center",justifyContent:"center"},
  medicationPhoto:{width:72,height:72,borderRadius:13,backgroundColor:colors.soft,borderWidth:1,borderColor:colors.border},
  medicationDetails:{flex:1,minWidth:0,gap:8},
  medicationHeadingRow:{flexDirection:"row",alignItems:"flex-start",gap:8,flexWrap:"wrap"},
  medicationNameGroup:{flex:1,minWidth:130,gap:3},
  reminderCard:{padding:16,gap:15,borderRadius:18},
  reminderHeader:{flexDirection:"row",alignItems:"center",gap:10},
  reminderIcon:{width:43,height:43,borderRadius:13,backgroundColor:colors.soft,alignItems:"center",justifyContent:"center"},
  reminderHeading:{flex:1,minWidth:0,gap:3},
  reminderTitle:{fontSize:19,fontWeight:"800",lineHeight:26,color:colors.text},
  reminderStatusBar:{flexDirection:"row",alignItems:"center",gap:9,flexWrap:"wrap",backgroundColor:colors.softMint,borderRadius:12,paddingHorizontal:13,paddingVertical:12},
  reminderStatusText:{fontSize:15,fontWeight:"800",color:colors.muted},
  reminderStatusOn:{color:"#13855C"},
  reminderSyncText:{fontSize:14,color:colors.primaryDark,marginLeft:3,fontWeight:"700"},
  reminderHelpRow:{flexDirection:"row",alignItems:"flex-start",gap:12,paddingVertical:5},
  reminderHelp:{flex:1,fontSize:15,lineHeight:23,color:colors.text},
  reminderFeedback:{fontSize:14,lineHeight:21,color:colors.primaryDark,fontWeight:"600"},
  settingsDivider:{height:1,backgroundColor:colors.border},
  reminderDetailsRow:{flexDirection:"row",alignItems:"center",gap:10},
  reminderSmallIcon:{width:40,height:40,borderRadius:12,backgroundColor:colors.soft,alignItems:"center",justifyContent:"center"},
  reminderDetailText:{flex:1,minWidth:0,gap:3},
  reminderSettingTitle:{fontSize:15,lineHeight:21,fontWeight:"800",color:colors.text},
  reminderFootnote:{flexDirection:"row",alignItems:"center",gap:10},
  medicalNote:{flexDirection:"row",alignItems:"flex-start",gap:10,paddingHorizontal:3,paddingVertical:3},
  medicalNoteText:{flex:1,fontSize:13,lineHeight:20,color:colors.muted},
  dueWarning:{padding:16,backgroundColor:colors.soft,borderWidth:1,borderColor:colors.border,borderRadius:14,gap:6},
  dueTitle:{fontSize:18,lineHeight:25,fontWeight:"800",color:colors.primaryDark},
  dueCopy:{fontSize:16,lineHeight:23,color:colors.text},
  warning:{color:colors.warning,fontSize:14,lineHeight:20,padding:4},error:{color:"#A3342B",fontSize:15,lineHeight:21},
  detailButton:{minHeight:44,justifyContent:"center",alignSelf:"flex-start"},history:{borderTopWidth:1,borderColor:colors.border,paddingTop:10,gap:5},
});
