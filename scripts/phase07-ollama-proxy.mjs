// Development only: HTTP on trusted Wi-Fi, fixed public topics, no personal data.
import { createServer } from "node:http";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { networkInterfaces } from "node:os";
import { topics, isTopic } from "../src/features/ai/policy.ts";

const PORT = Number(process.env.MEDICARE_AI_PROXY_PORT || 8765);
const MODEL = "qwen3:4b-instruct";
const TOKEN = randomBytes(32).toString("base64url");
const OLLAMA_URL = "http://127.0.0.1:11434";
let inFlight = false;
let recent = [];
if (!Number.isInteger(PORT) || PORT < 1024 || PORT > 65535) throw new Error("Invalid port");

function isPrivateIPv4(value) {
  const parts=value?.replace(/^::ffff:/,"").split(".").map(Number);
  if (!parts || parts.length!==4 || parts.some(n=>!Number.isInteger(n)||n<0||n>255)) return false;
  const [a,b]=parts;
  return a===10||a===127||(a===172&&b>=16&&b<=31)||(a===192&&b===168);
}
function send(res,status,value) {
  if (res.destroyed || res.headersSent) return;
  res.writeHead(status,{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"});
  res.end(JSON.stringify(value));
}
function authorized(header) {
  if(typeof header!=="string"||!header.startsWith("Bearer ")) return false;
  const a=Buffer.from(header.slice(7)), b=Buffer.from(TOKEN);
  return a.length===b.length&&timingSafeEqual(a,b);
}
async function readBody(req) {
  let size=0; const chunks=[];
  for await(const chunk of req) {
    size+=chunk.length;
    if(size>1024) throw new Error("payload-too-large");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}
async function handle(req,res) {
  if(!isPrivateIPv4(req.socket.remoteAddress)) return send(res,403,{error:"private-network-only"});
  if(req.method==="GET"&&req.url==="/health") return send(res,200,{ok:true,service:"medicare-ai-local-proxy"});
  if(req.method!=="POST"||req.url!=="/api/chat") return send(res,404,{error:"not-found"});
  if(!authorized(req.headers.authorization)) return send(res,401,{error:"unauthorized"});
  if(!String(req.headers["content-type"]||"").toLowerCase().includes("application/json")) return send(res,415,{error:"application-json-required"});
  let body;
  try { body=await readBody(req); } catch { return send(res,400,{error:"invalid-body"}); }
  if(!body||Object.keys(body).length!==1||!isTopic(body.topic)) return send(res,400,{error:"invalid-topic"});
  const now=Date.now();
  recent=recent.filter(t=>now-t<60000);
  if(inFlight||recent.length>=12) return send(res,429,{error:"busy"});
  recent.push(now); inFlight=true;
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),90000);
  const onClose=()=>{if(!res.writableEnded) controller.abort();};
  res.on("close",onClose);
  try {
    const candidates=topics[body.topic];
    const upstream=await fetch(OLLAMA_URL+"/api/chat",{
      method:"POST",redirect:"error",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({model:MODEL,stream:false,keep_alive:"5m",
        messages:[{role:"system",content:"Bạn là trợ lý MediCare. Chọn đúng một câu trả lời tiếng Việt trong danh sách đã duyệt. Chỉ xuất số 1 hoặc 2, không thêm nội dung."},
          {role:"user",content:"Chủ đề công khai: "+body.topic+"\nChọn một câu:\n"+candidates.map((v,i)=>(i+1)+". "+v).join("\n")}],
        options:{num_ctx:2048,num_predict:8,temperature:0.2}}),
      signal:controller.signal,
    });
    if(!upstream.ok) return send(res,503,{error:"local-model-unavailable"});
    const data=await upstream.json();
    const choice=typeof data?.message?.content==="string"?data.message.content.trim():"";
    const reply=/^[12]$/.test(choice)?candidates[Number(choice)-1]:null;
    if(!reply) return send(res,502,{error:"unapproved-model-response"});
    send(res,200,{ok:true,model:MODEL,reply});
  } catch { send(res,503,{error:"local-model-unavailable"}); }
  finally { clearTimeout(timer);res.off("close",onClose);inFlight=false; }
}
const server=createServer((req,res)=>{void handle(req,res).catch(()=>send(res,500,{error:"internal-error"}));});
server.requestTimeout=15000;
server.headersTimeout=10000;
server.on("error",e=>{console.error("Proxy startup failed:",e.message);process.exitCode=1;});
server.listen(PORT,"0.0.0.0",()=>{
  console.log("MediCare AI local proxy — fixed public topics only.");
  for(const [name,items] of Object.entries(networkInterfaces())) for(const item of items||[]) {
    if(item.family==="IPv4"&&!item.internal&&isPrivateIPv4(item.address)) console.log(name+": http://"+item.address+":"+PORT+"/health");
  }
  console.log("Model:",MODEL);
  console.log("Temporary development token (do not share; changes on restart):\n"+TOKEN);
  console.log("Trusted LAN only. No personal data, Firebase tokens or raw questions. Do not expose to Internet.");
});
process.on("SIGINT",()=>server.close(()=>process.exit(0)));
