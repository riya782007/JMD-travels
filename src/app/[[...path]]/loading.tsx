import { LoaderCircle } from "lucide-react";
export default function Loading() {
  return (
    <main className="state">
      <LoaderCircle className="motion-safe:animate-spin" />
      <p role="status">Loading workspace…</p>
    </main>
  );
}
