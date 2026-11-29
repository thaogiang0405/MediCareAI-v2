import { collection, doc, getDocFromServer, getDocsFromServer, query, Timestamp, where } from "firebase/firestore";
import { services } from "@/lib/firebase";
import type { Profile } from "@/features/profile/profile";
import { buildDoses, doseStatus, doseTime, isScheduleMedication, shiftDate, validDate, vietnamDate, type Dose } from "@/features/medication/schedule";
import type { DataIntent } from "./policy";

export type AssistantScope = { seniorUid: string; connectionId?: string };
export type DataAnswer = { text: string; schedule?: boolean };

function database(profile: Profile) {
  if (!services || services.auth.currentUser?.uid !== profile.uid) throw new Error("assistant-access");
  return services.db;
}

async function assertScope(profile: Profile, scope: AssistantScope) {
  const db = database(profile);
  if (profile.role === "senior") {
    if (profile.uid !== scope.seniorUid) throw new Error("assistant-access");
    return;
  }
  if (!scope.connectionId || !scope.seniorUid) throw new Error("assistant-access");
  const pair = await getDocFromServer(doc(db,"connectionPairs",profile.uid,"seniors",scope.seniorUid));
  const connection = await getDocFromServer(doc(db,"connections",scope.connectionId));
  if (!pair.exists() || pair.data().status !== "connected" || pair.data().connectionId !== scope.connectionId ||
      !connection.exists() || connection.data().status !== "connected" ||
      connection.data().familyUid !== profile.uid || connection.data().seniorUid !== scope.seniorUid) {
    throw new Error("assistant-access");
  }
  database(profile);
}

function line(d: Dose, confirmed: boolean, now: number) {
  return d.time + " — " + d.medication.name + " · " + d.medication.dosage + " " + d.medication.dosageUnit
    + " (" + (confirmed ? "Đã xác nhận" : doseStatus(d,false,now)) + ")";
}
function excerpt(lines: string[], limit=8) {
  return lines.slice(0,limit).join("\n") + (lines.length>limit ? "\n… Còn " + (lines.length-limit) + " mục. Mở màn hình liên quan để xem đầy đủ." : "");
}
export async function readAssistantData(profile: Profile, scope: AssistantScope, action: DataIntent): Promise<DataAnswer> {
  const db = database(profile);
  await assertScope(profile,scope);
  const base = collection(db,"elderlyProfiles",scope.seniorUid,"medications");
  const now = Date.now(), today = vietnamDate(now);
  const heading = "Theo hồ sơ ngày " + today.split("-").reverse().join("/") + ":\n";
  let result: DataAnswer;
  if(action === "connections") {
    const snapshots = await getDocsFromServer(query(collection(db,"connections"),where(profile.role==="senior"?"seniorUid":"familyUid","==",profile.uid)));
    const names = snapshots.docs.filter(d=>d.data().status==="connected" && (profile.role==="senior" || d.id===scope.connectionId))
      .map(d=>String(profile.role==="senior"?d.data().familyDisplayName:d.data().seniorDisplayName));
    result={text:names.length?"Kết nối đang hoạt động: "+names.length+".\n"+excerpt(names):"Chưa có kết nối đang hoạt động."};
  } else if(action==="requests") {
    const requests=await getDocsFromServer(query(collection(db,"elderlyProfiles",scope.seniorUid,"medicationRequests"),
      where(profile.role==="family"?"requestedByUid":"ownerUid","==",profile.role==="family"?profile.uid:scope.seniorUid)));
    const rows=requests.docs.map(d=>d.data()).filter(d=>d.ownerUid===scope.seniorUid && (profile.role==="senior"||d.requestedByUid===profile.uid));
    const pending=rows.filter(d=>d.status==="pending").length, approved=rows.filter(d=>d.status==="approved").length, rejected=rows.filter(d=>d.status==="rejected").length;
    result={text:"Đề xuất thuốc"+(profile.role==="family"?" do bạn gửi":"")+" từ hồ sơ:\nChờ duyệt: "+pending+" · Đã duyệt: "+approved+" · Từ chối: "+rejected+"."};
  } else {
    const snap=await getDocsFromServer(base);
    const active=snap.docs.map(d=>({...d.data(),id:d.id})).filter(d=> {
      const v=d as Record<string,unknown>;
      return v.ownerUid===scope.seniorUid && v.status==="active";
    });
    const complete=active.filter(isScheduleMedication);
    const incomplete=active.length-complete.length;
    const warning=incomplete ? "\nLưu ý: "+incomplete+" hồ sơ thuốc đang hoạt động thiếu thông tin hợp lệ; không suy ra lịch hoặc liều." : "";
    if(action==="medications") {
      const current=active.filter(d=>{
        const v=d as Record<string,unknown>;
        return typeof v.name==="string" && !!v.name.trim() && typeof v.startDate==="string" && typeof v.endDate==="string"
          && (!v.startDate || (validDate(v.startDate)&&v.startDate<=today)) && (!v.endDate || (validDate(v.endDate)&&v.endDate>=today));
      });
      result={text:heading+"Có "+current.length+" mục thuốc đang sử dụng trong ngày theo hồ sơ."+ (current.length?"\n"+excerpt(current.map(d=>String((d as Record<string,unknown>).name))):"")+warning, schedule:true};
    } else {
      const logs=await getDocsFromServer(query(collection(db,"elderlyProfiles",scope.seniorUid,"medicationIntakeLogs"),
        where("takenAt",">=",Timestamp.fromMillis(doseTime(today,"00:00"))),
        where("takenAt","<",Timestamp.fromMillis(doseTime(shiftDate(today,1),"00:00")))));
      const doses=buildDoses(complete,today);
      const confirmed=new Set(logs.docs.filter(d=>d.data().ownerUid===scope.seniorUid && d.data().scheduledDate===today).map(d=>d.id));
      const done=doses.filter(d=>confirmed.has(d.id)), pending=doses.filter(d=>!confirmed.has(d.id));
      const overdue=pending.filter(d=>doseStatus(d,false,now)==="Quá giờ — chưa xác nhận");
      const next=pending.find(d=>d.at>=now);
      let text:string;
      if(action==="next") text=next?"Liều tiếp theo hôm nay: "+line(next,false,now):"Không còn liều sắp tới trong lịch hôm nay.";
      else if(action==="confirmed") text="Đã xác nhận "+done.length+"/"+doses.length+" liều."+ (done.length?"\n"+excerpt(done.map(d=>line(d,true,now))):"");
      else if(action==="pending") text="Còn "+pending.length+" liều chưa xác nhận."+ (pending.length?"\n"+excerpt(pending.map(d=>line(d,false,now))):"");
      else if(action==="overdue") text="Có "+overdue.length+" liều quá giờ chưa xác nhận."+ (overdue.length?"\n"+excerpt(overdue.map(d=>line(d,false,now))):"");
      else text="Tổng "+doses.length+" liều · Đã xác nhận "+done.length+" · Chưa xác nhận "+pending.length+"."+ (doses.length?"\n"+excerpt(doses.map(d=>line(d,confirmed.has(d.id),now))):"");
      result={text:heading+text+warning+"\nChưa xác nhận không đồng nghĩa với chưa uống.",schedule:true};
    }
  }
  await assertScope(profile,scope);
  database(profile);
  if(vietnamDate()!==today && action!=="requests" && action!=="connections") throw new Error("assistant-date-changed");
  return result;
}
