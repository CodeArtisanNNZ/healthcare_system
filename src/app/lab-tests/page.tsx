import Link from "next/link";
import { directory, queryParams, type Params } from "@/models/directory";
import { DirectoryCard, Empty, Heading, Pager, Search } from "@/components/ui";

export default async function LabTestsPage({
  searchParams,
}: {
  searchParams: Promise<Params>;
}) {

  const { q, location, page } = queryParams(await searchParams);
  const rows = await directory("lab_tests", q, page, location);

  return (
    <div className="container section">
      <Heading title="Lab tests & diagnostic centres" eyebrow="HEALTHCARE DIRECTORY">
        Browse available diagnostic tests and the centres that provide them, or search by test, laboratory or location.
      </Heading>

      <Search
        q={q}
        placeholder="Search tests or laboratories"
        extras={
          <input
            name="location"
            defaultValue={location}
            placeholder="Location, e.g. Dhaka or Mirpur"
            maxLength={100}
            aria-label="Location"
          />
        }
      />

      {rows.length ? (
        <div className="cards directory">
          {rows.map((row) => (
            <div key={String(row.id)}><DirectoryCard kind="lab_tests" row={row} /><Link className="button" href={"/lab-tests/request?test="+encodeURIComponent(String(row.id))}>Request lab booking</Link></div>
          ))}
        </div>
      ) : (
        <Empty>No lab tests found. Try a broader test, laboratory or location.</Empty>
      )}

      <Pager
        page={page}
        hasNext={rows.length === 24}
        q={q}
        location={location}
        path="/lab-tests"
      />
    </div>
  );
}
