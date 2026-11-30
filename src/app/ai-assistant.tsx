import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type ScrollViewInstance } from "react-native";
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
  const [recording,setRecording]=useState(false),[transcribing,setTranscribing]=useState(false);
  const transcribingRef=useRef(false);
  const [callActive,setCallActive]=useState(false),[callPhase,setCallPhase]=useState<CallPhase>("idle");
  const recorder=useAudioRecorder(CALL_RECORDING_OPTIONS);
  const scroll=useRef<ScrollViewInstance>(null),controller=useRef<AbortController|null>(null),version=useRef(0),speechVersion=useRef(0),ids=useRef(0);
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
      await setAudioModeAsync({allowsRecording:true,playsInSilentMode:true,...(forCall?{shouldRouteThroughEarpiece:true}:{})});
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
          if(!monitoringSpeechRef.current){
            const stats=meterDiagnostics.current;
            if(typeof meter==="number"&&Number.isFinite(meter)){
              stats.samples++;stats.min=Math.min(stats.min,meter);stats.max=Math.max(stats.max,meter);
              if(meter>-42)stats.aboveSpeech++;else stats.belowSpeech++;
            }else stats.missing++;
            if(__DEV__&&Number.isFinite(elapsed)&&elapsed>=stats.nextLogAt){
              stats.nextLogAt=elapsed+1000;
              console.info("[MediCare VAD] t="+(elapsed/1000).toFixed(1)+"s meter="+(typeof meter==="number"&&Number.isFinite(meter)?meter.toFixed(1)+"dB":"missing")+" floor="+endpoint.noiseFloorDb.toFixed(1)+"dB start>="+endpoint.startThresholdDb.toFixed(1)+"dB end<"+endpoint.endThresholdDb.toFixed(1)+"dB speech="+endpoint.speechDetected+" silence="+endpoint.silenceDurationMs+"ms");
            }
          }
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
          if(typeof meter==="number"&&Number.isFinite(meter)){
            if(endpoint.speechDetected&&meter>=endpoint.startThresholdDb)meterDiagnostics.current.speechSamples++;
            if(endpoint.speechDetected&&meter<endpoint.endThresholdDb)meterDiagnostics.current.silenceSamples++;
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
    stopSpeech();setMessages([]);setDraft("");setError("");setLast("");setBusy(false);
  }
  useEffect(()=>{clearRef.current=clear;});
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
        if(isCurrent()){add({role:"assistant",text:reply,source:"ai"});spokenReply=reply;}
      }else{
        const history=messages.filter(message=>message.source==="conversation").slice(-6).map(message=>({role:message.role,text:message.text}));
        const modelStartedAt=timestampMs();
        const reply=await sendAssistantConversation(question,history,current.signal);
        if(__DEV__&&fromCall)console.info("[MediCare latency] Qwen app round-trip="+(timestampMs()-modelStartedAt)+"ms");
        if(isCurrent()){add({role:"assistant",text:reply,source:"conversation"});spokenReply=reply;}
      }
    }catch(cause){
      if(isCurrent()){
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
    if(callActiveRef.current){endCall();setError("Đã kết thúc cuộc gọi.");return;}
    version.current++;controller.current?.abort();controller.current=null;lock.current=false;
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
  return <>
    <View style={s.toolbar}><Text style={[s.muted,s.flex]}>{setup?"AI chưa cấu hình · dữ liệu hồ sơ vẫn dùng được":callActive?"Đang gọi MediCare":"Hỏi đáp · thông tin hồ sơ"}</Text><Action label="＋ Mới" onPress={clear}/></View>
    {!callActive&&<View style={s.callEntry}>
      <Text style={s.callEntryText}>Bạn muốn trò chuyện bằng giọng nói?</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Gọi MediCare" accessibilityHint="Bắt đầu trò chuyện bằng giọng nói. MediCare sẽ lắng nghe và tự trả lời." disabled={busy||recording||transcribing} onPress={()=>void startCall()} style={[s.callStartButton,(busy||recording||transcribing)&&s.disabled]}>
        <Text style={s.callStartText}>☎  Gọi MediCare</Text>
      </Pressable>
    </View>}
    <ScrollView ref={scroll} style={s.flex} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled" onContentSizeChange={()=>scroll.current?.scrollToEnd({animated:true})}>
      {!messages.length&&<View style={s.welcome}><Text style={s.title}>Bạn cần hỗ trợ gì?</Text><Text style={s.muted}>Hỏi về thuốc, lịch uống hoặc cách sử dụng ứng dụng.</Text>
        {suggestions.map(text=><Action key={text} label={text} onPress={()=>void send(text)} disabled={busy}/>)}
        <Action label="Bạn là ai?" onPress={()=>void send("Bạn là ai?")} disabled={busy}/></View>}
      {messages.map(m=><View key={m.id} style={[s.bubble,m.role==="user"?s.user:s.assistant]}>
        {m.role==="assistant"&&<Text style={s.source}>{m.source==="data"?"Hồ sơ · tại thời điểm hỏi":m.source==="ai"?"AI · nội dung đã kiểm soát":m.source==="conversation"?"Trò chuyện MediCare":"Hướng dẫn an toàn"}</Text>}
        <Text style={[s.message,m.role==="user"&&s.userText]}>{m.text}</Text>
        {m.role==="assistant"&&<View style={s.actions}>
          <Action label={speaking===m.id?"■ Dừng đọc":"▷ Nghe"} onPress={()=>void speak(m)}/>
          {m.schedule&&<Action label="Xem lịch" onPress={()=>router.push({pathname:"/medication-schedule",params:{seniorUid:scope.seniorUid}})}/>}
        </View>}
      </View>)}
      {busy&&<View style={s.row}><ActivityIndicator color={colors.primary}/><Text style={[s.muted,s.flex]}>Đang xử lý...</Text><Action label="Dừng" onPress={cancel}/></View>}
      {!!error&&<View style={s.error}><Text style={s.errorText}>{error}</Text><View style={s.actions}><Action label="Thử lại" disabled={busy||!last} onPress={()=>void send(last,true)}/><Action label="Đóng" onPress={()=>setError("")}/></View></View>}
    </ScrollView>
    {callActive?<View style={s.callPanel}>
      <Text style={s.callTitle}>Đang trò chuyện với MediCare</Text>
      <Text style={s.callStatus}>{callPhase==="listening"?"Đang lắng nghe. Bạn cứ nói tự nhiên.":callPhase==="transcribing"?"Đang nhận diện giọng nói...":callPhase==="thinking"?"MediCare đang suy nghĩ...":"MediCare đang trả lời. Bạn có thể nói chen ngang bất cứ lúc nào."}</Text>
      <View style={s.actions}>
        {(callPhase==="speaking"||callPhase==="thinking")&&<Action label="Ngắt lời" onPress={interruptCall}/>}
        <Pressable accessibilityRole="button" accessibilityLabel="Kết thúc cuộc gọi" onPress={endCall} style={s.endCallButton}><Text style={s.endCallText}>■  Kết thúc cuộc gọi</Text></Pressable>
      </View>
    </View>:<>
      {(recording||transcribing)&&<View style={s.voiceStatus}>
        {transcribing&&<ActivityIndicator size="small" color={colors.primary}/>}
        <Text style={s.muted}>{recording?"Đang ghi âm · tối đa 20 giây. Nhấn Dừng để chuyển thành chữ.":"Đang nhận diện tiếng Việt trên laptop..."}</Text>
        {transcribing&&<Action label="Hủy" onPress={()=>void discardVoice()}/>}
      </View>}
      <View style={s.composer}>
        <Pressable accessibilityRole="button" accessibilityLabel={recording?"Dừng ghi âm":"Ghi âm câu hỏi"} accessibilityHint="Ghi âm tối đa 20 giây; nội dung sẽ được chuyển thành chữ để bạn kiểm tra." disabled={busy||transcribing} onPress={()=>void (recording?stopRecording():startRecording())} style={[s.mic,recording&&s.micRecording,(busy||transcribing)&&s.disabled]}>
          <Text style={s.micText}>{recording?"■":"🎙"}</Text>
        </Pressable>
        <TextInput accessibilityLabel="Nhập câu hỏi" style={s.input} value={draft} onChangeText={setDraft} placeholder="Nhập hoặc nói câu hỏi..." placeholderTextColor={colors.muted} multiline maxLength={600}/>
        <Pressable accessibilityRole="button" accessibilityLabel="Gửi" disabled={busy||recording||transcribing||!draft.trim()} onPress={()=>void send(draft)} style={[s.send,(busy||recording||transcribing||!draft.trim())&&s.disabled]}><Text style={s.userText}>Gửi</Text></Pressable>
      </View>
      <Text style={s.privacy}>Bản thử nghiệm: âm thanh và câu trò chuyện được xử lý trên laptop qua Wi-Fi nội bộ, không gửi lên AI đám mây. Không nói mật khẩu, OTP hoặc thông tin định danh.</Text>
    </>}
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
  voiceStatus:{flexDirection:"row",alignItems:"center",justifyContent:"center",gap:8,paddingHorizontal:12,paddingVertical:6,backgroundColor:colors.surface},
  callPanel:{paddingHorizontal:16,paddingVertical:14,gap:8,backgroundColor:colors.surface,borderTopWidth:1,borderColor:colors.border},callTitle:{fontSize:18,fontWeight:"800",color:colors.text,textAlign:"center"},callStatus:{fontSize:15,lineHeight:22,color:colors.primaryDark,textAlign:"center"},
  callEntry:{paddingHorizontal:14,paddingVertical:10,gap:8,backgroundColor:colors.surface},callEntryText:{fontSize:14,color:colors.muted,textAlign:"center"},callStartButton:{minHeight:60,alignItems:"center",justifyContent:"center",borderRadius:16,backgroundColor:colors.primary},callStartText:{fontSize:19,fontWeight:"800",color:colors.white},endCallButton:{minHeight:52,minWidth:180,alignItems:"center",justifyContent:"center",paddingHorizontal:18,borderRadius:16,backgroundColor:"#FCE8E8"},endCallText:{fontSize:16,fontWeight:"800",color:"#9B2525"},
  composer:{flexDirection:"row",alignItems:"flex-end",gap:8,padding:10,backgroundColor:colors.surface,borderTopWidth:1,borderColor:colors.border},
  mic:{minHeight:48,minWidth:48,alignItems:"center",justifyContent:"center",borderRadius:14,backgroundColor:colors.soft,borderWidth:1,borderColor:colors.border},
  micRecording:{backgroundColor:"#FCE8E8",borderColor:"#D94B4B"},
  micText:{fontSize:21,color:colors.primaryDark,fontWeight:"800"},
  input:{flex:1,minHeight:48,maxHeight:100,padding:12,borderWidth:1,borderColor:colors.border,borderRadius:14,color:colors.text,fontSize:16,backgroundColor:colors.background},
  send:{minHeight:48,minWidth:56,alignItems:"center",justifyContent:"center",borderRadius:14,backgroundColor:colors.primary},privacy:{textAlign:"center",fontSize:10,color:colors.muted,paddingBottom:5,paddingHorizontal:12,backgroundColor:colors.surface}
});
