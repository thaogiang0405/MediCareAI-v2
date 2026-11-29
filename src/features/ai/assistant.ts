import { approvedReply, type Topic } from "./policy";
const proxyUrl=(process.env.EXPO_PUBLIC_MEDICARE_AI_PROXY_URL??"").trim().replace(/\/+$/,"");
const proxyToken=(process.env.EXPO_PUBLIC_MEDICARE_AI_PROXY_TOKEN??"").trim();
export function getAssistantSetupError():string|null {
  if(!__DEV__) return "AI qua mạng nội bộ chỉ hỗ trợ bản thử nghiệm.";
  const match=/^http:\/\/(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3}):(\d{1,5})$/.exec(proxyUrl);
  if(!match) return "Cần cấu hình địa chỉ proxy IPv4 nội bộ trong .env.";
  const [a,b,c,d,port]=match.slice(1).map(Number);
  if([a,b,c,d].some(n=>n>255)||port<1024||port>65535||!(a===10||(a===172&&b>=16&&b<=31)||(a===192&&b===168))) return "Chỉ hỗ trợ địa chỉ proxy mạng LAN riêng.";
  if(!/^[A-Za-z0-9_-]{43}$/.test(proxyToken)) return "Cần cập nhật token thử nghiệm của proxy trong .env.";
  return null;
}
export async function sendAssistantTopic(topic:Topic,signal:AbortSignal):Promise<string> {
  if(getAssistantSetupError()) throw new Error("assistant-not-configured");
  const response=await fetch(proxyUrl+"/api/chat",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+proxyToken},body:JSON.stringify({topic}),signal,redirect:"error"});
  if(response.status===401) throw new Error("assistant-unauthorized");
  if(response.status===429) throw new Error("assistant-busy");
  if(!response.ok) throw new Error("assistant-unavailable");
  const result=await response.json() as {reply?:unknown};
  const reply=typeof result.reply==="string"?approvedReply(topic,result.reply):null;
  if(!reply) throw new Error("assistant-unavailable");
  return reply;
}
export function assistantErrorMessage(error:unknown):string {
  const code=error instanceof Error?error.message:"";
  if(code==="assistant-not-configured") return getAssistantSetupError()??"Chưa cấu hình AI.";
  if(code==="assistant-unauthorized") return "Token proxy đã thay đổi. Cập nhật .env rồi mở lại Expo.";
  if(code==="assistant-busy") return "AI đang bận. Vui lòng thử lại sau.";
  return "Chưa nhận được câu trả lời AI hợp lệ. Kiểm tra laptop, Ollama và proxy rồi thử lại.";
}
