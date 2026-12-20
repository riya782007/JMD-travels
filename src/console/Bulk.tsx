"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
export function Bulk() {
  const [ids, select] = useState<string[]>([]);
  useEffect(() => {
    const sync = () =>
      select(
        Array.from(
          document.querySelectorAll<HTMLInputElement>(".chooseContact:checked"),
        ).map((b) => b.value),
      );
    document.addEventListener("change", sync);
    return () => document.removeEventListener("change", sync);
  }, []);
  return (
    <div className="actions bulk">
      <button
        type="button"
        className="secondary"
        onClick={(e) => {
          const boxes = Array.from(
            e.currentTarget.form!.querySelectorAll<HTMLInputElement>(
              ".chooseContact",
            ),
          );
          const all = boxes.some((b) => b.checked);
          for (const b of boxes) b.checked = !all;
          select(all ? [] : boxes.map((b) => b.value));
        }}
      >
        {ids.length ? "Clear selection" : "Select page"}
      </button>
      <output>{ids.length} selected</output>
      {ids.length > 0 && (
        <Link href={"/retention?ids=" + ids.join(",")}>Build audience</Link>
      )}
    </div>
  );
}
