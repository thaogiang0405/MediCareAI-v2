import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type ScrollViewInstance } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import * as Speech from "expo-speech";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { useAuth } from "@/features/auth/AuthProvider";
import type { Profile } from "@/features/profile/profile";
import { services } from "@/lib/firebase";
import { colors } from "@/theme";
import { classify } from "@/features/ai/policy";
import { readAssistantData, type AssistantScope } from "@/features/ai/data";
import { assistantErrorMessage, getAssistantSetupError, sendAssistantTopic } from "@/features/ai/assistant";

type Connection = { id:string; seniorUid:string; seniorDisplayName:string };
type Message = { id:number; role:"user"|"assistant"; text:string; source?:"data"|"ai"|"safe"; schedule?:boolean };
const suggestions=["Lịch thuốc hôm nay","Liều thuốc tiếp theo","Những liều chưa xác nhận","Hướng dẫn quét đơn thuốc"];
function Action({label,onPress,disabled=false}:{label:string;onPress:()=>void;disabled?:boolean}){
  return <Pressable accessibilityRole="button" accessibilityState={{disabled}} disabled={disabled} onPress={onPress} style={[s.action,disabled&&s.disabled]}><Text style={s.actionText}>{label}</Text></Pressable>;
}
export default function AiAssistantScreen(){
  const {user,profile}=useAuth();
  if(!user||!profile||user.uid!==profile.uid)return null;
  return <Owner key={profile.uid} profile={profile}/>;
}
function Owner({profile}:{profile:Profile}){
  const router=useRouter(), family=profile.role==="family";
  const [connections,setConnections]=useState<Connection[]|null>(null),[chosen,setChosen]=useState(""),[picker,setPicker]=useState(false),[failure,setFailure]=useState(false),[retry,setRetry]=useState(0);
  useEffect(()=>{
    if(!family||!services)return;
    let active=true;
    const unsub=onSnapshot(query(collection(services.db,"connections"),where("familyUid","==",profile.uid)),{includeMetadataChanges:true},snap=>{
      if(!active)return;
      if(snap.metadata.fromCache||snap.metadata.hasPendingWrites){setConnections(null);setFailure(true);return;}
      setFailure(false);
      setConnections(snap.docs.flatMap(d=>{
        const v=d.data();
        return v.status==="connected"&&v.familyUid===profile.uid&&typeof v.seniorUid==="string"&&typeof v.seniorDisplayName==="string"
          ?[{id:d.id,seniorUid:v.seniorUid,seniorDisplayName:v.seniorDisplayName}]:[];
      }));
    },()=>{if(active){setConnections(null);setFailure(true);}});
    return()=>{active=false;unsub();};
  },[family,profile.uid,retry]);
  const selected=connections?.find(c=>c.id===chosen)??connections?.[0];
  const scope:AssistantScope=family?{seniorUid:selected?.seniorUid??"",connectionId:selected?.id}:{seniorUid:profile.uid};
  function back(){if(router.canGoBack())router.back();else router.replace(family?"/home/family":"/home/senior");}
  return <SafeAreaView style={s.safe} edges={["top","bottom"]}>
    <KeyboardAvoidingView style={s.flex} behavior={Platform.OS==="ios"?"padding":undefined}>
      <View style={s.header}><Action label="‹" onPress={back}/><View style={s.flex}><Text style={s.title}>Trợ lý MediCare</Text><Text style={s.muted}>AI cục bộ · Qwen3</Text></View></View>
      <Text style={s.notice}>Trợ lý AI hỗ trợ cung cấp thông tin, không thay thế bác sĩ hoặc dược sĩ.</Text>
      {family&&<View style={s.selector}>
        <View style={s.row}><View style={s.flex}><Text style={s.muted}>Hồ sơ đang theo dõi</Text><Text style={s.name}>{selected?.seniorDisplayName??"Chưa có hồ sơ được xác minh"}</Text></View>
          {(connections?.length??0)>1&&<Action label={picker?"Đóng":"Đổi"} onPress={()=>setPicker(v=>!v)}/>}</View>
        {picker&&connections?.map(c=><Action key={c.id} label={(selected?.id===c.id?"✓ ":"")+c.seniorDisplayName} onPress={()=>{setChosen(c.id);setPicker(false);}}/>)}
        {failure&&<><Text style={s.muted}>Chưa xác minh được kết nối từ máy chủ.</Text><Action label="Thử lại" onPress={()=>setRetry(v=>v+1)}/></>}
      </View>}
      <Chat key={profile.uid+":"+scope.seniorUid+":"+(scope.connectionId??"self")} profile={profile} scope={scope}/>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}
function Chat({profile,scope}:{profile:Profile;scope:AssistantScope}){
  const router=useRouter();
  const [messages,setMessages]=useState<Message[]>([]),[draft,setDraft]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState(""),[last,setLast]=useState(""),[speaking,setSpeaking]=useState<number|null>(null);
  const scroll=useRef<ScrollViewInstance>(null),controller=useRef<AbortController|null>(null),version=useRef(0),speechVersion=useRef(0),ids=useRef(0);
  const alive=useRef(true),lock=useRef(false);
  const stopSpeech=useCallback(()=>{speechVersion.current++;void Speech.stop().catch(()=>{});setSpeaking(null);},[]);
  const clear=useCallback(()=>{
    version.current++;controller.current?.abort();controller.current=null;lock.current=false;
    stopSpeech();setMessages([]);setDraft("");setError("");setLast("");setBusy(false);
  },[stopSpeech]);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;version.current++;controller.current?.abort();speechVersion.current++;void Speech.stop().catch(()=>{});};},[]);
  useFocusEffect(useCallback(()=>()=>{clear();},[clear]));
  useEffect(()=>{
    const listener=AppState.addEventListener("change",state=>{if(state!=="active")clear();});
    return()=>listener.remove();
  },[clear]);
  // Pair listener clears the entire chat on revocation, a cache-only snapshot, or reconnection.
  useEffect(()=>{
    if(profile.role!=="family"||!scope.connectionId||!services)return;
    return onSnapshot(
      // Only the already-selected connection document; existing Rules enforce participant access.
      query(collection(services.db,"connections"),where("familyUid","==",profile.uid)),
      {includeMetadataChanges:true},
      snap=>{
        const row=snap.docs.find(d=>d.id===scope.connectionId);
        if(snap.metadata.fromCache||snap.metadata.hasPendingWrites||!row||row.data().status!=="connected"||row.data().seniorUid!==scope.seniorUid)clear();
      },()=>clear());
  },[profile.role,profile.uid,scope.connectionId,scope.seniorUid,clear]);

  function add(item:Omit<Message,"id">){
    setMessages(items=>[...items,{...item,id:++ids.current}].slice(-30));
  }
  async function send(value:string,retry=false){
    const question=value.trim();
    if(!question||lock.current)return;
    lock.current=true;const ticket=++version.current;
    const current=new AbortController();controller.current=current;
    stopSpeech();setBusy(true);setError("");setLast(question);setDraft("");
    if(!retry)add({role:"user",text:question});
    const intent=classify(question);
    const isCurrent=()=>alive.current&&ticket===version.current&&!current.signal.aborted;
    try{
      if(intent.kind==="safe"){
        if(isCurrent())add({role:"assistant",text:intent.text,source:"safe"});
      }else if(intent.kind==="data"){
        if(!scope.seniorUid){if(isCurrent())add({role:"assistant",text:"Hãy chọn người cao tuổi đang kết nối để xem hồ sơ.",source:"safe"});return;}
        const answer=await readAssistantData(profile,scope,intent.action);
        if(isCurrent())add({role:"assistant",text:answer.text,source:"data",schedule:answer.schedule});
      }else{
        const reply=await sendAssistantTopic(intent.topic,current.signal);
        if(isCurrent())add({role:"assistant",text:reply,source:"ai"});
      }
    }catch(cause){
      if(isCurrent()){
        if(intent.kind==="data"){
          setMessages(items=>items.filter(m=>m.source!=="data"));
          setError("Chưa đọc được hồ sơ từ máy chủ hoặc quyền truy cập đã thay đổi. Hãy kiểm tra kết nối và thử lại.");
        }else setError(assistantErrorMessage(cause));
      }
    }finally{if(isCurrent()){lock.current=false;controller.current=null;setBusy(false);}}
  }
  function cancel(){
    version.current++;controller.current?.abort();controller.current=null;lock.current=false;setBusy(false);setError("Đã dừng yêu cầu. Bạn có thể thử lại.");
  }
  async function speak(message:Message){
    if(speaking===message.id){stopSpeech();return;}
    stopSpeech();const ticket=++speechVersion.current;setSpeaking(message.id);
    try{
      await Speech.stop();
      const voices=await Speech.getAvailableVoicesAsync();
      if(!alive.current||ticket!==speechVersion.current)return;
      const voice=voices.find(v=>v.language.toLowerCase().startsWith("vi"));
      if(!voice){setSpeaking(null);setError("Thiết bị chưa có giọng tiếng Việt. Kiểm tra cài đặt giọng nói.");return;}
      const done=()=>{if(alive.current&&ticket===speechVersion.current)setSpeaking(null);};
      const chunks=message.text.match(/[\s\S]{1,1000}/g)??[];
      const next=(i:number)=>{
        if(!alive.current||ticket!==speechVersion.current)return;
        if(i>=chunks.length){done();return;}
        Speech.speak(chunks[i],{language:"vi-VN",voice:voice.identifier,rate:0.87,onDone:()=>next(i+1),onStopped:done,onError:()=>{done();}});
      };next(0);
    }catch{if(alive.current&&ticket===speechVersion.current){setSpeaking(null);setError("Không thể đọc câu trả lời.");}}
  }
  const setup=getAssistantSetupError();
  return <>
    <View style={s.toolbar}><Text style={[s.muted,s.flex]}>{setup?"AI chưa cấu hình · dữ liệu hồ sơ vẫn dùng được":"Hỏi đáp · thông tin hồ sơ"}</Text><Action label="＋ Hội thoại mới" onPress={clear}/></View>
    <ScrollView ref={scroll} style={s.flex} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled" onContentSizeChange={()=>scroll.current?.scrollToEnd({animated:true})}>
      {!messages.length&&<View style={s.welcome}><Text style={s.title}>Bạn cần hỗ trợ gì?</Text><Text style={s.muted}>Hỏi về thuốc, lịch uống hoặc cách sử dụng ứng dụng.</Text>
        {suggestions.map(text=><Action key={text} label={text} onPress={()=>void send(text)} disabled={busy}/>)}
        <Action label="Bạn là ai?" onPress={()=>void send("Bạn là ai?")} disabled={busy}/></View>}
      {messages.map(m=><View key={m.id} style={[s.bubble,m.role==="user"?s.user:s.assistant]}>
        {m.role==="assistant"&&<Text style={s.source}>{m.source==="data"?"Hồ sơ · tại thời điểm hỏi":m.source==="ai"?"AI · nội dung đã kiểm soát":"Hướng dẫn an toàn"}</Text>}
        <Text style={[s.message,m.role==="user"&&s.userText]}>{m.text}</Text>
        {m.role==="assistant"&&<View style={s.actions}>
          <Action label={speaking===m.id?"■ Dừng đọc":"▷ Nghe"} onPress={()=>void speak(m)}/>
          {m.schedule&&<Action label="Xem lịch" onPress={()=>router.push({pathname:"/medication-schedule",params:{seniorUid:scope.seniorUid}})}/>}
        </View>}
      </View>)}
      {busy&&<View style={s.row}><ActivityIndicator color={colors.primary}/><Text style={[s.muted,s.flex]}>Đang xử lý...</Text><Action label="Dừng" onPress={cancel}/></View>}
      {!!error&&<View style={s.error}><Text style={s.errorText}>{error}</Text><View style={s.actions}><Action label="Thử lại" disabled={busy||!last} onPress={()=>void send(last,true)}/><Action label="Đóng" onPress={()=>setError("")}/></View></View>}
    </ScrollView>
    <View style={s.composer}>
      <TextInput accessibilityLabel="Nhập câu hỏi" style={s.input} value={draft} onChangeText={setDraft} placeholder="Nhập câu hỏi..." placeholderTextColor={colors.muted} multiline maxLength={600}/>
      <Pressable accessibilityRole="button" accessibilityLabel="Gửi" disabled={busy||!draft.trim()} onPress={()=>void send(draft)} style={[s.send,(busy||!draft.trim())&&s.disabled]}><Text style={s.userText}>Gửi</Text></Pressable>
    </View>
    <Text style={s.privacy}>Hồ sơ chỉ đọc trong ứng dụng. AI LAN chỉ nhận mã chủ đề công khai.</Text>
  </>;
}
const s=StyleSheet.create({
  safe:{flex:1,backgroundColor:colors.background},flex:{flex:1},
  header:{minHeight:52,flexDirection:"row",alignItems:"center",gap:10,paddingHorizontal:12,backgroundColor:colors.surface},
  title:{fontSize:19,fontWeight:"800",color:colors.text},muted:{fontSize:13,lineHeight:19,color:colors.muted},name:{fontSize:16,fontWeight:"800",color:colors.text},
  notice:{fontSize:12,lineHeight:18,paddingHorizontal:14,paddingVertical:8,backgroundColor:colors.soft,color:colors.primaryDark},
  selector:{paddingHorizontal:12,paddingVertical:6,gap:3,borderBottomWidth:1,borderColor:colors.border,backgroundColor:colors.surface},
  row:{flexDirection:"row",alignItems:"center",gap:8},toolbar:{flexDirection:"row",alignItems:"center",paddingHorizontal:12,gap:6},
  action:{minHeight:44,minWidth:44,paddingHorizontal:10,paddingVertical:7,justifyContent:"center",borderRadius:10},actionText:{color:colors.primaryDark,fontSize:14,fontWeight:"700"},disabled:{opacity:0.45},
  content:{padding:14,gap:12,flexGrow:1},welcome:{gap:6,padding:10},
  bubble:{maxWidth:"94%",padding:12,borderRadius:16,gap:5,flexShrink:1},user:{alignSelf:"flex-end",backgroundColor:colors.primary},assistant:{alignSelf:"flex-start",backgroundColor:colors.surface,borderWidth:1,borderColor:colors.border},
  source:{fontSize:11,fontWeight:"700",color:colors.primaryDark},message:{fontSize:16,lineHeight:24,color:colors.text},userText:{color:colors.white,fontSize:16,fontWeight:"700"},
  actions:{flexDirection:"row",flexWrap:"wrap",alignItems:"center"},error:{backgroundColor:"#FFF8EF",borderRadius:12,padding:10},errorText:{color:colors.warning,fontSize:14,lineHeight:20},
  composer:{flexDirection:"row",alignItems:"flex-end",gap:8,padding:10,backgroundColor:colors.surface,borderTopWidth:1,borderColor:colors.border},
  input:{flex:1,minHeight:48,maxHeight:100,padding:12,borderWidth:1,borderColor:colors.border,borderRadius:14,color:colors.text,fontSize:16,backgroundColor:colors.background},
  send:{minHeight:48,minWidth:56,alignItems:"center",justifyContent:"center",borderRadius:14,backgroundColor:colors.primary},privacy:{textAlign:"center",fontSize:10,color:colors.muted,paddingBottom:5,paddingHorizontal:12,backgroundColor:colors.surface}
});
