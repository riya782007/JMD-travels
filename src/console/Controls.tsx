"use client";
import { useActionState, useRef, useState, useEffect } from "react";
import { save } from "./actions";
import type { Operation } from "./operations";
import { X, Printer } from "lucide-react";
export function Editor({
  op,
  children,
  label,
}: {
  op: Operation;
  children: React.ReactNode;
  label: string;
}) {
  const [result, action, busy] = useActionState(save.bind(null, op), "");
  return (
    <form action={action} className="editor">
      <div className="inputgrid">{children}</div>
      <div className="actions">
        <button disabled={busy}>{busy ? "Saving…" : label}</button>
        {result && (
          <span role={result === "Saved" ? "status" : "alert"}>{result}</span>
        )}
      </div>
    </form>
  );
}
export function Modal({
  title,
  children,
  primary = false,
  initiallyOpen = false,
}: {
  initiallyOpen?: boolean;
  title: string;
  children: React.ReactNode;
  primary?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (initiallyOpen) ref.current?.showModal();
  }, [initiallyOpen]);
  return (
    <>
      <button
        className={primary ? "" : "secondary"}
        onClick={() => ref.current?.showModal()}
      >
        {title}
      </button>
      <dialog ref={ref} aria-label={title}>
        <div className="line">
          <h2>{title}</h2>
          <button
            className="secondary"
            aria-label="Close"
            onClick={() => ref.current?.close()}
          >
            <X />
          </button>
        </div>
        {children}
      </dialog>
    </>
  );
}
export function Print() {
  return (
    <button className="secondary" onClick={() => window.print()}>
      <Printer /> Print / PDF
    </button>
  );
}
export function CustomerPicker({
  options,
  selected,
}: {
  options: string[][];
  selected?: string;
}) {
  const [term, set] = useState("");
  const matches = options.filter(
    ([id, label]) =>
      id === selected || label.toLowerCase().includes(term.toLowerCase()),
  );
  return (
    <>
      <label>
        Find customer
        <input
          type="search"
          placeholder="Filter by name or city"
          value={term}
          onChange={(e) => set(e.target.value)}
        />
      </label>
      <label>
        Customer
        <select
          required
          key={term}
          defaultValue={selected || ""}
          name="customer"
        >
          <option value="">Choose customer</option>
          {matches.map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
      </label>
    </>
  );
}
