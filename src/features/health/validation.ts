export const HEALTH_METRICS = {
  bloodPressure: { label: "Huyết áp", unit: "mmHg", description: "Tâm thu / tâm trương" },
  heartRate: { label: "Nhịp tim", unit: "lần/phút", description: "Nhịp tim mỗi phút" },
  bloodGlucose: { label: "Đường huyết", unit: "mmol/L", description: "Đơn vị mmol/L" },
  weight: { label: "Cân nặng", unit: "kg", description: "Kilôgam" },
  temperature: { label: "Nhiệt độ", unit: "°C", description: "Độ C" },
  oxygenSaturation: { label: "SpO₂", unit: "%", description: "Độ bão hòa oxy" },
} as const;

export type HealthMetricType = keyof typeof HEALTH_METRICS;

export type HealthRecordDraft = {
  type: HealthMetricType;
  value: number;
  secondaryValue: number | null;
  measuredAt: Date;
  note: string;
};

export function parseHealthNumber(raw: string): number | null {
  const value = raw.trim().replace(",", ".");
  if (!/^\d{1,6}(?:\.\d{1,2})?$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function parseHealthMeasurementDateTime(dateText: string, timeText: string): Date | null {
  const dateMatch = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(dateText.trim());
  const timeMatch = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(timeText.trim());
  if (!dateMatch || !timeMatch) return null;

  const day = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const year = Number(dateMatch[3]);
  const hour = Number(timeMatch[1]);
  const minute = Number(timeMatch[2]);
  const parsed = new Date(year, month - 1, day, hour, minute, 0, 0);

  if (
    parsed.getFullYear() !== year ||
    parsed.getMonth() !== month - 1 ||
    parsed.getDate() !== day ||
    parsed.getHours() !== hour ||
    parsed.getMinutes() !== minute
  ) return null;

  return parsed;
}

export function formatHealthDateInput(date: Date): string {
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  return day + "/" + month + "/" + date.getFullYear();
}

export function formatHealthTimeInput(date: Date): string {
  return String(date.getHours()).padStart(2, "0") + ":" + String(date.getMinutes()).padStart(2, "0");
}

export function validateHealthRecordDraft(
  draft: HealthRecordDraft,
  now: Date = new Date(),
): string | null {
  if (!draft || !Object.prototype.hasOwnProperty.call(HEALTH_METRICS, draft.type)) {
    return "Vui lòng chọn loại chỉ số.";
  }
  if (typeof draft.value !== "number" || !Number.isFinite(draft.value)) {
    return "Vui lòng nhập giá trị đo hợp lệ.";
  }
  if (!(draft.measuredAt instanceof Date) || !Number.isFinite(draft.measuredAt.getTime())) {
    return "Thời gian đo không hợp lệ.";
  }
  if (draft.measuredAt.getTime() < new Date(2000, 0, 1).getTime()) {
    return "Thời gian đo không hợp lệ.";
  }
  if (draft.measuredAt.getTime() > now.getTime() + 60_000) {
    return "Thời gian đo không được ở tương lai.";
  }
  if (typeof draft.note !== "string" || draft.note.trim().length > 500) {
    return "Ghi chú không được vượt quá 500 ký tự.";
  }

  switch (draft.type) {
    case "bloodPressure":
      if (
        !Number.isInteger(draft.value) ||
        draft.value < 1 ||
        draft.value > 350 ||
        typeof draft.secondaryValue !== "number" ||
        !Number.isInteger(draft.secondaryValue) ||
        draft.secondaryValue < 1 ||
        draft.secondaryValue > 250 ||
        draft.value <= draft.secondaryValue
      ) return "Vui lòng kiểm tra lại huyết áp tâm thu và tâm trương.";
      break;
    case "heartRate":
      if (!Number.isInteger(draft.value) || draft.value < 1 || draft.value > 300 || draft.secondaryValue !== null) {
        return "Vui lòng nhập nhịp tim là số nguyên hợp lệ.";
      }
      break;
    case "bloodGlucose":
      if (draft.value < 0.1 || draft.value > 100 || draft.secondaryValue !== null) {
        return "Đường huyết phải nằm trong giới hạn nhập liệu 0,1–100 mmol/L.";
      }
      break;
    case "weight":
      if (draft.value < 0.1 || draft.value > 1000 || draft.secondaryValue !== null) {
        return "Cân nặng phải nằm trong giới hạn nhập liệu 0,1–1000 kg.";
      }
      break;
    case "temperature":
      if (draft.value < 0.1 || draft.value > 60 || draft.secondaryValue !== null) {
        return "Nhiệt độ phải nằm trong giới hạn nhập liệu 0,1–60 °C.";
      }
      break;
    case "oxygenSaturation":
      if (!Number.isInteger(draft.value) || draft.value < 0 || draft.value > 100 || draft.secondaryValue !== null) {
        return "SpO₂ phải là số nguyên từ 0 đến 100%.";
      }
      break;
  }

  return null;
}
