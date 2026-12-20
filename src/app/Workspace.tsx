"use client";
import Link from "next/link";
import { useState, useEffect } from "react";
import {
  LayoutDashboard,
  Users,
  Files,
  Upload,
  Layers,
  LogOut,
  CalendarDays,
  ShieldCheck,
  HeartHandshake,
  PanelLeft,
  Search,
  Columns3,
  Clapperboard,
  Send,
  PenTool,
  Plus,
  BriefcaseBusiness,
} from "lucide-react";
import { Brand } from "./Brand";
import { Form } from "./ui";
const routes = [
  ["/dashboard", "Dashboard", LayoutDashboard, "Workspace"],
  ["/contacts", "Contacts", Users],
  ["/pipeline", "Sales pipeline", Columns3],
  ["/bookings", "Bookings", BriefcaseBusiness],
  ["/retention", "Retention centre", HeartHandshake, "Growth"],
  ["/segments", "Segments", Layers],
  ["/campaigns", "Campaign studio", Send],
  ["/creative", "Creative studio", PenTool],
  ["/video", "Video studio", Clapperboard],
  ["/import", "Import", Upload, "Data tools"],
  ["/review/duplicates", "Duplicate review", Files],
] as const;
export default function Workspace({
  route,
  role,
  children,
}: {
  route: string;
  role: string;
  children: React.ReactNode;
}) {
  const [compact, toggle] = useState(false);
  useEffect(() => {
    const el = document.documentElement;
    el.dataset.rail = compact ? "mini" : "full";
    return () => {
      delete el.dataset.rail;
    };
  }, [compact]);
  const owner = role === "owner";
  const title = routes.find(([url]) => route.startsWith(url))?.[1];
  return (
    <div className="workspace">
      <a className="skip" href="#content">
        Skip to content
      </a>
      <header className="rail">
        <Link href="/dashboard">
          <Brand />
        </Link>
        <nav aria-label="Workspace">
          {routes
            .filter(
              ([url]) =>
                owner ||
                [
                  "/dashboard",
                  "/contacts",
                  "/segments",
                  "/import",
                  "/review/duplicates",
                ].includes(url),
            )
            .map(([url, label, Icon, caption]) => (
              <div key={url}>
                {caption && <span className="caption">{caption}</span>}
                <Link
                  title={label}
                  aria-label={label}
                  aria-current={title === label ? "page" : undefined}
                  href={url}
                >
                  <Icon />
                  <span>{label}</span>
                </Link>
              </div>
            ))}
        </nav>
        <Form action="logout" className="user">
          <span className="account">
            <ShieldCheck />
          </span>
          <div>
            <b className="capitalize">{role}</b>
            <small>JMD Vacations</small>
          </div>
          <button aria-label="Sign out" title="Sign out">
            <LogOut />
          </button>
        </Form>
      </header>
      <div className="stage">
        <div className="bar" role="region" aria-label="Workspace context">
          <button
            className="fold"
            aria-label="Toggle navigation"
            aria-expanded={!compact}
            onClick={() => toggle(!compact)}
          >
            <PanelLeft />
          </button>
          <form action="/contacts" role="search">
            <label className="field">
              <Search />
              <input
                type="search"
                aria-label="Global customer search"
                name="q"
                placeholder="Find a customer, phone, city or tag…"
              />
            </label>
          </form>
          <div className="today" suppressHydrationWarning>
            <CalendarDays />
            {new Date().toLocaleDateString("en-GB", {
              weekday: "short",
              day: "numeric",
              month: "short",
              year: "numeric",
              timeZone: "Asia/Kolkata",
            })}
          </div>
          <details className="quick">
            <summary>
              <Plus /> Quick add
            </summary>
            <aside>
              <Link href="/contacts/new">Add customer</Link>
              {owner && (
                <>
                  <Link href="/pipeline?new=1">Create enquiry</Link>
                  <Link href="/bookings?new=1">Record booking</Link>
                  <Link href="/campaigns">Prepare campaign</Link>
                </>
              )}
            </aside>
          </details>
        </div>
        <main id="content" className="space-y-5">
          {children}
        </main>
      </div>
    </div>
  );
}
