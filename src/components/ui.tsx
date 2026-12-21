import Link from "next/link";
import type { ReactNode } from "react";
import { entities, type Row, type Entity } from "@/models/entities";


export function Heading({
  eyebrow = "HEALTHCARE CENTRAL",
  title,
  children,
}: {
  eyebrow?: string;
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="page-heading">
      <p className="eyebrow">{eyebrow}</p>
      <h1>{title}</h1>
      {children && <div className="muted">{children}</div>}
    </div>
  );
}

export function Search({
  q = "",
  placeholder = "Search",
  extras,
}: {
  q?: string;
  placeholder?: string;
  extras?: ReactNode;
}) {
  return (
    <form className="search" method="get">
      <label className="sr-only" htmlFor="q">{placeholder}</label>
      <input id="q" name="q" defaultValue={q} placeholder={placeholder} maxLength={160} />
      {extras}
      <button className="hc-action-button" data-action="search">Search</button>
    </form>
  );
}

export function Pager({
  page,
  hasNext,
  q = "",
  location = "",
  path = "",
  filters = {},
}: {
  page: number;
  hasNext: boolean;
  q?: string;
  location?: string;
  path?: string;
  filters?: Record<string, string>;
}) {
  function href(targetPage: number) {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (location) params.set("location", location);
    for (const [key, value] of Object.entries(filters)) {
      if (value) params.set(key, value);
    }
    params.set("page", String(targetPage));
    return `${path}?${params.toString()}`;
  }

  return (
    <nav className="pager" aria-label="Pagination">
      {page > 1 && <Link className="button secondary" href={href(page - 1)}>← Previous</Link>}
      <span>Page {page}</span>
      {hasNext && <Link className="button secondary" href={href(page + 1)}>Next →</Link>}
    </nav>
  );
}

export function Empty({ children = "No results found. Try another search." }: { children?: ReactNode }) {
  return <div className="empty">{children}</div>;
}

export function Fields({
  entity,
  row = {},
  specialties = [],
  medicines = [],
}: {
  entity: Entity;
  row?: Partial<Row>;
  specialties?: Row[];
  medicines?: Row[];
}) {
  return (
    <div className="form-grid">
      {entity.fields.map((field) => {
        const options =
          field.key === "specialty_id"
            ? specialties.map((item) => ({ value: item.id, label: String(item.name) }))
            : field.key === "medicine_id"
              ? medicines.map((item) => ({ value: item.id, label: String(item.name) }))
              : field.options?.map((item) => ({ value: item, label: item }));

        return (
          <label key={field.key}>
            {field.label}{field.required ? " *" : ""}
            {field.type === "textarea" ? (
              <textarea name={field.key} defaultValue={String(row[field.key] ?? "")} maxLength={4000} />
            ) : options ? (
              <select
                name={field.key}
                defaultValue={String(row[field.key] ?? (field.key === "status" ? "Active" : ""))}
                required={field.required}
              >
                <option value="">Select…</option>
                {options.map((option) => (
                  <option value={option.value} key={option.value}>{option.label}</option>
                ))}
              </select>
            ) : (
              <input
                name={field.key}
                type={
                  field.type === "number"
                    ? "number"
                    : field.type === "email"
                      ? "email"
                      : field.type === "date"
                        ? "date"
                        : "text"
                }
                min={field.type === "number" ? 0 : undefined}
                step={field.type === "number" ? "any" : undefined}
                required={field.required}
                maxLength={300}
                defaultValue={String(row[field.key] ?? "")}
              />
            )}
          </label>
        );
      })}
    </div>
  );
}

export {DirectoryCard} from "@/views/directory-card";
