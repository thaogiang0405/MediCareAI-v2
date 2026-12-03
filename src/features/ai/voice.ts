import { File } from "expo-file-system";
import { fetch as expoFetch } from "expo/fetch";

const voiceUrl=(process.env.EXPO_PUBLIC_MEDICARE_VOICE_URL??"").trim().replace(/\/+$/,"");
const voiceToken=(process.env.EXPO_PUBLIC_MEDICARE_VOICE_TOKEN??"").trim();

export function getVoiceSetupError():string|null {
  if(!__DEV__) return "Nhận diện giọng nói qua laptop chỉ dùng trong bản thử nghiệm.";
  const match=/^https:\/\/(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3}):8766$/.exec(voiceUrl);
  if(!match) return "Cần cấu hình HTTPS của máy chủ Whisper trong .env.";
  const [a,b,c,d]=match.slice(1).map(Number);
  const privateIp=a===10||(a===172&&b>=16&&b<=31)||(a===192&&b===168);
  if([a,b,c,d].some(n=>n>255)||!privateIp) return "Whisper chỉ được kết nối qua IP riêng trong mạng LAN.";
  if(!/^[A-Za-z0-9_-]{43}$/.test(voiceToken)) return "Cần cập nhật token Whisper trong .env.";
  return null;
}

export async function transcribeVoice(uri:string,signal:AbortSignal,trimStartMs=0):Promise<string> {
  const setup=getVoiceSetupError();
  if(setup) throw new Error("voice-not-configured");
  const file=new File(uri);
  try {
    if(!file.exists||file.size<1024) throw new Error("voice-empty");
    if(file.size>6*1024*1024) throw new Error("voice-too-large");
    const response=await expoFetch(voiceUrl+"/api/transcribe",{
      method:"POST",
      headers:{
        "Content-Type":"audio/mp4",
        Authorization:"Bearer "+voiceToken,
        ...(trimStartMs>0?{"X-Audio-Start-Seconds":String(Math.max(0,trimStartMs/1000))}:{})
      },
      body:file,
      signal,
      redirect:"error",
    });
    if(response.status===401) throw new Error("voice-unauthorized");
    if(response.status===413) throw new Error("voice-too-long");
    if(response.status===422) throw new Error("voice-no-speech");
    if(response.status===429) throw new Error("voice-busy");
    if(!response.ok) throw new Error("voice-unavailable");
    const payload=await response.json() as {ok?:unknown;text?:unknown;language?:unknown};
    const text=typeof payload.text==="string"?payload.text.trim():"";
    if(payload.ok!==true||payload.language!=="vi"||!text||text.length>600) throw new Error("voice-invalid-response");
    return text;
  } finally {
    try{file.delete();}catch{}
  }
}

export function voiceErrorMessage(error:unknown):string {
  const code=error instanceof Error?error.message:"";
  if(code==="voice-not-configured") return getVoiceSetupError()??"Chưa cấu hình Whisper.";
  if(code==="voice-unauthorized") return "Token Whisper đã thay đổi. Cập nhật .env rồi mở lại Expo.";
  if(code==="voice-too-long") return "Âm thanh vượt giới hạn kỹ thuật 100 giây hoặc 6 MB. Hãy thử lại.";
  if(code==="voice-too-large") return "Tệp ghi âm quá lớn. Hãy nói ngắn hơn.";
  if(code==="voice-no-speech"||code==="voice-empty") return "Chưa nhận diện được giọng nói. Hãy nói rõ hơn rồi thử lại.";
  if(code==="voice-busy") return "Whisper đang xử lý yêu cầu khác. Vui lòng thử lại sau.";
  if(code==="voice-invalid-response") return "Whisper trả về nội dung không hợp lệ. Hãy thử ghi âm lại.";
  return "Không kết nối được Whisper qua HTTPS. Kiểm tra Wi-Fi, chứng chỉ iPhone và máy chủ trên laptop.";
}
