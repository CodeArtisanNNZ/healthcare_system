import Link from "next/link";

import { entities, type Row } from "@/models/entities";
import { fileUrl } from "@/lib/storage";

export async function DirectoryCard({
  kind,
  row,
  specialty,
}: {
  kind: string;
  row: Row;
  specialty?: string;
}) {
  const entity = entities[kind];
  const image = await fileUrl("directory-images", row.image_path);
  const profileHref =
    kind === "doctors"
      ? `/doctors/${row.id}`
      : kind === "hospitals"
        ? `/hospitals/${row.id}`
        : kind === "caregivers"
          ? `/caregivers/${row.id}`
          : "";
  const eyebrow =
    specialty ||
    (kind === "hospitals" && row.category
      ? String(row.category)
      : entity.singular);

  return (
    <article className="card directory-card">
      {image && (
        <img
          className="directory-image"
          src={image}
          alt={String(row[entity.nameKey])}
        />
      )}
      <div>
        <p className="eyebrow">{eyebrow}</p>
        <h2>
          {profileHref ? (
            <Link href={profileHref}>{String(row[entity.nameKey])}</Link>
          ) : (
            String(row[entity.nameKey])
          )}
        </h2>
        <dl>
          {entity.fields
            .filter(
              (field) =>
                ![
                  entity.nameKey,
                  "user_id",
                  "specialty_id",
                  "status",
                  ...(kind === "doctors"
                    ? [
                        "phone",
                        "email",
                        "source_url",
                        "verified_on",
                        "registration_no",
                        "gender",
                        "qualification",
                        "chamber_address",
                        "district",
                        "follow_up_fee",
                        "available_days",
                        "conditions_treated",
                        "bio",
                        "verification_status",
                      ]
                    : []),
                  ...(kind === "caregivers"
                    ? ["phone", "email", "internal_notes", "source_or_agency"]
                    : []),
                ].includes(field.key),
            )
            .map((field) =>
              row[field.key] !== null &&
              row[field.key] !== undefined &&
              row[field.key] !== "" ? (
                <div key={field.key}>
                  <dt>{field.label}</dt>
                  <dd>{String(row[field.key])}</dd>
                </div>
              ) : null,
            )}
        </dl>
        <div className="directory-actions">
          {profileHref && (
            <Link
              className="button secondary hc-action-button"
              data-action="open"
              href={profileHref}
            >
              View profile
            </Link>
          )}
          {kind === "doctors" ? (
            <Link
              className="button secondary hc-action-button"
              data-action="appointment"
              href={`/appointments/request?doctor=${row.id}`}
            >
              Request appointment
            </Link>
          ) : kind === "caregivers" ? (
            <Link
              className="button secondary hc-action-button"
              data-action="caregiver"
              href="/caregivers"
            >
              Request caregiver
            </Link>
          ) : row.phone ? (
            <a
              className="button secondary"
              href={"tel:" + String(row.phone).replace(/[^+\d]/g, "")}
            >
              Call
            </a>
          ) : null}
          {row.driver_phone && (
            <a
              className="button secondary"
              href={"tel:" + String(row.driver_phone).replace(/[^+\d]/g, "")}
            >
              Call service
            </a>
          )}
        </div>
      </div>
    </article>
  );
}
