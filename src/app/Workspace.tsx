import Link from "next/link";
import {
  LayoutDashboard,
  Users,
  Files,
  Upload,
  Layers,
  LogOut,
  ChevronRight,
  CalendarDays,
  ShieldCheck,
} from "lucide-react";
import { Brand } from "./Brand";
import { Form } from "./ui";
const routes = [
  { href: "/dashboard", title: "Dashboard", icon: LayoutDashboard },
  { href: "/contacts", title: "Contacts", icon: Users },
  { href: "/segments", title: "Segments", icon: Layers },
  { href: "/import", title: "Import", icon: Upload },
  { href: "/review/duplicates", title: "Duplicate review", icon: Files },
];
export default function Workspace({
  route,
  role,
  children,
}: {
  route: string;
  role: string;
  children: React.ReactNode;
}) {
  const current = routes.find(({ href }) => route.startsWith(href));
  const detail = route.startsWith("/contacts/");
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
          {routes.map(({ href, icon: Icon, title }, i) => (
            <div key={href}>
              {(i === 0 || i === 3) && (
                <span className="caption">
                  {i === 0 ? "Workspace" : "Data tools"}
                </span>
              )}
              <Link
                aria-current={current?.href === href ? "page" : undefined}
                href={href}
              >
                <Icon />
                {title}
              </Link>
            </div>
          ))}
        </nav>
        <div className="ridge" />
        <Form action="logout" className="user">
          <span className="account">
            <ShieldCheck />
          </span>
          <div>
            <b className="capitalize">{role}</b>
            <small>JMD Vacations</small>
          </div>
          <button title="Sign out" aria-label="Sign out">
            <LogOut />
          </button>
        </Form>
      </header>
      <div className="stage">
        <div className="bar" role="region" aria-label="Workspace context">
          <div>
            Workspace
            <ChevronRight />
            {detail ? (
              <>
                <Link href="/contacts" aria-label="Back to contacts">
                  Contacts
                </Link>
                <ChevronRight />
                {route === "/contacts/new" ? "New contact" : "Profile"}
              </>
            ) : (
              <strong>{current?.title}</strong>
            )}
          </div>
          <div>
            <CalendarDays />
            {new Date().toLocaleDateString("en-GB", {
              weekday: "short",
              day: "numeric",
              month: "short",
              year: "numeric",
              timeZone: "Asia/Kolkata",
            })}
          </div>
        </div>
        <main id="content" className="space-y-5">
          {children}
        </main>
      </div>
    </div>
  );
}
