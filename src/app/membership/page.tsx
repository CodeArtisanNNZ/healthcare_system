import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { Heading } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { billingConfig, otpEnrollmentApproved } from "@/lib/applink/config";
import { checkMembership, getMembership } from "@/lib/applink/service";
import {
  requestMembership, verifyMembership, refreshSubscription, cancelMembership, saveSmsConsent,
} from "./actions";
import styles from "./membership.module.css";

function readableStatus(status: string | null | undefined) {
  return ({
    REGISTERED: "Registered", REG_PENDING: "Pending with AppLink", INITIAL: "Not active",
    TEMPORARY_BLOCKED: "Renewal unsuccessful", UNREGISTERED: "Not subscribed", TRIAL: "Trial",
  } as Record<string,string>)[status || ""] || "Not verified";
}

const formatDate = (value?: string | null) => value && Number.isFinite(Date.parse(value))
  ? new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" }).format(new Date(value)) + " (Dhaka)"
  : "Not available";

export default async function MembershipPage() {
  const user = await requireUser("patient");
  const tariff = billingConfig()?.tariff;
  const enrollmentEnabled = Boolean(tariff) && otpEnrollmentApproved();
  const active = tariff ? await checkMembership(user.id) : false;
  let available = true;
  const membership = await getMembership(user.id).catch(() => {
    available = false;
    return null;
  });
  const phase = membership?.phase;
  const expires = membership?.otp_expires_at ? Date.parse(membership.otp_expires_at) : 0;
  const awaitingOtp = phase === "challenged" && expires > Date.now();
  const linked = Boolean(membership?.provider_subscriber_id);
  const waitForProvider = (phase === "requesting" && expires > Date.now()) ||
    phase === "verifying" || phase === "uncertain" || phase === "cancelling";
  const canRequest = available && !awaitingOtp && !waitForProvider &&
    (phase === "cancelled" || (!linked &&
      (!phase || phase === "failed" || phase === "expired" || phase === "challenged" || phase === "requesting")));

  return (
    <div className={`container section ${styles.shell}`}>
      <Heading title="Manage your AppLink membership" eyebrow="HEALTHCARE CENTRAL">
        An active verified subscription is required for private records and healthcare bookings.
        <br /> Public information, symptom search and emergency help are available without membership.
      </Heading>
      <div className={styles.layout}>
        <article className="card">
          <h2>Subscription status</h2>
          <p className={`notice ${active ? "success" : ""}`} role="status">
            {active ? "Active, verified by HCCBD" : "Protected access is not active"}
          </p>
          <dl className={styles.facts}>
            <div><dt>AppLink state</dt><dd>{readableStatus(membership?.status)}</dd></div>
            <div><dt>Verification</dt><dd>{formatDate(membership?.status_checked_at)}</dd></div>
            {membership?.phone && <div><dt>Mobile number</dt><dd>•••••••{membership.phone.slice(-4)}</dd></div>}
            {membership?.tariff && <div><dt>Accepted tariff</dt><dd>{membership.tariff}</dd></div>}
          </dl>
          {waitForProvider && <p className="muted">The previous request is not confirmed. Check AppLink status if available, or contact support before trying again.</p>}
          {!available && <p className="muted">Membership storage is unavailable. No AppLink request was sent from this page.</p>}
          {!tariff && <p className="muted">HCC_BD enrollment is unavailable while the approved AppLink configuration is being verified. No new charge or subscription request is sent from this page.</p>}
          {tariff && linked && (
            <ActionForm action={refreshSubscription} label="Check with AppLink" pendingLabel="Checking…"><span className="muted">Checks the provider status without requesting a new subscription.</span></ActionForm>
          )}
        </article>
        <article className="card">
          <h2>{awaitingOtp ? "Confirm subscription" : linked ? "Manage subscription" : "Subscribe with Banglalink"}</h2>
          {tariff && <p className={styles.price}>Approved recurring tariff: <strong>{tariff.label}</strong></p>}
          {tariff && enrollmentEnabled && awaitingOtp ? (
            <ActionForm action={verifyMembership} label="Confirm and subscribe" pendingLabel="Verifying…">
              <input type="hidden" name="tariff" value={tariff.label} />
              <label>AppLink verification code<input required name="otp" type="text" inputMode="numeric" pattern="[0-9]{4,8}" maxLength={8} autoComplete="one-time-code" /></label>
              <label className={styles.checkbox}><input required type="checkbox" name="consent" value="yes" /> I consent to starting a recurring subscription at {tariff.label}. Confirming this AppLink code may activate billing.</label>
              <p className="muted">Code expires: {formatDate(membership?.otp_expires_at)}. Only enter the code on this page.</p>
            </ActionForm>
          ) : tariff && enrollmentEnabled && canRequest ? (
            <ActionForm action={requestMembership} label="Request verification code" pendingLabel="Requesting…">
              <input type="hidden" name="tariff" value={tariff.label} />
              <label>Bangladesh mobile number<input required name="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="01XXXXXXXXX" pattern={"(?:\\+?88)?01[3-9][0-9]{8}"} maxLength={14} defaultValue={linked ? membership?.phone.replace("tel:", "+") : undefined} readOnly={linked} /></label>
              <label className={styles.checkbox}><input required type="checkbox" name="consent" value="yes" /> I understand the recurring tariff above and want to request an AppLink code for this number.</label>
              <label className={styles.checkbox}><input type="checkbox" name="smsConsent" value="bdt2-per-sms" /> I opt in to optional booking updates charged to my mobile balance at BDT 2 per SMS (applicable taxes may apply). No medical details will be included.</label>
            </ActionForm>
          ) : null}
          {tariff && linked && !waitForProvider && membership?.status !== "UNREGISTERED" && (
            <ActionForm action={cancelMembership} label="Request cancellation" pendingLabel="Contacting AppLink…"
              confirm="Send a cancellation request to AppLink? This does not cancel healthcare bookings already requested.">
              <label className={styles.checkbox}><input required type="checkbox" name="confirm" value="yes" /> I want to cancel this AppLink subscription.</label>
            </ActionForm>
          )}
          {linked && (
            <ActionForm action={saveSmsConsent} label="Save SMS preference">
              <label>Optional booking notifications<select name="smsConsent" defaultValue={membership?.sms_consent_at ? "bdt2-per-sms" : "no"}><option value="no">Off</option><option value="bdt2-per-sms" disabled={!tariff || phase !== "linked"}>On — BDT 2 per SMS, charged to my mobile balance (taxes may apply)</option></select></label>
            </ActionForm>
          )}
          {!enrollmentEnabled && <p>New subscription enrollment is unavailable until AppLink OTP access is confirmed.</p>}
        </article>
      </div>
      <nav aria-label="Public resources" className={styles.links}><Link href="/symptoms">Search symptoms</Link><Link href="/doctors">Browse doctors</Link><Link href="/emergency">Emergency help</Link><Link href="/patient">Return to dashboard</Link></nav>
    </div>
  );
}
