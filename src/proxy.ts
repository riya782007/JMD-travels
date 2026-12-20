import { NextRequest, NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { config as settings, cookieOptions } from "./server/security";
export async function proxy(req: NextRequest) {
  const { url, key } = settings();
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const policy = [
    "default-src 'self'",
    `media-src 'self' blob: ${url}`,
    `img-src 'self' data: blob: ${url}`,
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' ${process.env.NODE_ENV === "development" ? "'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    `connect-src 'self' ${url}`,
    "form-action 'self'",
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'none'",
  ].join("; ");
  req.headers.set("Content-Security-Policy", policy);
  let response = NextResponse.next({ request: { headers: req.headers } });
  if (url) {
    const policyCookie = cookieOptions(req.headers.get("host") || "");
    const db = createServerClient(url, key, {
      cookieOptions: policyCookie,
      cookies: {
        getAll: () => req.cookies.getAll(),
        setAll(values) {
          for (const { name, value } of values) req.cookies.set(name, value);
          response = NextResponse.next({ request: { headers: req.headers } });
          for (const { name, value, options } of values)
            response.cookies.set(name, value, {
              ...options,
              ...policyCookie,
              maxAge: options.maxAge === 0 ? 0 : policyCookie.maxAge,
            });
        },
      },
    });
    await db.auth.getUser();
  }
  response.headers.set("Content-Security-Policy", policy);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
