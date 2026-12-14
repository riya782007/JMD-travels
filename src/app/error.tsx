"use client";
import Link from "next/link";
import { CircleAlert } from "lucide-react";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="state">
      <CircleAlert />
      <h1>Couldn’t load this page</h1>
      <p>Check your connection and try again.</p>
      <button onClick={() => reset()}>Try again</button>
      <Link href="/login">Return to sign in</Link>
    </main>
  );
}
