import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { alarmKitPlan, alarmUuidFromSha256Hex, MAX_PENDING_ALARMKIT } from "../src/features/medication/alarmKitPlan.ts";
import { doseId, doseTime } from "../src/features/medication/schedule.ts";
const date = "2026-12-06";
const at = doseTime(date, "08:00");
function med(id = "medA",time = "08:00") {
  return {
    id, ownerUid:"senior-1",name:"Thuốc kiểm thử " + id,
    strengthText:"",dosage:"1",dosageUnit:"viên",directionsText:"",
    startDate:date,endDate:date,frequency:1,intakeTimes:[time],status:"active"
  };
}
const plan=(medications,confirmed=new Set(),now=at-60_000,cap)=>
  alarmKitPlan(medications,confirmed,now,cap);

test("one AlarmKit alarm per dose, not five ten-second notification repeats",()=>{
  const items=plan([med()]);
  assert.equal(items.length,1);
  assert.equal(items[0].at,at);
  assert.equal(items[0].dose.id,doseId("medA",date,"08:00"));
});
test("concurrent medicines retain separate AlarmKit alarms",()=>{
  const items=plan([med("medA"),med("medB")]);
  assert.equal(items.length,2);
  assert.equal(new Set(items.map(x=>x.dose.id)).size,2);
  assert.ok(items.every(x=>x.at===at));
});
test("confirmed or elapsed doses do not schedule a new alarm",()=>{
  assert.deepEqual(plan([med()],new Set([doseId("medA",date,"08:00")])),[]);
  assert.deepEqual(plan([med()],new Set(),at+1000),[]);
});
test("system alarm requests are bounded even with many distinct medications",()=>{
  const items=plan(Array.from({length:70},(_,i)=>med("med"+i)));
  assert.equal(items.length,MAX_PENDING_ALARMKIT);
  assert.deepEqual(plan([med()],new Set(),at-60_000,0),[]);
});
test("sha256 alarm UUID conversion is deterministic, strict and valid",()=>{
  const h="0123456789abcdef".repeat(4);
  const uuid=alarmUuidFromSha256Hex(h);
  assert.match(uuid,/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(uuid,alarmUuidFromSha256Hex(h.toUpperCase()));
  assert.throws(()=>alarmUuidFromSha256Hex("bad"),/invalid-alarm-hash/);
});
test("iOS native module is local (no paid dependency) and requests alarm permission",()=>{
  const root=resolve(import.meta.dirname,"..");
  const app=JSON.parse(readFileSync(resolve(root,"app.json"),"utf8"));
  assert.match(app.expo.ios.infoPlist.NSAlarmKitUsageDescription,/báo thức/i);
  const moduleConfig=JSON.parse(readFileSync(resolve(root,"modules/medicare-alarm-kit/expo-module.config.json"),"utf8"));
  assert.deepEqual(moduleConfig.platforms,["apple"]);
  assert.deepEqual(moduleConfig.apple.modules,["MediCareAlarmKitModule"]);
  const swift=readFileSync(resolve(root,"modules/medicare-alarm-kit/ios/MediCareAlarmKitModule.swift"),"utf8");
  assert.match(swift,/import AlarmKit/);
  assert.match(swift,/AlarmManager\.shared\.schedule/);
  assert.match(swift,/AlarmManager\.shared\.cancel/);
  assert.match(swift,/requestAuthorization/);
  assert.match(swift,/Dừng chuông/);
  assert.doesNotMatch(swift,/confirmScheduledDose|medicationIntakeLogs/);
});
test("AlarmKit provider opts in and cancels notifications only after native success",()=>{
  const root=resolve(import.meta.dirname,"..");
  const provider=readFileSync(resolve(root,"src/features/medication/ReminderProvider.tsx"),"utf8");
  assert.match(provider,/requestAlarmKitAuthorization/);
  assert.match(provider,/const count = await reconcileAlarmKit/);
  assert.match(provider,/await reconcileMedicationReminders\(uid, \[\], showDetails, valid\)/);
  assert.match(provider,/await clearAlarmKit\(\)/);
});
