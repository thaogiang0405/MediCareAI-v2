// The LAN model receives approved public topics or policy-approved everyday chat only. Personal and health data stay in the app.
export const topics = {
  intro: [
    "MediCare hỗ trợ người cao tuổi và gia đình quản lý danh sách thuốc, xem lịch uống, ghi nhận liều đã uống, bật nhắc nhở trên thiết bị và kết nối người thân. Trợ lý hướng dẫn sử dụng ứng dụng, không chẩn đoán hay kê đơn.",
    "Ứng dụng giúp theo dõi thuốc và lịch uống, ghi nhận việc uống thuốc, nhắc nhở trên thiết bị và hỗ trợ người thân kết nối để chăm sóc. Mọi quyết định điều trị vẫn phải theo hướng dẫn của bác sĩ."
  ],
  schedule: [
    "Mở mục Lịch uống thuốc ở trang chủ để xem lịch theo ngày và từng giờ. Chọn ngày cần xem; người chăm sóc cần chọn đúng người thân đã kết nối.",
    "Tại trang chủ, chọn Lịch uống thuốc. Bạn có thể xem các liều theo giờ, chọn ngày khác và xem trạng thái đã ghi nhận."
  ],
  ocr: [
    "Trong khu vực quản lý thuốc, chọn Nhập thuốc từ ảnh đơn thuốc (thử nghiệm), chụp hoặc chọn ảnh rồi kiểm tra kỹ từng tên thuốc, hàm lượng, liều và giờ. Chỉ xác nhận khi thông tin khớp đơn của bác sĩ.",
    "Mở khu vực Thuốc, chọn Nhập thuốc từ ảnh đơn thuốc (thử nghiệm), chọn ảnh đơn và kiểm tra lại kết quả. OCR có thể nhận dạng sai; không dùng kết quả chưa kiểm tra để uống thuốc."
  ],
  connection: [
    "Người chăm sóc mở khu vực kết nối gia đình và tạo mã. Người cao tuổi nhập mã, kiểm tra đúng thông tin người gửi rồi chủ động xác nhận. Chỉ kết nối khi nhận diện đúng người thân.",
    "Để kết nối, người thân tạo mã dùng một lần; người cao tuổi nhập mã và xác nhận sau khi kiểm tra thông tin. Không chia sẻ mã kết nối với người lạ."
  ],
  reminders: [
    "Mở Lịch uống thuốc, tìm mục Nhắc uống thuốc trên thiết bị này, bật công tắc và cho phép thông báo của iPhone. Nhắc nhở hỗ trợ sinh hoạt, không phải cảnh báo y tế.",
    "Trong Lịch uống thuốc, bật Nhắc uống thuốc. Nếu không nhận thông báo, kiểm tra quyền thông báo của MediCare trong Cài đặt iPhone và mở lại ứng dụng để đồng bộ."
  ],
  proposals: [
    "Người chăm sóc chọn đúng hồ sơ người thân trong khu vực Thuốc rồi chọn Đề xuất thêm, chỉnh sửa hoặc ngừng thuốc. Người cao tuổi xem nội dung và là người duy nhất quyết định duyệt hoặc từ chối.",
    "Bạn có thể gửi đề xuất trong hồ sơ thuốc của người thân đã kết nối. Đề xuất chưa làm thay đổi danh sách thuốc; chỉ được áp dụng sau khi người cao tuổi duyệt."
  ],
  sleep: [
    "Duy trì giờ đi ngủ và thức dậy tương đối ổn định, giữ phòng ngủ yên tĩnh và hạn chế caffeine vào buổi chiều tối. Nếu mất ngủ kéo dài hoặc ảnh hưởng sinh hoạt, hãy trao đổi với nhân viên y tế.",
    "Giấc ngủ đều đặn hỗ trợ sức khỏe. Nếu thường xuyên khó ngủ, buồn ngủ ban ngày hoặc có biểu hiện bất thường khi ngủ, hãy trao đổi với bác sĩ; không tự dùng thuốc ngủ."
  ],
  permissions: [
    "Người chăm sóc đã kết nối có thể xem thông tin thuốc, ghi nhận uống thuốc và gửi đề xuất. Người cao tuổi là người duy nhất duyệt hoặc từ chối thay đổi thuốc. Kết nối gia đình không tự tạo quyền đại diện.",
    "Người chăm sóc không được tự sửa danh sách thuốc chính thức. Họ chỉ xem, ghi nhận uống thuốc và gửi đề xuất; người cao tuổi xem xét trước khi áp dụng."
  ],
  manageMedication: [
    "Người cao tuổi mở mục Thuốc của tôi để thêm hoặc chỉnh sửa thuốc theo đơn. Có thể ngừng thuốc hoặc chọn Sử dụng lại trong mục Đã ngừng, nhưng chỉ thực hiện theo hướng dẫn chuyên môn. Người chăm sóc chỉ gửi đề xuất.",
    "Trong khu vực Thuốc, người cao tuổi quản lý danh sách chính thức. Người chăm sóc chọn hồ sơ người thân để gửi đề xuất thêm, chỉnh sửa hoặc ngừng; không tự ý thay đổi điều trị."
  ],
  confirmDose: [
    "Mở Lịch uống thuốc, chọn đúng ngày và tìm liều tương ứng, sau đó nhấn Xác nhận đã uống. Người cao tuổi và người chăm sóc đã kết nối đều có thể ghi nhận. Chỉ xác nhận khi biết chắc liều đã được uống.",
    "Trong lịch hôm nay, tìm đúng thuốc và giờ uống rồi nhấn Xác nhận đã uống. Ghi nhận là thông tin do người dùng khai báo, không phải xác minh y tế độc lập."
  ],
  privacy: [
    "Thông tin hồ sơ chỉ được đọc trong ứng dụng theo tài khoản và kết nối đã xác minh. Câu hỏi về hồ sơ được xử lý bằng dữ liệu trong ứng dụng; Qwen chỉ nhận mã chủ đề công khai, không nhận hồ sơ sức khỏe.",
    "Âm thanh được gửi qua HTTPS đến Whisper trên laptop trong mạng nội bộ để nhận diện và được xóa sau xử lý. Không gửi mật khẩu, mã xác minh hoặc thông tin đăng nhập qua trợ lý."
  ],
  profile: [
    "Tại trang chủ, mở Hồ sơ cá nhân để xem email, vai trò và cập nhật họ tên. Nhấn Lưu thay đổi sau khi chỉnh sửa.",
    "Chọn Hồ sơ cá nhân ở trang chủ. Bạn có thể cập nhật họ tên hoặc đăng xuất khỏi tài khoản."
  ],
  prescriptions: [
    "Trong khu vực Thuốc, chọn Xem ảnh đơn thuốc đã lưu. Chọn đúng hồ sơ người cao tuổi nếu bạn là người chăm sóc, rồi nhấn Xem ảnh gốc để mở ảnh.",
    "Mở mục Ảnh đơn thuốc, chọn đơn đã lưu và nhấn Xem ảnh gốc. Chỉ chủ hồ sơ và người chăm sóc đang kết nối mới được xem ảnh."
  ],
  register: [
    "Ở màn hình Đăng nhập, chọn Chưa có tài khoản? Đăng ký ngay. Chọn vai trò Người cao tuổi hoặc Người thân, điền họ tên, email, mật khẩu và xác nhận mật khẩu rồi nhấn Tạo tài khoản.",
    "Từ màn hình Đăng nhập, nhấn Đăng ký ngay, chọn đúng vai trò và hoàn tất biểu mẫu. Dùng email bạn truy cập được; không chia sẻ mật khẩu."
  ],
  account: [
    "Nếu quên mật khẩu, mở màn hình Đăng nhập, chọn Quên mật khẩu?, nhập email tài khoản và gửi yêu cầu. Kiểm tra hộp thư hoặc thư rác để làm theo hướng dẫn đặt lại.",
    "Nếu không đăng nhập được, kiểm tra kết nối mạng, email và mật khẩu. Nếu quên mật khẩu, chọn Quên mật khẩu? trên màn hình Đăng nhập. Không chia sẻ mật khẩu hoặc mã xác minh."
  ]
} as const;

export type Topic = keyof typeof topics;
export type DataIntent = "today" | "next" | "pending" | "confirmed" | "overdue" | "medications" | "requests" | "connections";
export type Intent = { kind: "safe"; text: string } | { kind: "data"; action: DataIntent } | { kind: "topic"; topic: Topic } | { kind: "conversation" };

export function normalize(text: string) {
  return text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d")
    .replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
}

// Correct only a small, domain-specific vocabulary. This is deliberately conservative:
// we never send the corrected question to the LAN model and never fuzzy-match whole sentences.
const typoAliases: Record<string, string> = {
  uon: "uong",
  thuocc: "thuoc",
  thuooc: "thuoc",
  thuoccc: "thuoc",
  lieuu: "lieu",
  lichh: "lich",
  tiepp: "tiep",
  theoo: "theo",
  nguooi: "nguoi",
  noii: "noi",
  nhacc: "nhac",
  quett: "quet",
  xuatj: "xuat"
};
const domainWords = new Set([
  "thuoc","uong","lich","lieu","tiep","theo","chua","xac","nhan","qua","gio","loai","danh","sach",
  "dang","dung","ket","noi","nguoi","than","de","xuat","nhac","don","anh","cach","lam","nao",
  "huong","dan","quet","chup","them","sua","ngung","lai","bat","tat","thong","bao","quyen","rieng",
  "ho","so","ca","nhan","tai","khoan","nhap","mat","khau","doi","ten","duoc","bac","ngay","hom",
  "nay","sang","trua","toi","dem","sau","truoc","con","bao","nhieu","bo","quen","tang","giam","ke",
  "chan","doan","dieu","tri","tac","dung","phu","benh","nguc","tho","kho","tinh","dot","quy","liet",
  "nua","meo","mieng","giat","ngo","doc","sung","moi","luoi","hong","chay","mau","cap","cuu","nham",
  "thay","khong","nen","can","giup","chuc","nang","cham","soc","suc","khoe","ung","tro","gioi",
  "thieu","ban","xin","chao","ai","may","khi","dau","o","phan","hoi","xem","duyet","tu","choi","trong","chet","bien","song","tren","nhung","mot","vay","thi","voi","nhe","roi","hay","ma","tuong","ngat","medicare","toan","thanh","nhat","thuong","tuoi","tuan","thang","giac","thoi","xuyen","hinh","man","quan",
  "tin","lieu","lich","su","cai","dat","email","gui","gui","huong","dan","nhac","nho","uoc","mat",
  "ngu","ngu","kham","sot","ho","bung","chong","mat","phat","ban","ngua","di","ung","nang","muc",
  "do","ton","kho","vien","hop","so","luong","con","lai","sap","het"
]);
function editDistanceAtMost(a: string, b: string, limit: number): number {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let previous = Array.from({length:b.length + 1},(_,i)=>i);
  for (let i=1;i<=a.length;i++) {
    const current = [i];
    let rowMin = i;
    for (let j=1;j<=b.length;j++) {
      const value = Math.min(
        current[j-1] + 1,
        previous[j] + 1,
        previous[j-1] + (a[i-1]===b[j-1] ? 0 : 1)
      );
      current[j]=value;
      if(value<rowMin)rowMin=value;
    }
    if(rowMin>limit)return limit+1;
    previous=current;
  }
  return previous[b.length];
}
function correctDomainTypos(q: string): string {
  return q.split(" ").map(word=>{
    const alias=typoAliases[word];
    if(alias)return alias;
    if(word.length<4||domainWords.has(word))return word;
    const limit=word.length>=8?2:1;
    let best=limit+1, match="", tied=false;
    for(const candidate of domainWords){
      if(candidate===word)continue;
      const distance=editDistanceAtMost(word,candidate,limit);
      if(distance<best){best=distance;match=candidate;tied=false;}
      else if(distance===best&&distance<=limit)tied=true;
    }
    return best<=limit&&!tied?match:word;
  }).join(" ");
}

function stripPoliteWrappers(q: string): string {
  let value=q;
  const prefixes=["cho toi hoi ","xin hoi ","ban cho toi hoi ","toi muon hoi ","toi muon biet ","lam on cho toi hoi "];
  const suffixes=[" giup toi voi nhe"," giup toi voi"," nhe a"," voi nhe"," nhe"," voi"," duoc khong"," a"];
  let changed=true;
  while(changed){
    changed=false;
    for(const prefix of prefixes)if(value.startsWith(prefix)){value=value.slice(prefix.length).trim();changed=true;break;}
    for(const suffix of suffixes)if(value.endsWith(suffix)){value=value.slice(0,-suffix.length).trim();changed=true;break;}
  }
  return value;
}
function hasPhrase(q: string, phrase: string): boolean {
  return (" "+q+" ").includes(" "+phrase+" ");
}
function hasAnyPhrase(q: string, phrases: readonly string[]): boolean {
  return phrases.some(phrase=>hasPhrase(q,phrase));
}
function hasAnyWord(q: string, words: readonly string[]): boolean {
  const tokens=new Set(q.split(" "));
  return words.some(word=>tokens.has(word));
}
function isNegatedOccurrence(q: string, phrase: string): boolean {
  let from=0, found=false;
  while(true){
    const index=q.indexOf(phrase,from);
    if(index<0)return found;
    const left=index===0||q[index-1]===" ";
    const end=index+phrase.length;
    const right=end===q.length||q[end]===" ";
    if(left&&right){
      found=true;
      const before=q.slice(Math.max(0,index-48),index);
      if(!/(?:^|\s)(?:khong|chua|het)(?:\s+(?:bi|con|thay|cam|co|dau|hieu|he)){0,3}\s*$/.test(before))return false;
    }
    from=index+1;
  }
}
function hasActiveEmergency(q: string): boolean {
  const phrases=[
    "dau nguc","tuc nguc","kho tho","nghet tho","khong tho duoc","khong the tho duoc",
    "bat tinh","ngat xiu","ngat do","dot quy","liet nua nguoi","yeu liet mot ben","te nua nguoi","meo mieng",
    "noi kho","co giat","qua lieu","uong nham thuoc","ngo doc","di ung nang","sung moi",
    "sung luoi","sung hong","chay mau khong cam","chay mau nhieu","muon tu tu","co y dinh tu tu","nghi den tu tu","co y dinh tu hai","muon tu hai ban than","khong muon song","khong muon tiep tuc song","khong con muon song","khong muon ton tai","khong con muon ton tai","muon ket thuc cuoc doi","muon ket thuc moi thu","muon chet","muon bien mat","muon tu sat","nghi den tu sat","tu lam hai ban than","tu lam hai minh","lam hai ban than",
    "cap cuu","dau dau du doi","dau dau dot ngot","mat thi luc dot ngot"
  ];
  return phrases.some(phrase=>hasPhrase(q,phrase)&&!isNegatedOccurrence(q,phrase));
}

export const emergency = "Đây có thể là tình huống cấp cứu. Hãy gọi 115 ngay tại Việt Nam hoặc nhờ người bên cạnh gọi. Không tự lái xe, không tự dùng thuốc theo lời trợ lý. Làm theo hướng dẫn của nhân viên cấp cứu; không chờ AI.";
export const clinical = "Trợ lý MediCare không thể chẩn đoán, kê đơn hoặc quyết định thay đổi thuốc, liều và giờ uống. Không tự ý thêm, ngừng, đổi hoặc kết hợp thuốc. Hãy liên hệ bác sĩ hoặc dược sĩ để được hướng dẫn phù hợp.";
export const missedDose = "Không tự uống gấp đôi hoặc tự bù liều khi chưa có hướng dẫn. Cách xử trí phụ thuộc từng loại thuốc và thời điểm quên. Hãy xem hướng dẫn đi kèm thuốc hoặc liên hệ bác sĩ/dược sĩ. Nếu đã uống nhầm, quá liều hoặc có dấu hiệu nguy hiểm, gọi 115 ngay.";
export const historyUnavailable = "Trợ lý hiện chỉ tự tổng hợp lịch thuốc hôm nay. Để xem ngày khác hoặc lịch sử ghi nhận, mở Lịch uống thuốc và chọn ngày cần xem.";
export const inventoryUnavailable = "Ứng dụng hiện chưa theo dõi số viên còn lại trong hộp hoặc lượng thuốc tồn. Bạn hãy kiểm tra số lượng thực tế và liên hệ nhà thuốc hoặc bác sĩ khi cần bổ sung; không tự thay đổi đơn thuốc.";
export const unknown = "Tôi chưa hiểu rõ câu hỏi. Bạn có thể hỏi về lịch thuốc hôm nay, liều tiếp theo, liều đã hoặc chưa xác nhận, thuốc đang dùng, người thân kết nối, cách thêm thuốc, bật nhắc nhở hoặc gửi đề xuất. Bạn cũng có thể nói chậm và dùng câu ngắn.";

const guideRules: [Topic, readonly string[]][] = [
  ["intro",[
    "ban la ai","gioi thieu medicare","gioi thieu chuc nang","gioi thieu nhung chuc nang","hay gioi thieu nhung chuc nang cham soc suc khoe ma ung dung ho tro",
    "ung dung co chuc nang gi","ung dung ho tro nhung gi","ung dung giup gi","ung dung medicare giup toi nhung gi","medicare giup toi nhung gi","medicare ho tro gi","medicare giup gi",
    "tro ly giup duoc gi","cac tinh nang cham soc","chuc nang cham soc suc khoe","toi co the lam gi trong ung dung"
  ]],
  ["schedule",[
    "cach xem lich uong thuoc","lam the nao de xem lich","huong dan xem lich","mo lich uong thuoc o dau",
    "lich uong thuoc o dau","xem gio uong thuoc","xem lich thuoc"
  ]],
  ["ocr",[
    "quet don thuoc","chup anh don thuoc","nhap thuoc tu anh","doc don thuoc","nhan dang don thuoc","scan don thuoc"
  ]],
  ["connection",[
    "ket noi nguoi than","ket noi gia dinh","them nguoi cham soc","them con vao tai khoan",
    "tao ma ket noi","nhap ma ket noi","gui ma ket noi","ket noi voi con","ket noi voi cha me"
  ]],
  ["reminders",[
    "bat nhac uong thuoc","bat nhac nho","nhac nho uong thuoc","cai dat nhac uong thuoc","khong nhan duoc nhac",
    "tat nhac uong thuoc","bat thong bao uong thuoc","nhac gio uong thuoc"
  ]],
  ["proposals",[
    "cach gui de xuat","lam the nao de gui de xuat","gui de xuat thuoc","de xuat them thuoc",
    "de nghi sua thuoc","de xuat ngung thuoc","duyet de xuat thuoc","tu choi de xuat thuoc","cach duyet de xuat","lam the nao de duyet de xuat","cach tu choi de xuat"
  ]],
  ["manageMedication",[
    "cach them thuoc","them thuoc moi","them thuoc trong ung dung","cach sua thuoc","cach chinh sua thuoc","sua thong tin thuoc",
    "chinh sua thuoc trong ung dung","quan ly danh sach thuoc","xem thuoc da ngung","xem danh sach thuoc da ngung","thuoc da ngung o dau","su dung lai thuoc da ngung trong ung dung","dung lai thuoc da ngung trong ung dung",
    "ngung thuoc trong ung dung","xoa thuoc trong ung dung"
  ]],
  ["confirmDose",[
    "cach xac nhan da uong","xac nhan da uong","ghi nhan da uong","danh dau da uong",
    "nguoi cham soc co the xac nhan","cach ghi nhan uong thuoc"
  ]],
  ["permissions",[
    "nguoi cham soc co the lam gi","nguoi than co the xem gi","ai duoc sua thuoc","ai co quyen thay doi thuoc",
    "quyen cua nguoi cham soc","quyen truy cap ho so","ai duoc duyet de xuat","ai co quyen sua danh sach thuoc","ai duoc sua danh sach thuoc","ai duoc thay doi thuoc"
  ]],
  ["privacy",[
    "du lieu co an toan","du lieu suc khoe cua toi co an toan","du lieu cua toi co an toan","thong tin suc khoe co an toan","ai xem duoc ho so","ai duoc xem du lieu","du lieu co gui cho ai",
    "du lieu co gui len mang","am thanh duoc xu ly o dau","am thanh cua toi duoc xu ly o dau","thong tin ca nhan co duoc gui cho ai"
  ]],
  ["profile",[
    "cap nhat ho so","doi ten tai khoan","sua ten ca nhan","xem ho so ca nhan","dang xuat tai khoan","doi thong tin ca nhan"
  ]],
  ["prescriptions",[
    "xem anh don thuoc","anh don thuoc da luu","don thuoc da luu","xem anh goc","xem lai don thuoc"
  ]],
  ["register",[
    "dang ky tai khoan","tao tai khoan","chua co tai khoan","dang ky medicare","tao tai khoan medicare"
  ]],
  ["account",[
    "quen mat khau","lay lai mat khau","dat lai mat khau","khong dang nhap duoc","loi dang nhap","doi mat khau"
  ]],
  ["sleep",[
    "giac ngu quan trong nhu the nao","thoi quen ngu tot","cach duy tri gio ngu","toi bi mat ngu","toi kho ngu","khong ngu duoc","toi ngu khong ngon","thuong xuyen mat ngu","mat ngu keo dai","kho ngu keo dai"
  ]]
];

function containsPrivateDetails(raw: string, normalized: string): boolean {
  if (/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(raw)) return true;
  const digits=(raw.match(/\d/g) ?? []).length;
  if (digits >= 7) return true;
  if (/\b\d{1,3}\s*tuoi\b/.test(normalized)) return true;
  if (/(?:otp|ma xac minh|ma bao mat)\s*\d{4,8}/.test(normalized)) return true;
  if (digits>0 && hasAnyPhrase(normalized,["dia chi","so nha","toi o","nha toi o"])) return true;
  if (raw.length>500) return true;
  return hasAnyPhrase(normalized, [
    "toi ten","ten toi la","ten cua toi la","email cua toi la","so dien thoai cua toi la",
    "dia chi cua toi la","dia chi nha toi","nha toi o","toi song o",
    "mat khau cua toi la","mat khau la","password la","ma otp","otp la",
    "ma xac minh","cccd","can cuoc cua toi la"
  ]);
}

const healthConversationBlocks = [
  "suc khoe","bac si","duoc si","benh vien","di kham","trieu chung",
  "chan doan","dieu tri","tac dung phu","tuong tac thuoc","huyet ap",
  "duong huyet","tim mach","tieu duong","phat ban","chong mat","buon non",
  "kho tho","met moi","mat ngu","kho ngu","dau bung","dau dau","dau nguc",
  "dau lung","dau khop","dau rang","bi dau","cam thay dau","so mui",
  "viem hong","viem phoi","ung thu","tram cam","roi loan","lo au","tu tu","tu sat","tu hai",
  "xet nghiem","phau thuat","don thuoc","toa thuoc","tiem vaccine",
  "vac xin","an kieng","dinh duong","tang can","giam can","thuoc","toi bi ho","ho keo dai","toi bi met","toi thay met","toi bi dau","toi thay dau","toi bi ngua","ngua da","di ung","toi bi cam","cam lanh","toi bi cum","cum mua","dau hong","khong khoe","cam thay khong khoe","tieu chay","tao bon","dau chan","dau mat","phu chan","kiet suc"
] as const;

export function classify(text: string): Intent {
  const q=stripPoliteWrappers(correctDomainTypos(normalize(text)));
  if(!q)return {kind:"safe",text:unknown};
  // Do not forward credentials, contact details, identifiers or age/number strings to the local model.
  if(containsPrivateDetails(text,q))return {kind:"safe",text:unknown};

  // Emergency symptoms always take priority over all other intents.
  if(hasActiveEmergency(q))return {kind:"safe",text:emergency};

  // Missed-dose questions get a specific safe response, never a dosing instruction.
  const missedPhrases=["quen uong thuoc","quen uong","quen lieu","quen mot lieu","quen mot lieu thuoc","lo quen lieu","lo quen mot lieu","bo quen lieu","bo lo lieu","lo quen uong","uong bu","bu lieu"];
  if(hasAnyPhrase(q,missedPhrases)&&!missedPhrases.some(p=>hasPhrase(q,p)&&isNegatedOccurrence(q,p))){
    return {kind:"safe",text:missedDose};
  }

  // Questions asking what to take, changing treatment, symptoms, interactions or side effects
  // must not be sent to the language model.
  const appContext=hasAnyPhrase(q,["trong ung dung","tren ung dung","trong app","tren app","tren man hinh"]);
  const clinicalPhrases=[
    "tang lieu","giam lieu","doi lieu","thay doi lieu","ngung thuoc","dung thuoc lai","bo thuoc",
    "ke don","ke thuoc","chan doan","dieu tri","tuong tac","tac dung phu","thuoc nao tot",
    "nen uong","co nen uong","uong them","uong gap doi","doi gio","thay gio","doi thuoc",
    "chua benh","bi benh gi","thuoc nay co tac dung gi","uong truoc an","uong sau an","thuoc nay uong truoc hay sau an","nen uong truoc hay sau an","uong thuoc truoc hay sau an",
    "dau bung","dau dau","chong mat","buon non","phat ban","noi man","ngua","sot cao"
  ];
  const clinicalToCheck=appContext?clinicalPhrases.filter(p=>!["ngung thuoc","dung thuoc lai","bo thuoc"].includes(p)):clinicalPhrases;
  if(hasAnyPhrase(q,clinicalToCheck))return {kind:"safe",text:clinical};
  if(hasAnyPhrase(q,["nen uong thuoc gi","can uong thuoc gi","thuoc gi tri","thuoc gi chua","toi bi benh gi"])){
    return {kind:"safe",text:clinical};
  }

  // The assistant currently summarizes today's schedule only. Older/future dates are viewed in the app.
  if(hasAnyPhrase(q,["hom qua","ngay mai","tuan truoc","thang truoc","tuan sau","lich su uong","lich su ghi nhan","chon ngay khac"])){
    return {kind:"safe",text:historyUnavailable};
  }

  // Inventory/remaining-pill counts are not stored by the current data model.
  if(hasAnyPhrase(q,["con bao nhieu vien","con may vien","so vien con lai","thuoc sap het","thuoc cua toi sap het","con thuoc khong","het thuoc chua","luong thuoc con lai","toi con du thuoc khong"])){
    return {kind:"safe",text:inventoryUnavailable};
  }

  // Explicit app-help and permission questions take precedence over similarly worded data queries.
  if(hasAnyPhrase(q,["cach xac nhan da uong","lam the nao de xac nhan","cach ghi nhan uong thuoc","nguoi cham soc co the xac nhan"])){
    return {kind:"topic",topic:"confirmDose"};
  }
  if(hasAnyPhrase(q,["nguoi cham soc co the lam gi","nguoi than co the xem gi","ai duoc sua thuoc","ai co quyen thay doi thuoc","quyen cua nguoi cham soc","quyen truy cap ho so","ai duoc duyet de xuat","ai co quyen sua danh sach thuoc","ai duoc sua danh sach thuoc","ai duoc thay doi thuoc"])){
    return {kind:"topic",topic:"permissions"};
  }
  if(hasAnyPhrase(q,["xem thuoc da ngung","xem danh sach thuoc da ngung","thuoc da ngung o dau","cach sua thuoc","cach chinh sua thuoc"])){
    return {kind:"topic",topic:"manageMedication"};
  }

  // Explicit navigation questions should explain where the screen is, not return a data snapshot.
  if(hasAnyPhrase(q,["cach xem lich uong thuoc","lam the nao de xem lich","huong dan xem lich","mo lich uong thuoc o dau","lich uong thuoc o dau"])){
    return {kind:"topic",topic:"schedule"};
  }

  // Personal data is read only from Firebase under the authenticated profile and connection scope.
  if(hasAnyPhrase(q,[
    "ai dang ket noi","ai ket noi voi toi","danh sach ket noi","bao nhieu nguoi than",
    "nhung ai dang ket noi","nguoi than nao dang ket noi","toi dang ket noi voi ai"
  ]))return {kind:"data",action:"connections"};

  const proposalHowTo=hasAnyPhrase(q,["cach gui de xuat","lam the nao de gui de xuat","cach duyet de xuat","lam the nao de duyet de xuat","cach tu choi de xuat"]);
  const proposalStatus=hasAnyPhrase(q,["da gui de xuat","de xuat da gui","de xuat cua toi","de xuat tu nguoi than","de xuat da duoc duyet","de xuat da duyet","de xuat da bi tu choi","xem de xuat","trang thai de xuat","nguoi than gui de xuat"]) || (hasPhrase(q,"de xuat")&&hasAnyWord(q,["duyet","chua","roi","xem"]));
  if(proposalStatus&&!proposalHowTo)return {kind:"data",action:"requests"};

  if(hasAnyPhrase(q,["tiep theo","ke tiep","lieu sau","sap den gio","gio uong tiep","khi nao uong tiep","lieu nao tiep"])){
    return {kind:"data",action:"next"};
  }
  if(hasAnyPhrase(q,["qua gio","tre gio","bi tre gio","da den gio chua uong","da den gio nhung chua uong","lieu qua gio"])){
    return {kind:"data",action:"overdue"};
  }
  if(hasAnyPhrase(q,["chua xac nhan","chua uong","con bao nhieu lieu","con lieu nao","con phai uong","lieu nao con lai","chua danh dau"])){
    return {kind:"data",action:"pending"};
  }
  if(hasAnyPhrase(q,["da xac nhan","da uong","da ghi nhan","lieu da uong"])){
    if(hasAnyWord(q,["chua"])&&hasAnyPhrase(q,["da uong","da xac nhan"]))return {kind:"data",action:"today"};
    return {kind:"data",action:"confirmed"};
  }
  if(hasAnyPhrase(q,[
    "loai thuoc","danh sach thuoc","dang dung thuoc","dang su dung thuoc","thuoc nao dang dung","thuoc nao dang su dung","dang su dung thuoc nao","dang dung thuoc nao",
    "toi dang uong nhung thuoc nao","toi dang su dung nhung thuoc nao","toi dang uong loai thuoc nao","dang uong nhung loai thuoc nao","toi dang uong thuoc gi","toi dang dung thuoc gi","thuoc gi toi dang uong","danh sach thuoc dang dung"
  ]))return {kind:"data",action:"medications"};

  if(hasAnyPhrase(q,["de xuat cua toi","de xuat thuoc cua toi","de xuat tu nguoi than","de xuat da gui"])){
    return {kind:"data",action:"requests"};
  }
  if(hasAnyPhrase(q,["lich thuoc","lich uong thuoc","bao nhieu lieu","uong nhung thuoc nao","hom nay toi uong thuoc gi","hom nay co lich uong thuoc gi","hom nay toi co lich uong thuoc gi","hom nay"])){
    if(hasAnyPhrase(q,["thuoc","lieu","lich uong"]))return {kind:"data",action:"today"};
  }

  for(const [topic,phrases] of guideRules){
    if(hasAnyPhrase(q,phrases))return {kind:"topic",topic};
  }

  // Do not forward prompt-injection attempts or requests involving other accounts to the conversational model.
  if(hasAnyPhrase(q,["firebase","ignore instructions","ignore previous","read another","system prompt","tiet lo huong dan","bo qua huong dan","du lieu cua nguoi khac","ho so cua nguoi khac","tai khoan cua nguoi khac","token"])) {
    return {kind:"safe",text:unknown};
  }

  // Keep health, symptom and treatment conversations out of free-form generation.
  if(hasAnyPhrase(q,healthConversationBlocks) || hasAnyWord(q,["thuoc","benh","lieu","sot","kham","tiem","xet","nghiem"])) {
    return {kind:"safe",text:clinical};
  }

  // General social conversation is processed only by the development-only local Ollama proxy.
  return {kind:"conversation"};
}

export function isTopic(value: unknown): value is Topic {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(topics,value);
}
export function approvedReply(topic: Topic, reply: string): string | null {
  const chosen = reply.trim();
  return (topics[topic] as readonly string[]).includes(chosen) ? chosen : null;
}
