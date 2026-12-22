type PilotProfile = { id: string; role: string; status: string };
type VerifiedAuthIdentity = {
  id: string;
  email?: string | null;
  email_confirmed_at?: string | null;
};

const canonicalEmail = (value?: string | null) => value?.trim().toLowerCase() || "";

// A profile email or user-supplied metadata is never an authorization source.
// The calling server component must use Supabase Auth getUser().
export function isOwnerBrainPilotIdentity(
  profile: PilotProfile | null,
  verified: VerifiedAuthIdentity | null,
  configuredEmail?: string,
): boolean {
  const owner = canonicalEmail(configuredEmail);
  return Boolean(
    owner &&
    profile?.role === "patient" &&
    profile.status === "Active" &&
    verified?.id === profile.id &&
    verified.email_confirmed_at &&
    canonicalEmail(verified.email) === owner
  );
}
