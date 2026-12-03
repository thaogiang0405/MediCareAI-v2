import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, AppState, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type ScrollViewInstance } from "react-native";
import { ArrowLeft, CalendarDays, ChevronDown, ChevronRight, ClipboardCheck, Clock, Info, MessageCircle, Mic, Plus, ScanLine, Send, ShieldCheck, Square, UserRound, Volume2 } from "lucide-react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import * as Speech from "expo-speech";
import { AudioModule, RecordingPresets, setAudioModeAsync, useAudioRecorder } from "expo-audio";
import { File } from "expo-file-system";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { useAuth } from "@/features/auth/AuthProvider";
import type { Profile } from "@/features/profile/profile";
import { services } from "@/lib/firebase";
import { colors } from "@/theme";
import { classify } from "@/features/ai/policy";
import { cleanAssistantText } from "@/features/ai/text";
import { readAssistantData, type AssistantScope } from "@/features/ai/data";
import { assistantErrorMessage, getAssistantSetupError, sendAssistantConversation, sendAssistantTopic } from "@/features/ai/assistant";
import { getVoiceSetupError, transcribeVoice, voiceErrorMessage } from "@/features/ai/voice";
import { createBargeInDetector, getBargeInStartMs } from "@/features/ai/bargeIn";
import { createSpeechEndpointDetector } from "@/features/ai/speechEndpoint";

function timestampMs(){return Date.now();}

type Connection = { id:string; seniorUid:string; seniorDisplayName:string };
type CallPhase = "idle"|"listening"|"transcribing"|"thinking"|"speaking";
const CALL_RECORDING_OPTIONS = { ...RecordingPresets.HIGH_QUALITY, isMeteringEnabled: true };
const CALL_MONITOR_ROTATE_MS = 75_000;
const CALL_TURN_MAX_MS = 20_000;
type Message = { id:number; role:"user"|"assistant"; text:string; source?:"data"|"ai"|"safe"|"conversation"; schedule?:boolean };
type ConnectionStatus = "unknown"|"connecting"|"connected"|"unavailable";
const suggestions=[
  {label:"Lịch uống thuốc hôm nay",description:"Xem các thuốc cần uống trong ngày.",Icon:CalendarDays},
  {label:"Liều thuốc tiếp theo",description:"Kiểm tra giờ uống thuốc tiếp theo.",Icon:Clock},
  {label:"Những liều chưa xác nhận",description:"Xem các liều chưa được ghi nhận.",Icon:ClipboardCheck},
  {label:"Hướng dẫn quét đơn thuốc",description:"Tìm hiểu cách nhập thuốc bằng ảnh.",Icon:ScanLine},
] as const;
function Action({label,onPress,disabled=false}:{label:string;onPress:()=>void;disabled?:boolean}){
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{disabled}} disabled={disabled} onPress={onPress} style={[s.action,disabled&&s.disabled]}><Text style={s.actionText}>{label}</Text></Pressable>;
}
export default function AiAssistantScreen(){
  const {user,profile}=useAuth();
  if(!user||!profile||user.uid!==profile.uid)return null;
  return <Owner key={profile.uid} profile={profile}/>;
}
function Owner({profile}:{profile:Profile}){
  const router=useRouter(), family=profile.role==="family";
  const [connections,setConnections]=useState<Connection[]|null>(null),[chosen,setChosen]=useState(""),[picker,setPicker]=useState(false),[failure,setFailure]=useState(false),[retry,setRetry]=useState(0);
  const [connectionStatus,setConnectionStatus]=useState<ConnectionStatus>("unknown");
  const newChatRef=useRef<()=>void>(()=>{});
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
  const setupError=getAssistantSetupError();
  const statusLabel=setupError
    ? setupError.includes("chỉ hỗ trợ bản thử nghiệm") ? "Chỉ hỗ trợ trong bản thử nghiệm" : "Chưa cấu hình kết nối AI"
    : connectionStatus==="connecting" ? "Đang kết nối..."
    : connectionStatus==="connected" ? "Lần hỏi gần nhất đã kết nối"
    : connectionStatus==="unavailable" ? "Chưa kết nối được máy tính hỗ trợ"
    : "Chưa kiểm tra kết nối";
  const statusTone=setupError||connectionStatus==="unavailable"
    ? s.statusUnavailable
    : connectionStatus==="connecting" ? s.statusConnecting
    : connectionStatus==="connected" ? s.statusConnected
    : s.statusUnknown;
  return <SafeAreaView style={s.safe} edges={["top","bottom"]}>
    <KeyboardAvoidingView style={s.flex} behavior={Platform.OS==="ios"?"padding":undefined}>
      <View style={s.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Quay lại" onPress={back} style={s.backButton}>
          <ArrowLeft size={25} color={colors.primaryDark}/>
        </Pressable>
        <View style={s.headerMain}>
          <Text accessibilityRole="header" style={s.title}>Trợ lý MediCare</Text>
          <View style={s.statusRow}>
            <View style={[s.statusDot,statusTone]}/>
            <Text style={s.statusText}>{statusLabel}</Text>
          </View>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Trò chuyện mới" accessibilityHint="Bắt đầu cuộc trò chuyện mới. Nội dung hiện tại sẽ được xác nhận trước khi xóa." onPress={()=>newChatRef.current()} style={s.newChatButton}>
          <Plus size={22} color={colors.primaryDark}/>
          <Text style={s.newChatText}>Mới</Text>
        </Pressable>
      </View>
      <View style={s.noticeCard}>
        <ShieldCheck size={21} color={colors.primaryDark}/>
        <Text style={s.noticeText}>Trợ lý giúp bạn tìm hiểu thông tin sức khỏe, không thay thế bác sĩ hoặc dược sĩ.</Text>
      </View>
      {family&&<View style={s.selector}>
        <View style={s.row}>
          <UserRound size={21} color={colors.primaryDark}/>
          <View style={s.flex}>
            <Text style={s.selectorLabel}>Hồ sơ đang theo dõi</Text>
            <Text style={s.name}>{selected?.seniorDisplayName??"Chưa có hồ sơ được xác minh"}</Text>
          </View>
          {(connections?.length??0)>1&&<Action label={picker?"Đóng":"Đổi hồ sơ"} onPress={()=>setPicker(v=>!v)}/>}
        </View>
        {picker&&connections?.map(c=><Action key={c.id} label={(selected?.id===c.id?"✓ ":"")+c.seniorDisplayName} onPress={()=>{setChosen(c.id);setPicker(false);setConnectionStatus("unknown");}}/>)}
        {failure&&<View style={s.row}><Text style={[s.muted,s.flex]}>Chưa xác minh được kết nối từ máy chủ.</Text><Action label="Thử lại" onPress={()=>setRetry(v=>v+1)}/></View>}
      </View>}
      <Chat key={profile.uid+":"+scope.seniorUid+":"+(scope.connectionId??"self")} profile={profile} scope={scope} newChatRef={newChatRef} onConnectionStatus={setConnectionStatus}/>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}
function Chat({profile,scope,newChatRef,onConnectionStatus}:{profile:Profile;scope:AssistantScope;newChatRef:{current:()=>void};onConnectionStatus:(status:ConnectionStatus)=>void}){
  const router=useRouter();
  const [messages,setMessages]=useState<Message[]>([]),[draft,setDraft]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState(""),[last,setLast]=useState(""),[speaking,setSpeaking]=useState<number|null>(null);
  const [recording,setRecording]=useState(false),[transcribing,setTranscribing]=useState(false);
  const transcribingRef=useRef(false);
  const [callActive,setCallActive]=useState(false),[callPhase,setCallPhase]=useState<CallPhase>("idle"),[privacyOpen,setPrivacyOpen]=useState(false);
  const recorder=useAudioRecorder(CALL_RECORDING_OPTIONS);
  const scroll=useRef<ScrollViewInstance>(null),followLatest=useRef(true),controller=useRef<AbortController|null>(null),version=useRef(0),speechVersion=useRef(0),ids=useRef(0);
  const alive=useRef(true),lock=useRef(false),recordingRef=useRef(false),voiceVersion=useRef(0),clearRef=useRef<()=>void>(()=>{});
  const vietnameseVoiceId=useRef<string|null>(null),voiceLoadPromise=useRef<Promise<string|null>|null>(null);
  const loadVietnameseVoice=useCallback(()=>{
    if(vietnameseVoiceId.current)return Promise.resolve(vietnameseVoiceId.current);
    if(!voiceLoadPromise.current){
      voiceLoadPromise.current=Speech.getAvailableVoicesAsync().then(voices=>{
        const voice=voices.find(item=>item.language.toLowerCase().startsWith("vi"));
        if(voice)vietnameseVoiceId.current=voice.identifier;
        return voice?.identifier??null;
      }).catch(()=>null).then(identifier=>{
        if(!identifier)voiceLoadPromise.current=null;
        return identifier;
      });
    }
    return voiceLoadPromise.current;
  },[]);
  const callActiveRef=useRef(false),speechDetected=useRef(false),silenceDurationMs=useRef(0),noSpeechCount=useRef(0);
  const meterDiagnostics=useRef({samples:0,missing:0,min:Number.POSITIVE_INFINITY,max:Number.NEGATIVE_INFINITY,speechSamples:0,silenceSamples:0,nextLogAt:1000});
  const speechEndpoint=useRef(createSpeechEndpointDetector());
  const callTurnStartedAt=useRef<number|null>(null);
  const bargeInDetector=useRef(createBargeInDetector());
  const monitoringSpeechRef=useRef(false),interruptStartMsRef=useRef<number|null>(null);
  const startingRecordingRef=useRef(false),recordingTransitionRef=useRef(false),assistantSpeakingRef=useRef(false);
  const recordingTimer=useRef<ReturnType<typeof setTimeout>|null>(null),meterTimer=useRef<ReturnType<typeof setInterval>|null>(null),callRestartTimer=useRef<ReturnType<typeof setTimeout>|null>(null),voiceController=useRef<AbortController|null>(null);
  useEffect(()=>{void loadVietnameseVoice();},[loadVietnameseVoice]);
  const discardVoice=useCallback(async()=>{
    voiceVersion.current++;
    if(recordingTimer.current){clearTimeout(recordingTimer.current);recordingTimer.current=null;}
    if(meterTimer.current){clearInterval(meterTimer.current);meterTimer.current=null;}
    if(callRestartTimer.current){clearTimeout(callRestartTimer.current);callRestartTimer.current=null;}
    voiceController.current?.abort();voiceController.current=null;
    monitoringSpeechRef.current=false;interruptStartMsRef.current=null;assistantSpeakingRef.current=false;bargeInDetector.current.reset();
    if(recordingRef.current){
      recordingRef.current=false;
      try{await recorder.stop();}catch{}
      const uri=recorder.uri;
      if(uri){try{new File(uri).delete();}catch{}}
    }
    try{await setAudioModeAsync({allowsRecording:false,playsInSilentMode:true});}catch{}
    transcribingRef.current=false;
    if(alive.current){setRecording(false);setTranscribing(false);}
  },[recorder]);
  async function discardCurrentRecording(restoreAudioMode=true){
    if(!recordingRef.current)return;
    recordingRef.current=false;monitoringSpeechRef.current=false;interruptStartMsRef.current=null;
    recordingTransitionRef.current=true;
    if(recordingTimer.current){clearTimeout(recordingTimer.current);recordingTimer.current=null;}
    if(meterTimer.current){clearInterval(meterTimer.current);meterTimer.current=null;}
    setRecording(false);
    try{await recorder.stop();}catch{}
    const uri=recorder.uri;
    if(uri){try{new File(uri).delete();}catch{}}
    if(restoreAudioMode){try{await setAudioModeAsync({allowsRecording:false,playsInSilentMode:true});}catch{}}
    recordingTransitionRef.current=false;
  }
  async function rotateSpeechMonitor(){
    if(!callActiveRef.current||!recordingRef.current||!monitoringSpeechRef.current)return;
    await discardCurrentRecording(false);
    if(callActiveRef.current)await startRecording(true,assistantSpeakingRef.current);
  }
  async function resumeListeningAfterSpeech(){
    if(!callActiveRef.current)return;
    if(monitoringSpeechRef.current&&recordingRef.current)await discardCurrentRecording(true);
    else if(recordingRef.current||transcribingRef.current)return;
    if(callActiveRef.current&&!recordingRef.current&&!transcribingRef.current)await startRecording(true);
  }
  async function startRecording(forCall=false,monitorSpeech=false){
    if(lock.current||transcribingRef.current||recordingRef.current||startingRecordingRef.current||recordingTransitionRef.current||(forCall&&!callActiveRef.current))return;
    const setup=getVoiceSetupError();
    if(setup){setError(setup);if(forCall){assistantSpeakingRef.current=false;callActiveRef.current=false;setCallActive(false);setCallPhase("idle");}return;}
    startingRecordingRef.current=true;
    const ticket=++voiceVersion.current;
    try{
      setError("");
      if(!monitorSpeech)stopSpeech();
      const permission=await AudioModule.requestRecordingPermissionsAsync();
      if(ticket!==voiceVersion.current||!alive.current)return;
      if(!permission.granted){
        setError("MediCare cần quyền micro để trò chuyện bằng giọng nói. Bạn có thể bật quyền trong Cài đặt iPhone.");
        if(forCall){assistantSpeakingRef.current=false;callActiveRef.current=false;setCallActive(false);setCallPhase("idle");}
        return;
      }
      await setAudioModeAsync({allowsRecording:true,playsInSilentMode:true,...(forCall?{shouldRouteThroughEarpiece:false}:{})});
      if(ticket!==voiceVersion.current||!alive.current){await setAudioModeAsync({allowsRecording:false,playsInSilentMode:true});return;}
      await recorder.prepareToRecordAsync();
      if(ticket!==voiceVersion.current||!alive.current){try{await recorder.stop();}catch{}await setAudioModeAsync({allowsRecording:false,playsInSilentMode:true});return;}
      if(monitorSpeech&&!assistantSpeakingRef.current)monitorSpeech=false;
      recorder.record();
      if(forCall&&!monitorSpeech){
        meterDiagnostics.current={samples:0,missing:0,min:Number.POSITIVE_INFINITY,max:Number.NEGATIVE_INFINITY,speechSamples:0,silenceSamples:0,nextLogAt:1000};
        speechEndpoint.current.reset();
      }
      recordingRef.current=true;setRecording(true);monitoringSpeechRef.current=monitorSpeech;
      interruptStartMsRef.current=null;bargeInDetector.current.reset();
      if(forCall){
        setCallPhase(monitorSpeech?"speaking":"listening");
        speechDetected.current=false;silenceDurationMs.current=0;
        meterTimer.current=setInterval(()=>{
          if(!callActiveRef.current||!recordingRef.current)return;
          let status;
          try{status=recorder.getStatus();}catch{return;}
          const elapsed=status.durationMillis;
          const meter=status.metering;
          if(monitoringSpeechRef.current){
            if(typeof meter==="number"&&bargeInDetector.current.push(meter)){
              monitoringSpeechRef.current=false;
              speechDetected.current=true;
              speechEndpoint.current.markSpeechDetected();
              interruptStartMsRef.current=getBargeInStartMs(elapsed);
              silenceDurationMs.current=0;
              if(recordingTimer.current)clearTimeout(recordingTimer.current);
              recordingTimer.current=setTimeout(()=>{void stopRecording(true);},CALL_TURN_MAX_MS);
              stopSpeech();
              setCallPhase("listening");
              return;
            }
            if(elapsed>=CALL_MONITOR_ROTATE_MS)void rotateSpeechMonitor();
            return;
          }
          const endpoint=speechEndpoint.current.push(meter);
          speechDetected.current=endpoint.speechDetected;
          silenceDurationMs.current=endpoint.silenceDurationMs;
          const stats=meterDiagnostics.current;
          if(typeof meter==="number"&&Number.isFinite(meter)){
            stats.samples++;stats.min=Math.min(stats.min,meter);stats.max=Math.max(stats.max,meter);
            if(endpoint.speechDetected&&meter>=endpoint.startThresholdDb)stats.speechSamples++;
            if(endpoint.speechDetected&&meter<endpoint.endThresholdDb)stats.silenceSamples++;
          }else stats.missing++;
          if(__DEV__&&Number.isFinite(elapsed)&&elapsed>=stats.nextLogAt){
            stats.nextLogAt=elapsed+1000;
            console.info("[MediCare VAD] t="+(elapsed/1000).toFixed(1)+"s meter="+(typeof meter==="number"&&Number.isFinite(meter)?meter.toFixed(1)+"dB":"missing")+" floor="+endpoint.noiseFloorDb.toFixed(1)+"dB start>="+endpoint.startThresholdDb.toFixed(1)+"dB end<"+endpoint.endThresholdDb.toFixed(1)+"dB speech="+endpoint.speechDetected+" silence="+endpoint.silenceDurationMs+"ms");
          }
          if(endpoint.shouldFinalize)void stopRecording(true);
          if(interruptStartMsRef.current===null&&elapsed>=CALL_TURN_MAX_MS)void stopRecording(true);
        },250);
      }
      recordingTimer.current=setTimeout(()=>{
        if(monitorSpeech)void rotateSpeechMonitor();
        else void stopRecording(forCall);
      },monitorSpeech?CALL_MONITOR_ROTATE_MS:CALL_TURN_MAX_MS);
    }catch{
      recordingRef.current=false;monitoringSpeechRef.current=false;setRecording(false);
      if(meterTimer.current){clearInterval(meterTimer.current);meterTimer.current=null;}
      if(recordingTimer.current){clearTimeout(recordingTimer.current);recordingTimer.current=null;}
      try{await recorder.stop();}catch{}
      try{await setAudioModeAsync({allowsRecording:false,playsInSilentMode:true});}catch{}
      if(ticket===voiceVersion.current&&alive.current){
        setError("Không thể bắt đầu ghi âm. Kiểm tra quyền micro và thử lại.");
        if(forCall){assistantSpeakingRef.current=false;callActiveRef.current=false;setCallActive(false);setCallPhase("idle");}
      }
    }finally{
      startingRecordingRef.current=false;
    }
  }
  async function stopRecording(autoSend=false){
    if(!recordingRef.current)return;
    const ticket=voiceVersion.current;
    if(autoSend&&callActiveRef.current)callTurnStartedAt.current=timestampMs();
    const trimStartMs=interruptStartMsRef.current??0;
    if(__DEV__&&autoSend){
      const stats=meterDiagnostics.current;
      console.info("[MediCare VAD] final samples="+stats.samples+" missing="+stats.missing+" min="+(Number.isFinite(stats.min)?stats.min.toFixed(1)+"dB":"n/a")+" max="+(Number.isFinite(stats.max)?stats.max.toFixed(1)+"dB":"n/a")+" speechSamples="+stats.speechSamples+" silenceSamples="+stats.silenceSamples+" finalSilence="+silenceDurationMs.current+"ms");
    }
    interruptStartMsRef.current=null;monitoringSpeechRef.current=false;bargeInDetector.current.reset();
    if(recordingTimer.current){clearTimeout(recordingTimer.current);recordingTimer.current=null;}
    if(meterTimer.current){clearInterval(meterTimer.current);meterTimer.current=null;}
    recordingRef.current=false;setRecording(false);transcribingRef.current=true;setTranscribing(true);setError("");
    if(autoSend&&callActiveRef.current)setCallPhase("transcribing");
    let uri:string|null=null;
    let current:AbortController|null=null;
    let autoTranscript:string|null=null;
    let noSpeech=false;
    try{
      await recorder.stop();
      uri=recorder.uri;
      await setAudioModeAsync({allowsRecording:false,playsInSilentMode:true});
      if(ticket!==voiceVersion.current||!alive.current){if(uri){try{new File(uri).delete();}catch{}}return;}
      if(!uri)throw new Error("voice-empty");
      current=new AbortController();voiceController.current=current;
      const transcriptionStartedAt=timestampMs();
      const recognized=await transcribeVoice(uri,current.signal,trimStartMs);
      if(__DEV__&&autoSend)console.info("[MediCare latency] Whisper app round-trip="+(timestampMs()-transcriptionStartedAt)+"ms");
      if(alive.current&&ticket===voiceVersion.current&&!current.signal.aborted){
        if(autoSend&&callActiveRef.current)autoTranscript=recognized;
        else setDraft(existing=>existing.trim()?existing.trim()+" "+recognized:recognized);
      }
    }catch(cause){
      const code=cause instanceof Error?cause.message:"";
      noSpeech=code==="voice-no-speech"||code==="voice-empty";
      if(alive.current&&ticket===voiceVersion.current&&!current?.signal.aborted&&!noSpeech){
        setLast("");setError(voiceErrorMessage(cause));
        if(autoSend){callActiveRef.current=false;setCallActive(false);setCallPhase("idle");}
      }
    }finally{
      if(voiceController.current===current)voiceController.current=null;
      if(uri){try{new File(uri).delete();}catch{}}
      try{await setAudioModeAsync({allowsRecording:false,playsInSilentMode:true});}catch{}
      if(ticket===voiceVersion.current)transcribingRef.current=false;
      if(alive.current&&ticket===voiceVersion.current)setTranscribing(false);
    }
    if(ticket!==voiceVersion.current||!alive.current)return;
    if(autoTranscript&&callActiveRef.current){
      noSpeechCount.current=0;
      setCallPhase("thinking");
      await send(autoTranscript,false,true);
    }else if(autoSend&&callActiveRef.current&&noSpeech){
      noSpeechCount.current++;
      if(noSpeechCount.current>=2){
        callActiveRef.current=false;setCallActive(false);setCallPhase("idle");
        setError("MediCare chưa nghe thấy tiếng nói. Hãy nhấn Gọi MediCare để thử lại.");
      }else{
        callRestartTimer.current=setTimeout(()=>{callRestartTimer.current=null;void startRecording(true);},550);
      }
    }
  }
  const stopSpeech=useCallback(()=>{assistantSpeakingRef.current=false;speechVersion.current++;void Speech.stop().catch(()=>{});setSpeaking(null);},[]);
  async function startCall(){
    if(callActiveRef.current)return;
    const setup=getAssistantSetupError()??getVoiceSetupError();
    if(setup){setError(setup);return;}
    noSpeechCount.current=0;callActiveRef.current=true;setCallActive(true);setCallPhase("listening");setError("");
    await startRecording(true);
  }
  function endCall(){
    callActiveRef.current=false;noSpeechCount.current=0;setCallActive(false);setCallPhase("idle");
    version.current++;controller.current?.abort();controller.current=null;lock.current=false;setBusy(false);
    stopSpeech();void discardVoice();
  }
  function interruptCall(){
    if(callActiveRef.current&&monitoringSpeechRef.current&&recordingRef.current){
      let elapsed=0;
      try{elapsed=recorder.getStatus().durationMillis;}catch{}
      monitoringSpeechRef.current=false;speechDetected.current=true;
      speechEndpoint.current.markSpeechDetected();
      interruptStartMsRef.current=getBargeInStartMs(elapsed);
      silenceDurationMs.current=0;
      if(recordingTimer.current)clearTimeout(recordingTimer.current);
      recordingTimer.current=setTimeout(()=>{void stopRecording(true);},CALL_TURN_MAX_MS);
      setCallPhase("listening");
    }
    stopSpeech();
    if(busy){version.current++;controller.current?.abort();controller.current=null;lock.current=false;setBusy(false);}
    if(callActiveRef.current&&!recordingRef.current&&!transcribingRef.current){setCallPhase("listening");void startRecording(true);}
  }
  function clear(){
    callActiveRef.current=false;setCallActive(false);setCallPhase("idle");
    version.current++;controller.current?.abort();controller.current=null;lock.current=false;
    void discardVoice();
    stopSpeech();setMessages([]);setDraft("");setError("");setLast("");setBusy(false);setPrivacyOpen(false);
    followLatest.current=true;onConnectionStatus("unknown");
  }
  function requestNewChat(){
    if(messages.length||draft.trim()||callActiveRef.current){
      Alert.alert("Bắt đầu trò chuyện mới?", "Nội dung cuộc trò chuyện hiện tại sẽ bị xóa khỏi màn hình này.", [
        {text:"Tiếp tục trò chuyện",style:"cancel"},
        {text:"Trò chuyện mới",style:"destructive",onPress:clear}
      ]);
    }else clear();
  }
  useEffect(()=>{clearRef.current=clear;newChatRef.current=requestNewChat;});
  useEffect(()=>{
    const versionRef=version,voiceVersionRef=voiceVersion,speechVersionRef=speechVersion;
    alive.current=true;
    return()=>{
      alive.current=false;versionRef.current++;voiceVersionRef.current++;
      controller.current?.abort();voiceController.current?.abort();
      if(recordingTimer.current)clearTimeout(recordingTimer.current);
      if(meterTimer.current)clearInterval(meterTimer.current);
      if(callRestartTimer.current)clearTimeout(callRestartTimer.current);
      if(recordingRef.current){
        recordingRef.current=false;
        void recorder.stop().then(async()=>{
          const uri=recorder.uri;
          if(uri){try{new File(uri).delete();}catch{}}
          try{await setAudioModeAsync({allowsRecording:false,playsInSilentMode:true});}catch{}
        }).catch(()=>{});
      }
      speechVersionRef.current++;void Speech.stop().catch(()=>{});
    };
  },[recorder]);
  useFocusEffect(useCallback(()=>()=>{clearRef.current();},[]));
  useEffect(()=>{
    const listener=AppState.addEventListener("change",state=>{if(state!=="active")clearRef.current();});
    return()=>listener.remove();
  },[]);
  function add(item:Omit<Message,"id">){
    const cleanItem=item.role==="assistant"?{...item,text:cleanAssistantText(item.text)}:item;
    if(item.role==="assistant"&&!cleanItem.text)return;
    const id=++ids.current;
    setMessages(items=>[...items,{...cleanItem,id}].slice(-30));
  }
  async function send(value:string,retry=false,fromCall=false){
    const question=value.trim();
    if(!question||lock.current||recordingRef.current||(transcribing&&!fromCall))return;
    const intent=classify(question);
    const usesAiProxy=intent.kind==="topic"||intent.kind==="conversation";
    if(usesAiProxy)onConnectionStatus("connecting");
    followLatest.current=true;
    lock.current=true;const ticket=++version.current;
    const current=new AbortController();controller.current=current;
    stopSpeech();setBusy(true);setError("");setLast(question);setDraft("");
    if(!retry)add({role:"user",text:question,source:intent.kind==="conversation"?"conversation":undefined});
    const isCurrent=()=>alive.current&&ticket===version.current&&!current.signal.aborted;
    let spokenReply:string|null=null;
    try{
      if(intent.kind==="safe"){
        if(isCurrent()){add({role:"assistant",text:intent.text,source:"safe"});spokenReply=intent.text;}
      }else if(intent.kind==="data"){
        if(!scope.seniorUid){
          const text="Hãy chọn người cao tuổi đang kết nối để xem hồ sơ.";
          if(isCurrent()){add({role:"assistant",text,source:"safe"});spokenReply=text;}
          return;
        }
        const answer=await readAssistantData(profile,scope,intent.action);
        if(isCurrent()){add({role:"assistant",text:answer.text,source:"data",schedule:answer.schedule});spokenReply=answer.text;}
      }else if(intent.kind==="topic"){
        const reply=await sendAssistantTopic(intent.topic,current.signal);
        if(isCurrent()){add({role:"assistant",text:reply,source:"ai"});spokenReply=reply;onConnectionStatus("connected");}
      }else{
        const history=messages.filter(message=>message.source==="conversation").slice(-6).map(message=>({role:message.role,text:message.text}));
        const modelStartedAt=timestampMs();
        const reply=await sendAssistantConversation(question,history,current.signal);
        if(__DEV__&&fromCall)console.info("[MediCare latency] Qwen app round-trip="+(timestampMs()-modelStartedAt)+"ms");
        if(isCurrent()){add({role:"assistant",text:reply,source:"conversation"});spokenReply=reply;onConnectionStatus("connected");}
      }
    }catch(cause){
      if(isCurrent()){
        if(intent.kind==="topic"||intent.kind==="conversation")onConnectionStatus("unavailable");
        if(!fromCall)setDraft(currentDraft=>currentDraft.trim()?currentDraft:question);
        if(intent.kind==="data"){
          setMessages(items=>items.filter(m=>m.source!=="data"));
          setError("Chưa đọc được hồ sơ từ máy chủ hoặc quyền truy cập đã thay đổi. Hãy kiểm tra kết nối và thử lại.");
        }else setError(assistantErrorMessage(cause));
        if(fromCall){callActiveRef.current=false;setCallActive(false);setCallPhase("idle");}
      }
    }finally{
      if(isCurrent()){lock.current=false;controller.current=null;setBusy(false);}
      if(fromCall&&callActiveRef.current&&spokenReply){
        setCallPhase("speaking");
        assistantSpeakingRef.current=true;
        await startRecording(true,true);
        if(callActiveRef.current&&monitoringSpeechRef.current){
          speakText(spokenReply,null,()=>{void resumeListeningAfterSpeech();});
        }else if(callActiveRef.current&&!recordingRef.current&&!transcribingRef.current){
          assistantSpeakingRef.current=false;
          await startRecording(true);
        }
      }
    }
  }
  function cancel(){
    if(callActiveRef.current){endCall();setError("Đã kết thúc cuộc trò chuyện.");return;}
    version.current++;controller.current?.abort();controller.current=null;lock.current=false;
    onConnectionStatus("unknown");
    void discardVoice();setBusy(false);setError("Đã dừng yêu cầu. Bạn có thể thử lại.");
  }
  function speakText(text:string,messageId:number|null,onDone?:()=>void){
    const speechText=cleanAssistantText(text);
    if(!speechText){onDone?.();return;}
    if(__DEV__&&messageId===null&&callTurnStartedAt.current!==null){console.info("[MediCare latency] End of speech to TTS start="+(timestampMs()-callTurnStartedAt.current)+"ms");callTurnStartedAt.current=null;}
    stopSpeech();assistantSpeakingRef.current=true;const ticket=++speechVersion.current;setSpeaking(messageId??-1);
    const finish=()=>{if(alive.current&&ticket===speechVersion.current){assistantSpeakingRef.current=false;setSpeaking(null);onDone?.();}};
    void (async()=>{
      try{
        await Speech.stop();
        const voiceId=await loadVietnameseVoice();
        if(!alive.current||ticket!==speechVersion.current)return;
        if(!voiceId){setError("Thiết bị chưa có giọng tiếng Việt. Kiểm tra cài đặt giọng nói.");finish();return;}
        const chunks=speechText.match(/[\s\S]{1,1000}/g)??[];
        const next=(i:number)=>{
          if(!alive.current||ticket!==speechVersion.current)return;
          if(i>=chunks.length){finish();return;}
          Speech.speak(chunks[i],{language:"vi-VN",voice:voiceId,rate:0.87,onDone:()=>next(i+1),onStopped:finish,onError:()=>{setError("Không thể đọc câu trả lời.");finish();}});
        };
        next(0);
      }catch{if(alive.current&&ticket===speechVersion.current){setError("Không thể đọc câu trả lời.");finish();}}
    })();
  }
  function speak(message:Message){
    if(speaking===message.id){stopSpeech();return;}
    speakText(message.text,message.id);
  }
  const setup=getAssistantSetupError();
  const composerDisabled=busy||recording||transcribing||!draft.trim();
  const callStartDisabled=busy||recording||transcribing;
  return <>
    <ScrollView
      ref={scroll}
      style={s.flex}
      contentContainerStyle={s.content}
      keyboardShouldPersistTaps="handled"
      scrollEventThrottle={16}
      onScroll={event=>{
        const {contentOffset,contentSize,layoutMeasurement}=event.nativeEvent;
        followLatest.current=contentSize.height-(contentOffset.y+layoutMeasurement.height)<120;
      }}
      onContentSizeChange={()=>{if(followLatest.current)scroll.current?.scrollToEnd({animated:true});}}
    >
      {setup&&<View style={s.setupNotice}>
        <Info size={19} color={colors.warning}/>
        <Text style={s.setupNoticeText}>{setup} Dữ liệu hồ sơ đã được cấp quyền vẫn có thể được xem khi kết nối máy chủ hoạt động.</Text>
      </View>}
      {!messages.length&&!callActive&&<View style={s.welcome}>
        <View style={s.welcomeIntro}>
          <View style={s.welcomeIcon}><MessageCircle size={29} color={colors.primaryDark}/></View>
          <Text accessibilityRole="header" style={s.welcomeTitle}>Xin chào! Bạn cần tôi giúp gì?</Text>
          <Text style={s.welcomeDescription}>Bạn có thể nói chuyện hoặc nhập câu hỏi bên dưới.</Text>
        </View>
        <View style={s.callEntry}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Bắt đầu trò chuyện bằng giọng nói"
            accessibilityHint="MediCare sẽ lắng nghe và trả lời bạn bằng giọng nói."
            accessibilityState={{disabled:callStartDisabled}}
            disabled={callStartDisabled}
            onPress={()=>void startCall()}
            style={[s.callStartButton,callStartDisabled&&s.callStartDisabled]}
          >
            <Mic size={26} color={callStartDisabled?colors.primaryDark:colors.white}/>
            <Text style={[s.callStartText,callStartDisabled&&s.callStartDisabledText]}>Bắt đầu trò chuyện</Text>
          </Pressable>
          <Text style={s.callEntryText}>Chạm vào đây để nói chuyện với MediCare.</Text>
        </View>
        <Text accessibilityRole="header" style={s.sectionTitle}>Bạn có thể hỏi</Text>
        <View style={s.suggestionList}>
          {suggestions.map(({label,description,Icon})=><Pressable
            key={label}
            accessibilityRole="button"
            accessibilityLabel={label+". "+description}
            onPress={()=>void send(label)}
            disabled={busy}
            style={[s.suggestionCard,busy&&s.suggestionDisabled]}
          >
            <View style={s.suggestionIcon}><Icon size={23} color={colors.primaryDark}/></View>
            <View style={s.flex}>
              <Text style={s.suggestionTitle}>{label}</Text>
              <Text style={s.suggestionDescription}>{description}</Text>
            </View>
            <ChevronRight size={21} color={colors.muted}/>
          </Pressable>)}
        </View>
        <Pressable accessibilityRole="button" onPress={()=>void send("Bạn là ai?")} style={s.introLink}>
          <Info size={19} color={colors.primaryDark}/>
          <Text style={s.introLinkText}>Tìm hiểu về MediCare</Text>
          <ChevronRight size={19} color={colors.primaryDark}/>
        </Pressable>
      </View>}
      {messages.length>0&&!callActive&&<Pressable
        accessibilityRole="button"
        accessibilityLabel="Bắt đầu trò chuyện bằng giọng nói"
        accessibilityState={{disabled:callStartDisabled}}
        disabled={callStartDisabled}
        onPress={()=>void startCall()}
        style={[s.compactVoiceButton,callStartDisabled&&s.callStartDisabled]}
      >
        <Mic size={21} color={colors.primaryDark}/>
        <Text style={s.compactVoiceText}>Bắt đầu trò chuyện bằng giọng nói</Text>
      </Pressable>}
      {messages.map(m=><View key={m.id} style={[s.bubble,m.role==="user"?s.user:s.assistant]}>
        {m.role==="assistant"&&<View style={s.assistantHeading}>
          <View style={s.assistantIcon}><MessageCircle size={17} color={colors.primaryDark}/></View>
          <Text style={s.source}>{m.source==="data"?"Thông tin từ hồ sơ":m.source==="ai"?"Trợ lý MediCare":m.source==="conversation"?"Trò chuyện MediCare":"Hướng dẫn an toàn"}</Text>
        </View>}
        <Text style={[s.message,m.role==="user"&&s.userText]}>{m.text}</Text>
        {m.role==="assistant"&&<View style={s.messageActions}>
          <Pressable accessibilityRole="button" accessibilityLabel={speaking===m.id?"Dừng đọc câu trả lời":"Nghe câu trả lời"} onPress={()=>void speak(m)} style={s.messageAction}>
            {speaking===m.id?<Square size={18} color={colors.primaryDark}/>:<Volume2 size={19} color={colors.primaryDark}/>}
            <Text style={s.messageActionText}>{speaking===m.id?"Dừng đọc":"Nghe câu trả lời"}</Text>
          </Pressable>
          {m.schedule&&<Pressable accessibilityRole="button" accessibilityLabel="Xem lịch uống thuốc" onPress={()=>router.push({pathname:"/medication-schedule",params:{seniorUid:scope.seniorUid}})} style={s.messageAction}>
            <CalendarDays size={18} color={colors.primaryDark}/>
            <Text style={s.messageActionText}>Xem lịch</Text>
          </Pressable>}
        </View>}
      </View>)}
      {busy&&<View style={s.busyRow}><ActivityIndicator color={colors.primary}/><Text style={s.busyText}>MediCare đang suy nghĩ...</Text><Action label="Dừng" onPress={cancel}/></View>}
      {!!error&&<View accessibilityRole="alert" style={s.error}>
        <Text style={s.errorText}>{error}</Text>
        <View style={s.messageActions}>
          <Action label="Thử lại" disabled={busy||!last} onPress={()=>void send(last,true)}/>
          <Action label="Đóng" onPress={()=>setError("")}/>
        </View>
      </View>}
      <View style={s.privacyCard}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Quyền riêng tư và thông tin AI"
          accessibilityState={{expanded:privacyOpen}}
          onPress={()=>setPrivacyOpen(value=>!value)}
          style={s.privacyToggle}
        >
          <ShieldCheck size={21} color={colors.primaryDark}/>
          <Text style={s.privacyTitle}>Quyền riêng tư và thông tin AI</Text>
          <ChevronDown size={21} color={colors.primaryDark} style={privacyOpen?{transform:[{rotate:"180deg"}]}:undefined}/>
        </Pressable>
        {privacyOpen&&<View style={s.privacyDetails}>
          <Text style={s.privacyText}>• Giọng nói: Khi bạn ghi âm câu hỏi, âm thanh được gửi qua HTTPS trong mạng Wi-Fi riêng đến laptop để Whisper xử lý tại máy. Tệp âm thanh tạm trên laptop và điện thoại được xóa sau khi xử lý.</Text>
          <Text style={s.privacyText}>• Khi MediCare đang đọc câu trả lời, đoạn ghi âm theo dõi để phát hiện bạn nói chen ngang chỉ được giữ tạm trên iPhone và bị xóa nếu bạn không ngắt lời. Nếu bạn ngắt lời, đoạn ghi âm sẽ được gửi đến laptop để nhận diện.</Text>
          <Text style={s.privacyText}>• Hội thoại: Câu trò chuyện đời sống an toàn và chủ đề gợi ý được gửi qua mạng nội bộ đến Ollama chạy Qwen3 trên laptop. Câu hỏi sức khỏe, thuốc và dữ liệu hồ sơ được xử lý theo quy tắc trong ứng dụng hoặc đọc từ Firebase, không gửi như hội thoại tự do đến Qwen.</Text>
          <Text style={s.privacyText}>• Hồ sơ: Lịch thuốc, thông tin thuốc và ghi nhận được đọc từ Firebase/Firestore theo tài khoản và quyền kết nối đã xác minh. Đây là dữ liệu lưu trên Firebase, không phải dữ liệu chỉ nằm trên điện thoại.</Text>
          <Text style={s.privacyText}>• Đọc câu trả lời: Sử dụng giọng tiếng Việt có sẵn trên iPhone. Lịch sử trò chuyện chỉ giữ trong bộ nhớ màn hình và bị xóa khi rời màn hình hoặc chọn Trò chuyện mới.</Text>
          <Text style={s.privacyText}>• Bản thử nghiệm: AI và nhận diện giọng nói qua laptop hiện chỉ dùng trong môi trường Wi-Fi nội bộ, chưa phải dịch vụ dành cho phát hành chính thức. Không đọc hoặc nhập mật khẩu, OTP hay thông tin định danh.</Text>
          <Text style={s.privacyText}>Mô hình hiện tại: Qwen3:4b-instruct qua Ollama và Whisper (mặc định small) trên laptop.</Text>
        </View>}
      </View>
    </ScrollView>
    {callActive?<View style={s.callPanel}>
      <View style={s.callStateIcon}>
        {callPhase==="listening"?<Mic size={27} color={colors.primaryDark}/>:callPhase==="speaking"?<Volume2 size={27} color={colors.primaryDark}/>:<ActivityIndicator size="large" color={colors.primaryDark}/>}
      </View>
      <Text style={s.callTitle}>Đang trò chuyện với MediCare</Text>
      <Text accessibilityLiveRegion="polite" style={s.callStatus}>
        {callPhase==="listening"?"Tôi đang nghe bạn... Hãy nói tự nhiên."
          :callPhase==="transcribing"?"Đang chuyển lời nói thành chữ..."
          :callPhase==="thinking"?"MediCare đang suy nghĩ..."
          :"MediCare đang trả lời. Bạn có thể nói để ngắt lời."}
      </Text>
      <View style={s.callActions}>
        {(callPhase==="speaking"||callPhase==="thinking")&&<Action label="Ngắt lời" onPress={interruptCall}/>}
        <Pressable accessibilityRole="button" accessibilityLabel="Kết thúc trò chuyện" onPress={endCall} style={s.endCallButton}>
          <Square size={19} color="#9B2525"/>
          <Text style={s.endCallText}>Kết thúc trò chuyện</Text>
        </Pressable>
      </View>
    </View>:<>
      {(recording||transcribing)&&<View style={s.voiceStatus} accessibilityLiveRegion="polite">
        {recording?<Mic size={20} color={colors.warning}/>:<ActivityIndicator size="small" color={colors.primary}/>}
        <Text style={s.voiceStatusText}>{recording?"Đang ghi âm. Chạm nút micro một lần nữa để dừng.":"Đang chuyển lời nói thành chữ trên laptop hỗ trợ..."}</Text>
        {transcribing&&<Action label="Hủy" onPress={()=>void discardVoice()}/>}
      </View>}
      <View style={s.composer}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={recording?"Dừng ghi âm":"Nhập câu hỏi bằng giọng nói"}
          accessibilityHint="Ghi âm tối đa 20 giây; nội dung sẽ được chuyển thành chữ để bạn kiểm tra trước khi gửi."
          accessibilityState={{disabled:busy||transcribing,selected:recording}}
          disabled={busy||transcribing}
          onPress={()=>void (recording?stopRecording():startRecording())}
          style={[s.mic,recording&&s.micRecording,(busy||transcribing)&&s.disabled]}
        >
          {recording?<Square size={22} color="#9B2525"/>:<Mic size={23} color={colors.primaryDark}/>}
        </Pressable>
        <TextInput
          accessibilityLabel="Nhập câu hỏi của bạn"
          style={s.input}
          value={draft}
          onChangeText={setDraft}
          placeholder="Nhập câu hỏi của bạn..."
          placeholderTextColor={colors.muted}
          multiline
          maxLength={600}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Gửi câu hỏi"
          accessibilityState={{disabled:composerDisabled,busy}}
          disabled={composerDisabled}
          onPress={()=>void send(draft)}
          style={[s.send,composerDisabled&&s.sendDisabled]}
        >
          <Send size={19} color={composerDisabled?colors.primaryDark:colors.white}/>
          <Text style={[s.sendText,composerDisabled&&s.sendDisabledText]}>Gửi</Text>
        </Pressable>
      </View>
    </>}
  </>;
}
const s=StyleSheet.create({
  safe:{flex:1,backgroundColor:colors.background},
  flex:{flex:1,minWidth:0},
  header:{minHeight:76,flexDirection:"row",alignItems:"center",gap:10,paddingHorizontal:12,paddingVertical:8,backgroundColor:colors.surface,borderBottomWidth:1,borderColor:colors.border},
  backButton:{minWidth:48,minHeight:48,alignItems:"center",justifyContent:"center",borderRadius:13,backgroundColor:colors.soft},
  headerMain:{flex:1,minWidth:0,gap:3},
  title:{fontSize:26,fontWeight:"800",lineHeight:32,color:colors.text},
  statusRow:{flexDirection:"row",alignItems:"center",gap:7},
  statusDot:{width:9,height:9,borderRadius:5},
  statusUnknown:{backgroundColor:colors.muted},
  statusConnecting:{backgroundColor:colors.warning},
  statusConnected:{backgroundColor:colors.primary},
  statusUnavailable:{backgroundColor:"#B23A3A"},
  statusText:{fontSize:15,lineHeight:19,color:colors.muted,flexShrink:1},
  newChatButton:{minWidth:48,minHeight:48,paddingHorizontal:5,alignItems:"center",justifyContent:"center",gap:1,borderRadius:12,backgroundColor:colors.soft},
  newChatText:{fontSize:13,fontWeight:"700",color:colors.primaryDark},
  noticeCard:{flexDirection:"row",alignItems:"center",gap:10,paddingHorizontal:14,paddingVertical:11,backgroundColor:colors.soft},
  noticeText:{flex:1,fontSize:16,lineHeight:23,color:colors.primaryDark},
  selector:{paddingHorizontal:14,paddingVertical:10,gap:8,borderBottomWidth:1,borderColor:colors.border,backgroundColor:colors.surface},
  selectorLabel:{fontSize:15,lineHeight:19,color:colors.muted},
  row:{flexDirection:"row",alignItems:"center",gap:9},
  name:{fontSize:17,lineHeight:23,fontWeight:"800",color:colors.text},
  muted:{fontSize:16,lineHeight:22,color:colors.muted},
  action:{minHeight:48,minWidth:48,paddingHorizontal:12,paddingVertical:9,justifyContent:"center",alignItems:"center",borderRadius:12,backgroundColor:colors.soft},
  actionText:{color:colors.primaryDark,fontSize:16,fontWeight:"700",textAlign:"center"},
  disabled:{backgroundColor:"#EDF2F4",borderWidth:1,borderColor:colors.border},
  content:{paddingHorizontal:16,paddingTop:16,paddingBottom:18,gap:14,flexGrow:1},
  setupNotice:{flexDirection:"row",alignItems:"flex-start",gap:10,padding:12,borderRadius:14,backgroundColor:"#FFF7E8",borderWidth:1,borderColor:"#F1D7A8"},
  setupNoticeText:{flex:1,fontSize:16,lineHeight:22,color:"#70480F"},
  welcome:{gap:16,paddingBottom:8},
  welcomeIntro:{gap:9,alignItems:"flex-start"},
  welcomeIcon:{width:54,height:54,alignItems:"center",justifyContent:"center",borderRadius:18,backgroundColor:colors.soft},
  welcomeTitle:{fontSize:25,lineHeight:33,fontWeight:"800",color:colors.text},
  welcomeDescription:{fontSize:17,lineHeight:25,color:colors.muted},
  callEntry:{gap:8},
  callStartButton:{minHeight:62,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:12,paddingHorizontal:16,paddingVertical:12,borderRadius:16,backgroundColor:colors.primaryDark},
  callStartDisabled:{backgroundColor:"#DDEBEC",borderWidth:1,borderColor:colors.border},
  callStartText:{fontSize:19,lineHeight:25,fontWeight:"800",color:colors.white},
  callStartDisabledText:{color:colors.primaryDark},
  callEntryText:{fontSize:16,lineHeight:22,color:colors.muted,textAlign:"center"},
  sectionTitle:{fontSize:20,lineHeight:27,fontWeight:"800",color:colors.text},
  suggestionList:{gap:10},
  suggestionCard:{minHeight:78,flexDirection:"row",alignItems:"center",gap:12,padding:12,borderRadius:16,borderWidth:1,borderColor:colors.border,backgroundColor:colors.surface},
  suggestionDisabled:{backgroundColor:"#F0F3F4"},
  suggestionIcon:{width:46,height:46,alignItems:"center",justifyContent:"center",borderRadius:14,backgroundColor:colors.soft},
  suggestionTitle:{fontSize:17,lineHeight:23,fontWeight:"700",color:colors.text},
  suggestionDescription:{fontSize:16,lineHeight:21,color:colors.muted},
  introLink:{minHeight:48,flexDirection:"row",alignItems:"center",gap:9,paddingHorizontal:4},
  introLinkText:{flex:1,fontSize:16,fontWeight:"700",color:colors.primaryDark},
  compactVoiceButton:{minHeight:50,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:9,padding:10,borderRadius:14,backgroundColor:colors.soft,borderWidth:1,borderColor:colors.border},
  compactVoiceText:{fontSize:16,fontWeight:"700",color:colors.primaryDark},
  bubble:{maxWidth:"98%",padding:15,borderRadius:18,gap:9,flexShrink:1},
  user:{alignSelf:"flex-end",backgroundColor:colors.soft,borderWidth:1,borderColor:"#C8E3E4"},
  assistant:{alignSelf:"flex-start",backgroundColor:colors.surface,borderWidth:1,borderColor:colors.border},
  assistantHeading:{flexDirection:"row",alignItems:"center",gap:8},
  assistantIcon:{width:30,height:30,alignItems:"center",justifyContent:"center",borderRadius:10,backgroundColor:colors.soft},
  source:{fontSize:15,lineHeight:19,fontWeight:"700",color:colors.primaryDark},
  message:{fontSize:18,lineHeight:28,color:colors.text},
  userText:{color:colors.text},
  messageActions:{flexDirection:"row",flexWrap:"wrap",alignItems:"center",gap:6},
  messageAction:{minHeight:44,flexDirection:"row",alignItems:"center",gap:7,paddingHorizontal:10,paddingVertical:8,borderRadius:11,backgroundColor:colors.soft},
  messageActionText:{fontSize:16,fontWeight:"700",color:colors.primaryDark},
  busyRow:{flexDirection:"row",alignItems:"center",gap:10,paddingVertical:8},
  busyText:{flex:1,fontSize:16,lineHeight:23,color:colors.muted},
  error:{backgroundColor:"#FFF7E8",borderRadius:14,borderWidth:1,borderColor:"#F1D7A8",padding:13,gap:10},
  errorText:{color:"#70480F",fontSize:16,lineHeight:24},
  voiceStatus:{flexDirection:"row",alignItems:"center",gap:9,paddingHorizontal:12,paddingVertical:10,backgroundColor:colors.surface,borderTopWidth:1,borderColor:colors.border},
  voiceStatusText:{flex:1,fontSize:16,lineHeight:21,color:colors.muted},
  callPanel:{alignItems:"center",paddingHorizontal:16,paddingVertical:15,gap:10,backgroundColor:colors.surface,borderTopWidth:1,borderColor:colors.border},
  callStateIcon:{width:54,height:54,alignItems:"center",justifyContent:"center",borderRadius:18,backgroundColor:colors.soft},
  callTitle:{fontSize:20,lineHeight:27,fontWeight:"800",color:colors.text,textAlign:"center"},
  callStatus:{fontSize:17,lineHeight:25,color:colors.primaryDark,textAlign:"center"},
  callActions:{width:"100%",flexDirection:"row",justifyContent:"center",flexWrap:"wrap",gap:10},
  endCallButton:{minHeight:56,minWidth:220,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:9,paddingHorizontal:18,borderRadius:15,backgroundColor:"#FCE8E8"},
  endCallText:{fontSize:17,fontWeight:"800",color:"#9B2525"},
  composer:{flexDirection:"row",alignItems:"flex-end",gap:8,paddingHorizontal:12,paddingVertical:10,backgroundColor:colors.surface,borderTopWidth:1,borderColor:colors.border},
  mic:{minWidth:56,minHeight:56,alignItems:"center",justifyContent:"center",borderRadius:15,backgroundColor:colors.soft,borderWidth:1,borderColor:colors.border},
  micRecording:{backgroundColor:"#FCE8E8",borderColor:"#D94B4B"},
  input:{flex:1,minWidth:0,minHeight:56,maxHeight:160,paddingHorizontal:13,paddingVertical:12,borderWidth:1,borderColor:colors.border,borderRadius:15,color:colors.text,fontSize:18,lineHeight:25,backgroundColor:colors.background},
  send:{minWidth:76,minHeight:56,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:6,paddingHorizontal:12,borderRadius:15,backgroundColor:colors.primaryDark},
  sendDisabled:{backgroundColor:"#E4EEEE",borderWidth:1,borderColor:colors.border},
  sendText:{fontSize:16,fontWeight:"800",color:colors.white},
  sendDisabledText:{color:colors.primaryDark},
  privacyCard:{borderRadius:15,borderWidth:1,borderColor:colors.border,backgroundColor:colors.surface,overflow:"hidden"},
  privacyToggle:{minHeight:54,flexDirection:"row",alignItems:"center",gap:10,paddingHorizontal:13,paddingVertical:10},
  privacyTitle:{flex:1,fontSize:16,lineHeight:22,fontWeight:"700",color:colors.primaryDark},
  privacyDetails:{gap:10,paddingHorizontal:13,paddingBottom:14},
  privacyText:{fontSize:16,lineHeight:23,color:colors.text}
});
