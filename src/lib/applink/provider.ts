import "server-only";
import { billingConfig } from "./config";
import { providerOrigin, record } from "./protocol";

type Wire = {
  "/otp/request": { subscriberId: string };
  "/otp/verify": { referenceNo: string; otp: string };
  "/subscription/send": { subscriberId: string; action: "0" };
  "/subscription/getSubscriberChargingInfo": { subscriberIds: [string] };
  "/sms/send": { destinationAddresses: [string]; message: string; encoding: "0"; deliveryStatusRequest: "0" | "1" };
};

export async function provider<K extends keyof Wire>(path: K, input: Wire[K]) {
  const config = billingConfig();
  if (!config) throw new Error("AppLink disabled");
  const response = await fetch(providerOrigin + path, {
    method: "POST",
    headers: { "Content-Type": "application/json;charset=utf-8", Accept: "application/json" },
    body: JSON.stringify({ ...(path === "/sms/send" ? { version: "1.0" } : {}), ...input, applicationId: config.appId, password: config.password }),
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error("AppLink transport error");
  if (Number(response.headers.get("content-length")) > 65536) throw new Error("AppLink response too large");
  const payload = record(await response.json());
  if (!payload) throw new Error("AppLink response invalid");
  return payload;
}
