/**
 * Plain-language notification copy. Never equate missing confirmation with
 * missed medication; private names stay off the lock screen unless opted in.
 */
export function seniorReminderCopy(
  time: string,
  details: { name: string; dosage: string; dosageUnit: string } | null,
) {
  return {
    title: "MediCare AI · Nhắc uống thuốc",
    body: details
      ? "Theo lịch " + time + ": " + details.name + ", " + details.dosage + " " +
        details.dosageUnit + ". Vui lòng chỉ xác nhận sau khi đã dùng thuốc."
      : "Đến giờ dùng thuốc theo lịch " + time +
        ". Vui lòng kiểm tra và chỉ xác nhận sau khi đã dùng thuốc.",
  };
}

export function caregiverReminderCopy(time: string) {
  return {
    title: "MediCare AI · Cần liên hệ người thân",
    body: "Liều thuốc theo lịch " + time +
      " vẫn chưa có xác nhận sau 60 phút. Vui lòng gọi kiểm tra và hỗ trợ người thân.",
  };
}
