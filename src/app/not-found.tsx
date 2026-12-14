import Link from "next/link";
import { Compass } from "lucide-react";
export default function NotFound() {
  return (
    <main className="state">
      <Compass />
      <h1>Page not found</h1>
      <Link href="/contacts" className="button">
        Return to contacts
      </Link>
    </main>
  );
}
