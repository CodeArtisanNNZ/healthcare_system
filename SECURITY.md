# Security and privacy

This repository is public. Never include patient records, OTPs, environment values, private contact lists or browser network exports in issues or pull requests.

- Keep service-role credentials and operator passwords in server-side deployment settings. Only public configuration may use the NEXT_PUBLIC_ prefix.
- The guest directory reads selected columns for active listings. The server checks identity and role for privileged operations. Verify database policies independently in staging.
- Use synthetic data for tests and demonstrations. Keep external clinical processing disabled unless the deployment has appropriate authorization.
- If a credential is exposed, revoke or rotate it immediately. Removing the current file leaves earlier Git history intact.
- Report a concern privately to the maintainer with the affected route, approximate time and a redacted description.
