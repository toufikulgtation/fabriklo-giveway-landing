import { lazy, Suspense } from "react";
import Landing from "./pages/Landing";

// Lazy so public visitors do not download the admin dashboard code.
const Admin = lazy(() => import("./pages/Admin"));

/**
 * Tiny pathname switch instead of a router dependency:
 *   /       -> public landing + registration
 *   /admin  -> admin dashboard (login, stats, draw, winners, redeem)
 * Vite dev/preview serve index.html for /admin automatically (SPA fallback).
 * On static production hosting (Vercel/Netlify), add a rewrite of /admin
 * (or all non-file paths) to /index.html — see README "Admin page".
 */
export default function App() {
  const path = window.location.pathname.replace(/\/+$/, "") || "/";
  if (path === "/admin") {
    return (
      <Suspense
        fallback={
          <div className="flex min-h-screen items-center justify-center bg-cream text-[14px] font-medium text-muted">
            Loading admin…
          </div>
        }
      >
        <Admin />
      </Suspense>
    );
  }
  return <Landing />;
}
