import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/app/home/family.tsx", import.meta.url), "utf8");

test("caregiver alert summary scrolls with page and does not block the viewport", () => {
  const scroll = source.indexOf("<ScrollView style={s.scroll}");
  const summary = source.indexOf("<View style={[s.alertCard, firstAlert");
  const fixedHeader = source.indexOf("<View style={s.topZone}>");
  assert.ok(fixedHeader >= 0 && fixedHeader < scroll);
  assert.ok(scroll >= 0 && summary > scroll);
});

test("urgent alert and caregiver notification setting are separate readable cards", () => {
  const primary = source.indexOf("<View style={s.primaryDoseCard}>");
  const list = source.indexOf("<View style={s.otherAlertsCard}>");
  const optIn = source.indexOf("<View style={s.notificationCard}>");
  assert.ok(primary > 0 && list > primary && optIn > list);
  assert.match(source, /Nhận cảnh báo trên điện thoại này/);
  assert.match(source, /value=\{caregiverAlerts\.enabled\}/);
  assert.doesNotMatch(source, /CHẾ ĐỘ KIỂM THỬ|Thử chuông 5 giây|#FFE4DC|s\.alertDockUrgent/);
});

test("caregiver can access all overdue doses without repeating huge cards", () => {
  assert.match(source, /showAllAlerts \? otherAlerts : otherAlerts\.slice\(0, 3\)/);
  assert.match(source, /onPress=\{\(\) => setShowAllAlerts\(value => !value\)\}/);
  assert.match(source, /visibleOtherAlerts\.map\(alert =>/);
  assert.match(source, /Xem tất cả/);
});

test("call, schedule navigation and per-dose and all-dose silencing remain actionable", () => {
  assert.match(source, /await Linking\.openURL\("tel:" \+ number\)/);
  assert.match(source, /onPress=\{\(\) => void callSenior\(seniorUid, alert\.doseId\)\}/);
  assert.match(source, /onPress=\{\(\) => void silenceDose\(alert\.doseId\)\}/);
  assert.match(source, /onPress=\{\(\) => void silenceAll\(\)\}/);
  assert.match(source, /router\.push\(\{pathname:"\/medication-schedule",params:\{seniorUid\}\}\)/);
  assert.doesNotMatch(source, /confirmScheduledDose\(/);
});
