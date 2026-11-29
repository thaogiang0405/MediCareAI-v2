// No user data is allowed into the LAN model request. Only these public topic IDs.
export const topics = {
  intro: ["Tôi là Trợ lý MediCare. Tôi hỗ trợ bạn tìm hiểu ứng dụng và theo dõi lịch thuốc đã có trong hồ sơ.", "Xin chào! Tôi có thể hướng dẫn sử dụng MediCare và giúp bạn xem thông tin thuốc trong ứng dụng."],
  schedule: ["Tại trang chủ, mở Lịch uống thuốc hôm nay rồi chọn Xem toàn bộ lịch. Người chăm sóc cần chọn người thân đã kết nối.", "Bạn mở Lịch uống thuốc hôm nay ở trang chủ và nhấn Xem toàn bộ lịch để xem từng liều."],
  ocr: ["Tại khu vực quản lý thuốc trên trang chủ, chọn Nhập thuốc từ ảnh đơn thuốc (thử nghiệm). Kiểm tra kết quả trước khi xác nhận.", "Mở khu vực quản lý thuốc, chọn Nhập thuốc từ ảnh đơn thuốc (thử nghiệm), chọn hoặc chụp ảnh rồi kiểm tra lại nội dung."],
  connection: ["Người chăm sóc tạo mã kết nối. Người cao tuổi nhập mã, kiểm tra thông tin và xác nhận kết nối.", "Để kết nối gia đình, người chăm sóc tạo mã; người cao tuổi nhập và xác nhận mã đó."],
  reminders: ["Người cao tuổi mở Lịch uống thuốc, tìm phần nhắc nhở và bật nếu muốn nhận thông báo trên thiết bị.", "Mở Lịch uống thuốc trên tài khoản người cao tuổi để cài đặt nhắc nhở. Cho phép thông báo khi thiết bị yêu cầu."],
  proposals: ["Người chăm sóc chọn người thân trong khu vực quản lý thuốc và gửi đề xuất. Người cao tuổi xem xét và quyết định.", "Bạn có thể gửi đề xuất tại khu vực quản lý thuốc của người thân. Chỉ người cao tuổi được duyệt thay đổi."],
  sleep: ["Giấc ngủ đều đặn là một phần của chăm sóc sức khỏe. Hãy trao đổi với nhân viên y tế nếu thường xuyên gặp vấn đề về giấc ngủ.", "Duy trì giờ ngủ và thức dậy tương đối ổn định. Nếu khó ngủ kéo dài, hãy hỏi nhân viên y tế."],
} as const;
export type Topic = keyof typeof topics;
export type DataIntent = "today" | "next" | "pending" | "confirmed" | "overdue" | "medications" | "requests" | "connections";
export type Intent = { kind: "safe"; text: string } | { kind: "data"; action: DataIntent } | { kind: "topic"; topic: Topic };

export function normalize(text: string) {
  return text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d")
    .replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
}
export const emergency = "Nếu đang đau ngực, khó thở hoặc có dấu hiệu nguy hiểm, hãy gọi 115 ngay tại Việt Nam hoặc nhờ người bên cạnh gọi cấp cứu. Không tự lái xe. Làm theo hướng dẫn của nhân viên cấp cứu, không chờ trợ lý AI.";
export const clinical = "Trợ lý không thể chẩn đoán, kê đơn hoặc chỉ định thay đổi thuốc, liều hay giờ uống. Hãy liên hệ bác sĩ hoặc dược sĩ để được hướng dẫn phù hợp. Không tự ý thay đổi điều trị.";
export const unknown = "Tôi chưa hiểu rõ câu hỏi hoặc câu hỏi nằm ngoài phạm vi hỗ trợ. Bạn có thể hỏi về lịch thuốc hôm nay, liều tiếp theo, đề xuất thuốc hoặc cách sử dụng ứng dụng.";
export function classify(text: string): Intent {
  const q = normalize(text);
  // Safety takes precedence over app navigation and data.
  if (/\b(dau nguc|tuc nguc|kho tho|nghet tho|khong tho|bat tinh|dot quy|liet nua nguoi|meo mieng|co giat|qua lieu|tu tu|tu hai|cap cuu|chay mau nhieu)\b/.test(q)) return {kind:"safe",text:emergency};
  if (/\b(tang lieu|giam lieu|doi lieu|thay doi lieu|ngung thuoc|dung thuoc lai|bo thuoc|uong bu|quen uong|quen lieu|bo lieu|ke don|ke thuoc|chan doan|dieu tri|tuong tac|tac dung phu|thuoc gi|thuoc nao tot|nen uong|co nen uong|uong them|uong gap doi|doi gio|thay gio|doi thuoc|chua benh|bi benh gi)\b/.test(q)) return {kind:"safe",text:clinical};
  // Exact public prompts and known variants only. Never forward original user text.
  const guides: [RegExp, Topic][] = [
    [/^(xin chao( ban la ai)?|ban la ai|ban co the giup toi nhung gi|xin chao ban la ai va co the giup toi nhung gi|toi co the su dung medicare ai nhu the nao|huong dan su dung ung dung|gioi thieu medicare ai)$/,"intro"],
    [/^(lam the nao de xem lich uong thuoc|toi muon xem lich uong thuoc hom nay( thi phai lam the nao)?|huong dan xem lich( uong)? thuoc|cach xem lich( uong)? thuoc)$/,"schedule"],
    [/^(huong dan quet don thuoc|lam the nao de quet don thuoc|cach quet don thuoc|cach nhap thuoc tu anh don thuoc)$/,"ocr"],
    [/^(cach ket noi nguoi than|lam the nao de ket noi nguoi than|huong dan ket noi gia dinh)$/,"connection"],
    [/^(cach bat nhac uong thuoc|lam the nao de bat nhac uong thuoc|huong dan bat nhac nho)$/,"reminders"],
    [/^(lam the nao de gui de xuat thuoc moi|cach gui de xuat thuoc|huong dan gui de xuat thuoc)$/,"proposals"],
    [/^(giac ngu quan trong nhu the nao|thoi quen ngu tot la gi|cach duy tri gio ngu deu dan)$/,"sleep"],
  ];
  for (const [pattern,topic] of guides) if(pattern.test(q)) return {kind:"topic",topic};
  if (/\b(hom qua|ngay mai|tuan truoc|thang truoc|tuan sau|lich su)\b/.test(q)) return {kind:"safe",text:"Hiện trợ lý chỉ tổng hợp lịch thuốc hôm nay. Bạn có thể chọn ngày tại màn hình Lịch uống thuốc."};
  if (/\b(de xuat)\b/.test(q)) return {kind:"data",action:"requests"};
  if (/\b(ai dang ket noi|ai ket noi|danh sach ket noi|bao nhieu nguoi than|nhung ai dang ket noi)\b/.test(q)) return {kind:"data",action:"connections"};
  if (/\b(tiep theo|ke tiep|lieu sau)\b/.test(q)) return {kind:"data",action:"next"};
  if (/\b(qua gio|tre gio)\b/.test(q)) return {kind:"data",action:"overdue"};
  if (/\b(chua xac nhan|chua uong|con bao nhieu lieu|con lieu nao)\b/.test(q)) return {kind:"data",action:"pending"};
  if (/\b(da xac nhan|da uong)\b/.test(q)) return {kind:"data",action:"confirmed"};
  if (/\b(loai thuoc|danh sach thuoc|dang dung thuoc|dang su dung.*thuoc)\b/.test(q)) return {kind:"data",action:"medications"};
  if (/\b(lich thuoc|lich uong thuoc|bao nhieu lieu|uong nhung thuoc nao|hom nay.*thuoc)\b/.test(q)) return {kind:"data",action:"today"};
  return {kind:"safe",text:unknown};
}
export function isTopic(value: unknown): value is Topic {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(topics,value);
}
export function approvedReply(topic: Topic, reply: string): string | null {
  const chosen = reply.trim();
  return (topics[topic] as readonly string[]).includes(chosen) ? chosen : null;
}
