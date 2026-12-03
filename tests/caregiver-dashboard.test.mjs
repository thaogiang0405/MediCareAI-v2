import {test} from "node:test";
import assert from "node:assert/strict";
import {buildDoses,doseId} from "../src/features/medication/schedule.ts";
import {summarizeCaregiverSchedule} from "../src/features/dashboard/caregiverDashboard.ts";

const summarize = (medications, logs, date) => summarizeCaregiverSchedule(buildDoses(medications, date), logs, date);
const date = "2026-12-02";
const medA = {
  id:"med-a",ownerUid:"senior-a",name:"Thuốc A",strengthText:"250 mg",dosage:"1",
  dosageUnit:"viên",directionsText:"",startDate:"2026-12-01",endDate:"",
  frequency:2,intakeTimes:["08:00","20:00"],status:"active",
};
const medB = {...medA,id:"med-b",ownerUid:"senior-b",name:"Thuốc B",frequency:1,intakeTimes:["12:00"]};

test("caregiver dashboard aggregates scheduled doses across connected profiles",()=>{
  const result=summarize([medA,medB],[
    {id:doseId("med-a",date,"08:00"),scheduledDate:date},
    {id:"manual-intake-log",scheduledDate:date},
    {id:doseId("med-b",date,"12:00"),scheduledDate:"2026-12-01"},
  ],date);
  assert.deepEqual(result,{totalDoses:3,confirmedDoses:1,unconfirmedDoses:2});
});

test("caregiver dashboard respects existing medication date limits",()=>{
  const result=summarize([
    {...medA,startDate:"2026-12-03",endDate:"2026-12-05"},
    {...medB,startDate:"2026-11-01",endDate:"2026-12-01"},
  ],[],date);
  assert.deepEqual(result,{totalDoses:0,confirmedDoses:0,unconfirmedDoses:0});
});

test("empty connected profiles do not invent medication doses",()=>{
  assert.deepEqual(summarize([],[],date),{
    totalDoses:0,confirmedDoses:0,unconfirmedDoses:0,
  });
});
