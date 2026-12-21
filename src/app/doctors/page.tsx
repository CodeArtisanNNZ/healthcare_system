import { currentUser } from "@/lib/auth";
import { directory, lookups, queryParams, type Params } from "@/lib/data";
import { browsePublicDirectory, listPublicSpecialties } from "@/lib/public-directory";
import { healthcareLocations } from "@/lib/locations";
import { DirectoryCard, Empty, Heading, Pager, Search } from "@/components/ui";

export default async function DoctorsPage({
  searchParams,
}: {
  searchParams: Promise<Params>;
}) {
  const signedIn = (await currentUser())?.status === "Active";

  const { q, location, specialty, page } = queryParams(await searchParams);
  const [rows, specialties] = await Promise.all([
    (signedIn ? directory : browsePublicDirectory)("doctors", q, page, location, { specialty }),
    signedIn ? lookups("specialties") : listPublicSpecialties(),
  ]);
  const specialtyNames = new Map(
    specialties.map((item) => [String(item.id), String(item.name)]),
  );

  return (
    <div className="container section">
      <Heading title="Doctors" eyebrow="HEALTHCARE DIRECTORY">
        Search by doctor name, specialty or Dhaka area. To search by symptoms, use the <a href="/symptoms">public symptom assistant</a>.
      </Heading>

      <Search
        q={q}
        placeholder="Doctor name, specialty or symptom"
        extras={
          <>
            <select name="location" defaultValue={location} aria-label="Location">
              <option value="">All Dhaka locations</option>
              {healthcareLocations.map((item) => (
                <option key={item} value={item}>{item}</option>
              ))}
            </select>
            <select name="specialty" defaultValue={specialty} aria-label="Specialty">
              <option value="">All specialties</option>
              {specialties.map((item) => (
                <option key={String(item.id)} value={String(item.name)}>
                  {String(item.name)}
                </option>
              ))}
            </select>
          </>
        }
      />

      {rows.length ? (
        <div className="cards directory">
          {rows.map((row) => (
            <DirectoryCard
              key={String(row.id)}
              kind="doctors"
              row={row}
              specialty={
                row.specialty_id
                  ? specialtyNames.get(String(row.specialty_id))
                  : row.specialization
                    ? String(row.specialization)
                    : "Doctor"
              }
            />
          ))}
        </div>
      ) : (
        <Empty>No doctors found. Try the doctor's full or partial name, another specialty, symptom or nearby area.</Empty>
      )}

      <Pager
        page={page}
        hasNext={rows.length === 24}
        q={q}
        location={location}
        path="/doctors"
        filters={{ specialty }}
      />
    </div>
  );
}
