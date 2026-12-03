import { test } from "node:test";
import assert from "node:assert/strict";
import { bindInvitePress, invitePresentation, parseRequestedUid, selectRequestedConnection } from "../src/features/connection/caregiverSelection.ts";
const a = {familyUid:"family",seniorUid:"a",status:"connected"};
const b = {familyUid:"family",seniorUid:"b",status:"connected"};
test("explicit profile selects only the requested connected senior", () => {
  assert.equal(selectRequestedConnection([a,b],"family","b"),b);
  assert.equal(selectRequestedConnection([a,b],"family","missing"),undefined);
  assert.equal(selectRequestedConnection(null,"family","b"),undefined);
  assert.equal(selectRequestedConnection([a,{...b,status:"disconnected"}],"family","b"),undefined);
  assert.equal(selectRequestedConnection([a,{...b,familyUid:"other"}],"family","b"),undefined);
});
test("ambiguous route parameter cannot select another profile", () => {
  assert.equal(parseRequestedUid(undefined),"");
  assert.equal(parseRequestedUid(["b"]),"b");
  assert.equal(selectRequestedConnection([a,b],"family",parseRequestedUid(["a","b"])),undefined);
});
test("invite countdown derives from actual server creation time", () => {
  const start=1000000,ttl=900000;
  assert.deepEqual(invitePresentation("active",start,start+60000,ttl),{state:"active",remainingMs:840000});
  assert.deepEqual(invitePresentation("active",start,start+ttl,ttl),{state:"expired",remainingMs:0});
  assert.equal(invitePresentation("used",start,start+1,ttl).state,"used");
  assert.equal(invitePresentation("revoked",start,start+1,ttl).state,"revoked");
  assert.equal(invitePresentation("active",null,start,ttl).state,"unknown");
  assert.equal(invitePresentation(null,null,start,ttl).state,"none");
});
test("invite press binding reads fresh time only when pressed", () => {
  const start=1000000,ttl=900000;
  let now=start+ttl-1;
  let reads=0;
  const actions=[];
  const clock=()=>{reads++;return now;};
  const onPress=(copy,pressedAt)=>actions.push({copy,state:invitePresentation("active",start,pressedAt,ttl).state});
  const copy=bindInvitePress(onPress,true,clock);
  const share=bindInvitePress(onPress,false,clock);
  assert.equal(reads,0);
  assert.deepEqual(actions,[]);
  copy();
  now=start+ttl;
  share();
  assert.equal(reads,2);
  assert.deepEqual(actions,[{copy:true,state:"active"},{copy:false,state:"expired"}]);
});
