import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { billingReady, tariff, membership } from "@/lib/applink";
import { ActionForm } from "@/components/action-form";
import {
  requestMembership,
  verifyMembership,
  refreshSubscription,
  cancelMembership,
} from "./actions";

export default async function Membership() {
  const user = await requireUser("patient");
  const m = await membership(user.id).catch(() => null);
  const price = tariff(),
    ready = billingReady();
  const linked = m?.phase === "linked" && !!m.verified_at;
  const active =
    ready &&
    linked &&
    m.status === "REGISTERED" &&
    !!m.checked_at &&
    Date.now() - Date.parse(m.checked_at) < 120000;
  const challenge =
    m?.phase === "challenged" && Date.parse(m.challenge_until) > Date.now();
  return (
    <section className="auth card">
      <p className="eyebrow">HCCBD MEMBERSHIP · BANGLALINK APPLINK</p>
      <h1>Care for your family, in one place.</h1>
      <p>
        Activate membership to upload medical records, request appointments,
        book lab tests and request home care.
      </p>
      <p>
        <strong>
          {active
            ? "Active"
            : linked
              ? "Linked · refresh to confirm status"
              : "Subscription required"}
        </strong>
        {m?.subscriber_id && <> · Number ending {m.subscriber_id.slice(-4)}</>}
      </p>
      <p>
        Membership price: <strong>{price || "Awaiting approved tariff"}</strong>
      </p>
      <p className="muted">
        Recurring carrier billing. Consultation, lab and caregiver fees are
        separate. Cancel anytime. Existing records and requests remain
        accessible after cancellation.
      </p>
      {!ready && (
        <p className="notice">
          Subscription billing is not available yet. No payment will be taken.
        </p>
      )}
      {ready &&
        !active &&
        (!linked || m.status === "UNREGISTERED") &&
        !challenge && (
          <ActionForm action={requestMembership} label="Send verification code">
            <input type="hidden" name="tariff" value={price || ""} />
            <label>
              Banglalink mobile number
              <input
                name="phone"
                type="tel"
                required
                autoComplete="tel"
                maxLength={20}
                defaultValue={
                  linked
                    ? m.subscriber_id.replace("tel:88", "")
                    : user.phone || ""
                }
                readOnly={!!linked}
              />
            </label>
            <label>
              <span>
                <input type="checkbox" name="consent" value="yes" required /> I
                agree to recurring charges of {price} from my mobile balance
                until cancellation. Entering the verification code authorizes
                activation.
              </span>
            </label>
          </ActionForm>
        )}
      {ready && challenge && (
        <ActionForm
          action={verifyMembership}
          label="Verify & activate subscription"
        >
          <label>
            Verification code
            <input
              name="otp"
              required
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={8}
            />
          </label>
        </ActionForm>
      )}
      {ready && linked && (
        <>
          <ActionForm
            action={refreshSubscription}
            label="Refresh subscription status"
          >
            <p className="muted">
              Check the current status directly with AppLink.
            </p>
          </ActionForm>
          <ActionForm
            action={cancelMembership}
            label="Cancel subscription"
            confirm="Cancel recurring membership?"
          >
            <input type="hidden" name="confirm" value="yes" />
          </ActionForm>
        </>
      )}
      <p>
        <Link href="/patient/prescriptions">Existing prescriptions</Link> ·{" "}
        <Link href="/patient/reports">Existing reports</Link>
      </p>
      <p>
        <Link href="/patient/appointments">Existing appointments</Link> ·{" "}
        <Link href="/patient/lab-bookings">Lab requests</Link> ·{" "}
        <Link href="/patient/caregiver-requests">Care requests</Link>
      </p>
      <p>
        <Link className="button secondary" href="/patient">
          Patient dashboard
        </Link>{" "}
        <Link href="/">Browse services</Link>
      </p>
    </section>
  );
}
