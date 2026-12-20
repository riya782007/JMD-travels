import { ArrowRight, Mail, ShieldCheck } from "lucide-react";
import { Brand } from "../Brand";
import Password from "./Password";

export default async function Login({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  return (
    <main className="login">
      <div className="loginLeft">
        <Brand />
        <div className="loginBox">
          <h1>Sign in</h1>
          <p>Access your JMD Travel Intelligence workspace.</p>
          <form action="/api" method="post">
            <label>
              Email address
              <span className="field">
                <Mail />
                <input
                  type="email"
                  name="email"
                  placeholder="you@company.com"
                  required
                  autoComplete="username"
                />
              </span>
            </label>
            <Password />
            {(await searchParams).error && (
              <p role="alert">Check your email and password and try again.</p>
            )}
            <button name="action" value="login">
              Sign in <ArrowRight />
            </button>
          </form>
        </div>
        <small>
          <ShieldCheck /> Private workspace for authorised staff
        </small>
      </div>
      <div className="scenic" aria-hidden="true" />
    </main>
  );
}
