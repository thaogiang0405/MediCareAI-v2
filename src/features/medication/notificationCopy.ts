/**
 * Plain-language notification copy. Neither app may infer the medicine was
 * skipped or taken from an unconfirmed Firestore intake record.
 * All lock-screen copy defaults to omitting private medication/person names.
 */
export function seniorReminderCopy(
  time: string,
  attempt: number,
  total: number,
  testMode: boolean,
  details: { name: string; dosage: string; dosageUnit: string } | null,
) {
  const ordinal = testMode ? " · Thử nghiệm " + (attempt + 1) + "/" + total : "";
  return {
    title: "MediCare AI · Nhắc uống thuốc" + ordinal,
    body: details
      ? "Theo lịch " + time + ": " + details.name + ", " + details.dosage + " " +
        details.dosageUnit + ". Vui lòng chỉ xác nhận sau khi đã dùng thuốc."
      : "Đến giờ dùng thuốc theo lịch " + time +
        ". Vui lòng kiểm tra và chỉ xác nhận sau khi đã dùng thuốc.",
  };
}

export function caregiverReminderCopy(time: string, attempt: number, total: number) {
  return {
    title: "MediCare AI · Cần liên hệ người thân" +
      (attempt ? " · Nhắc lại " + (attempt + 1) + "/" + total : ""),
    body: "Liều thuốc theo lịch " + time +
      " chưa có xác nhận sau 5 mốc nhắc dự kiến. Vui lòng gọi kiểm tra và hỗ trợ người thân.",
  };
}
