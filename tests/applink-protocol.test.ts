import test from "node:test";
import assert from "node:assert/strict";
import {
  chargingStatus, confirmedCancellation, normalizePhone, providerId, provenActive, smsAcceptance,
  status, validOtp, verifiedProviderId,
} from "../src/lib/applink/protocol";

const fakeNumber = "tel:8801700000000";
const otherFakeNumber = "tel:8801800000000";
const opaque = "tel:NON_PRODUCTION_MASKED_SAMPLE";
const row = {subscriberId:fakeNumber,statusCode:"S1000",subscriptionStatus:"REGISTERED"};
const response = (rows: unknown[], code="S1000") => ({statusCode:code,destinationResponses:rows});

test("Bangladesh numbers and OTPs are validated, not broadened to a recipient list", () => {
  assert.equal(normalizePhone("+880 1700-000000"), fakeNumber);
  assert.equal(normalizePhone("01700000000"), fakeNumber);
  assert.equal(normalizePhone("tel:all"), null);
  assert.equal(normalizePhone("01700000000,01800000000"), null);
  assert.equal(providerId("tel:all"), null);
  assert.equal(validOtp("002001"), true);
  assert.equal(validOtp("99x99"), false);
});

test("Only authenticated OTP verification can establish an opaque AppLink identity", () => {
  assert.equal(verifiedProviderId(opaque,fakeNumber),opaque);
  assert.equal(verifiedProviderId("tel:+8801700000000",fakeNumber),fakeNumber);
  assert.equal(verifiedProviderId(otherFakeNumber,fakeNumber),null);
  assert.equal(verifiedProviderId("https://example.invalid",fakeNumber),null);
});

test("Authoritative response requires unambiguous matching destination and successful code", () => {
  assert.equal(chargingStatus(response([row]),fakeNumber),"REGISTERED");
  assert.equal(chargingStatus(response([row,row]),fakeNumber),"UNKNOWN");
  assert.equal(chargingStatus(response([row],"P1003"),fakeNumber),"UNKNOWN");
  assert.equal(chargingStatus(response([{...row,statusCode:"E1317"}]),fakeNumber),"UNKNOWN");
  assert.equal(chargingStatus(response([{...row,subscriberId:otherFakeNumber}]),fakeNumber),"UNKNOWN");
  assert.equal(chargingStatus(response([{...row,subscriberId:opaque}]),opaque),"REGISTERED");
  assert.equal(chargingStatus(response([{...row,subscriptionStatus:"SUCCESS"}]),fakeNumber),"UNKNOWN");
});

test("Unverified, trial, temporary block, pending, cancelled and unknown are not active", () => {
  for (const raw of ["INITIAL","REG_PENDING","TRIAL","UNREGISTERED","TEMPORARY_BLOCKED","timeout"])
    assert.equal(provenActive("linked",status(raw)),false);
  for (const phase of ["requesting","challenged","verifying","uncertain","cancelling","cancelled","failed","expired"] as const)
    assert.equal(provenActive(phase,"REGISTERED"),false);
  assert.equal(provenActive("linked","REGISTERED"),true);
});

test("Cancellation and SMS don't infer success from HTTP or an outer code alone", () => {
  assert.equal(confirmedCancellation({statusCode:"S1000",subscriptionStatus:"UNREGISTERED"}),true);
  assert.equal(confirmedCancellation({statusCode:"S1000",subscriptionStatus:"REGISTERED"}),false);
  const msg = {address:"tel:+8801700000000",messageId:"OFFLINE_1",statusCode:"S1000"};
  const envelope = {requestId:"OFFLINE_REQUEST",statusCode:"S1000",destinationResponses:[msg]};
  assert.deepEqual(smsAcceptance(envelope,fakeNumber),{requestId:"OFFLINE_REQUEST",messageId:"OFFLINE_1"});
  assert.equal(smsAcceptance(envelope,otherFakeNumber),null);
  assert.equal(smsAcceptance({...envelope,destinationResponses:[{...msg,statusCode:"E1317"}]},fakeNumber),null);
  assert.equal(smsAcceptance({...envelope,destinationResponses:[msg,msg]},fakeNumber),null);
});

test("subscription notify rejects invalid credentials and returns only a stable safe dedup key", async () => {
  const {validateSubscriptionNotice}=await import("../src/lib/applink/webhook");
  const config={appId:"APP_999999",password:"offline-test-value-not-a-key"};
  const input={applicationId:config.appId,password:config.password,subscriberId:opaque,version:"1.0",status:"REGISTERED",timeStamp:"20260101120708",frequency:"daily"};
  const checked=validateSubscriptionNotice(input,config);
  assert.equal(checked.ok,true);
  assert.deepEqual(validateSubscriptionNotice(input,config),checked);
  assert.deepEqual(validateSubscriptionNotice({...input,password:"invalid"},config),{ok:false,reason:"authentication"});
  assert.deepEqual(validateSubscriptionNotice({...input,applicationId:"OTHER"},config),{ok:false,reason:"authentication"});
  assert.deepEqual(validateSubscriptionNotice({...input,status:"granted"},config),{ok:false,reason:"format"});
  assert.deepEqual(validateSubscriptionNotice({...input,timeStamp:"anything"},config),{ok:false,reason:"format"});
  assert.notDeepEqual(validateSubscriptionNotice({...input,status:"UNREGISTERED"},config),checked);
  assert.doesNotMatch(JSON.stringify(checked),/REGISTERED|offline-test-value/);
});

test("trusted SMS drain rejects HTTP, GET, disabled, missing and incorrect worker credentials", async () => {
  const {canDrainSms}=await import("../src/lib/applink/worker-auth");
  const key="offline_worker_token_01234567890123456789";
  const req=(url:string,method:string,given?:string) => new Request(url,{method,headers:given?{Authorization:`Bearer ${given}`}:{}});
  const good=req("https://example.invalid/api/applink/sms/drain","POST",key);
  assert.equal(canDrainSms(good,key,true),true);
  assert.equal(canDrainSms(good,key,false),false);
  assert.equal(canDrainSms(good,"short",true),false);
  assert.equal(canDrainSms(req("http://example.invalid","POST",key),key,true),false);
  assert.equal(canDrainSms(req("https://example.invalid","GET",key),key,true),false);
  assert.equal(canDrainSms(req("https://example.invalid","POST"),key,true),false);
  assert.equal(canDrainSms(req("https://example.invalid","POST",key+"x"),key,true),false);
});
