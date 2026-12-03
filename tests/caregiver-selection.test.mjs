import { test } from "node:test";
import assert from "node:assert/strict";
import { invitePresentation, parseRequestedUid, selectRequestedConnection } from "../src/features/connection/caregiverSelection.ts";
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
