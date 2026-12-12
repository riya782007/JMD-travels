import type { Fields } from "@/domain/model";
export const label = (s: string) => s.replaceAll("_", " ");
export function Form({
  action,
  expected,
  id,
  children,
  filter,
  className = "flex flex-wrap items-end gap-3",
}: {
  action: string;
  expected?: string;
  id?: string;
  children: React.ReactNode;
  filter?: Fields;
  className?: string;
}) {
  return (
    <form action="/api" method="post" className={className}>
      <input type="hidden" name="action" value={action} />
      {expected && <input type="hidden" name="expected" value={expected} />}
      {id && <input type="hidden" name="id" value={id} />}
      {filter && (
        <input
          type="hidden"
          name="filter"
          value={new URLSearchParams(filter).toString()}
        />
      )}
      {children}
    </form>
  );
}
export function Input({
  name,
  title,
  value,
  required = true,
  type = "text",
}: {
  name: string;
  title?: string;
  value?: string;
  required?: boolean;
  type?: string;
}) {
  return (
    <label>
      {title ?? name}
      <input name={name} defaultValue={value} required={required} type={type} />
    </label>
  );
}
export function Select({
  name,
  title,
  options,
  value,
  any = false,
}: {
  name: string;
  title?: string;
  options: readonly string[];
  value?: string;
  any?: boolean;
}) {
  return (
    <label>
      {title ?? name}
      <select name={name} defaultValue={value}>
        {any && <option value="">Any</option>}
        {options.map((o) => (
          <option key={o} value={o}>
            {label(o)}
          </option>
        ))}
      </select>
    </label>
  );
}
export function Badge({ value }: { value: string }) {
  return (
    <span className="badge" data-state={value}>
      {label(value)}
    </span>
  );
}
export function Entry({ values }: { values?: Fields }) {
  return (
    <div className="grid sm:grid-cols-2 gap-4 w-full">
      {[
        "Name",
        ...(!values ? ["Phone", "Email"] : []),
        "City",
        "Destination",
        "Tags",
        "Last Contact",
        "Notes",
      ].map((k) => (
        <Input
          key={k}
          name={k}
          title={k === "Destination" ? "Travel interests" : k}
          required={false}
          value={values?.[k]}
        />
      ))}
      <small>
        Separate tags and interests with commas. Dates accept DD/MM/YYYY,
        MM/YYYY or YYYY.
      </small>
    </div>
  );
}
