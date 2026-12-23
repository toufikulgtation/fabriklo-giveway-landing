import { useCallback, useEffect, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import {
  Ban,
  Bell,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Download,
  Eye,
  EyeOff,
  FileClock,
  LayoutDashboard,
  Loader2,
  Lock,
  LogOut,
  Mail,
  Minus,
  PackageCheck,
  Plus,
  RefreshCw,
  RotateCcw,
  ScrollText,
  Search,
  ShieldCheck,
  Shuffle,
  Ticket,
  TriangleAlert,
  Trophy,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { adminApi, ApiError } from "../lib/api";
import type {
  AdminAuditEntry,
  AdminRegistration,
  AdminStats,
  AdminWinner,
  DrawResult,
} from "../lib/api";
import { logo } from "../assets/images";

/**
 * Fabriklo Giveaway Admin Panel (/admin) — approved Pixso design, 6 screens:
 * Login, Dashboard, Registrations, Draw (+ final-confirm modal),
 * Winners & Redeem, Audit Log. Access is admin-only: no public sign-up,
 * session is the httpOnly cookie set by POST /api/admin/login.
 * Registration is unlimited; winners are selected by draw.
 */

const SIZES = ["M", "L", "XL", "XXL"] as const;
const PAGE_LIMIT = 15;
const SIZE_BAR: Record<string, string> = {
  M: "bg-brand",
  L: "bg-navy",
  XL: "bg-green",
  XXL: "bg-magenta",
};
const AVATAR_BG = ["bg-green", "bg-magenta", "bg-navy", "bg-[#b97a12]", "bg-[#2c5f7c]"];

type Screen = "dashboard" | "registrations" | "draw" | "winners" | "audit";

function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 7) return phone;
  return `${digits.slice(0, 5)}XX-XXX${digits.slice(-3)}`;
}

function initials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");
}

function avatarBg(name: string): string {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) % AVATAR_BG.length;
  return AVATAR_BG[h];
}

function fmtDate(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function fmtDateTime(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

function timeAgo(iso: string): string {
  const mins = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} hr ago`;
  return fmtDate(iso);
}

function errMsg(err: unknown): string {
  return err instanceof ApiError ? err.message : "Something went wrong. Please try again.";
}
const is401 = (err: unknown) => err instanceof ApiError && err.status === 401;

function ColourStrip() {
  return (
    <div className="flex h-[5px]" aria-hidden>
      <span className="flex-1 bg-brand" />
      <span className="flex-1 bg-mint" />
      <span className="flex-1 bg-navy" />
      <span className="flex-1 bg-green" />
      <span className="flex-1 bg-magenta" />
    </div>
  );
}

function LogoTile({ size = 48 }: { size?: number }) {
  return (
    <div
      className="flex flex-none items-center justify-center rounded-[13px] bg-paper"
      style={{ width: size, height: size }}
    >
      <img src={logo} alt="Fabriklo logo" style={{ height: size * 0.75 }} className="w-auto" />
    </div>
  );
}

function StatusPill({ status, isWinner }: { status: string; isWinner?: boolean }) {
  const map: Record<string, { label: string; cls: string }> = {
    confirmed: { label: isWinner ? "Winner" : "Confirmed", cls: "bg-[#e4f2ea] text-green" },
    redeemed: { label: "Redeemed", cls: "bg-[#e8e6f5] text-navy" },
    cancelled: { label: "Cancelled", cls: "bg-[#fde8e9] text-brand-dark" },
    pending_otp: { label: "Pending OTP", cls: "bg-[#fbf0dc] text-[#b97a12]" },
  };
  const s = map[status] ?? { label: status, cls: "bg-sand text-muted" };
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12.5px] font-bold ${s.cls}`}>
      <span className="h-[7px] w-[7px] rounded-full bg-current" />
      {s.label}
    </span>
  );
}

function SizeTag({ size }: { size: string | null }) {
  return (
    <span className="inline-block min-w-[44px] rounded-[9px] bg-sand px-2 py-1.5 text-center text-[13.5px] font-extrabold text-ink">
      {size ?? "—"}
    </span>
  );
}

function Participant({ name, phone }: { name: string; phone: string }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <span
        className={`flex h-10 w-10 flex-none items-center justify-center rounded-full text-[13px] font-extrabold text-white ${avatarBg(name)}`}
      >
        {initials(name)}
      </span>
      <span className="min-w-0">
        <span className="block truncate text-[14.5px] font-bold text-ink">{name}</span>
        <span className="block text-[12.5px] font-medium text-faint">{maskPhone(phone)}</span>
      </span>
    </div>
  );
}

function Spinner({ label }: { label: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-14 text-[14px] font-semibold text-muted">
      <Loader2 className="h-5 w-5 animate-spin" /> {label}
    </div>
  );
}

function Empty({ title, sub }: { title: string; sub: string }) {
  return (
    <div className="py-14 text-center">
      <p className="text-[15px] font-bold text-ink">{title}</p>
      <p className="mt-1 text-[13.5px] font-medium text-faint">{sub}</p>
    </div>
  );
}

function Pagination({
  page,
  total,
  limit,
  onPage,
}: {
  page: number;
  total: number;
  limit: number;
  onPage: (p: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / limit));
  if (total === 0) return null;
  const from = (page - 1) * limit + 1;
  const to = Math.min(total, page * limit);
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#f0e9da] pt-4">
      <p className="text-[13px] font-semibold text-faint">
        Showing {from}–{to} of {total.toLocaleString()}
      </p>
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPage(page - 1)}
          className="flex h-9 w-9 items-center justify-center rounded-[10px] border border-line bg-paper text-body disabled:opacity-40"
          aria-label="Previous page"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <span className="text-[13px] font-bold text-ink">
          {page} / {pages}
        </span>
        <button
          type="button"
          disabled={page >= pages}
          onClick={() => onPage(page + 1)}
          className="flex h-9 w-9 items-center justify-center rounded-[10px] border border-line bg-paper text-body disabled:opacity-40"
          aria-label="Next page"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-[18px] border border-line bg-[#fffdf8] p-6 sm:p-7 ${className}`}>
      {children}
    </section>
  );
}

function CardHead({ title, sub, right }: { title: string; sub?: string; right?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h3 className="text-[17px] font-extrabold text-ink">{title}</h3>
        {sub && <p className="mt-1 text-[13px] font-medium text-faint">{sub}</p>}
      </div>
      {right}
    </div>
  );
}

const inputCls =
  "h-12 w-full rounded-xl border border-warm-border bg-white px-4 text-[14.5px] font-medium text-ink outline-none placeholder:text-faint focus:border-navy";
const labelCls = "mb-2 block text-[13.5px] font-bold text-ink";

/* ------------------------------- Login ------------------------------- */

function LoginScreen({
  notice,
  onLoggedIn,
}: {
  notice: string | null;
  onLoggedIn: (email: string) => void;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [keep, setKeep] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await adminApi.login({ email: email.trim(), password });
      onLoggedIn(res.email);
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setBusy(false);
    }
  }

  const points = [
    { icon: Lock, title: "Admin-only access", sub: "No public sign-up. Accounts are created by Fabriklo only." },
    { icon: ScrollText, title: "Every action recorded", sub: "Draws, cancellations and redemptions go to the audit log." },
    { icon: Trophy, title: "Winners by draw", sub: "Random draw from confirmed registrations, batch by batch." },
  ];

  return (
    <div className="min-h-screen bg-cream">
      <ColourStrip />
      <div className="mx-auto grid min-h-[calc(100vh-5px)] max-w-[1440px] lg:grid-cols-[42%_58%]">
        <aside className="relative hidden flex-col bg-navy p-12 text-white lg:flex">
          <div className="pointer-events-none absolute inset-4 rounded-[22px] border border-dashed border-white/25" />
          <div className="relative flex items-center gap-4">
            <LogoTile size={56} />
            <div>
              <p className="text-[19px] font-extrabold tracking-[2.5px]">
                FABRIKLO <span className="align-super text-[12px] font-bold tracking-normal text-brand">It's you!</span>
              </p>
              <p className="mt-1 text-[11px] font-bold tracking-[2.5px] text-[#9b9cc4]">GIVEAWAY ADMIN PANEL</p>
            </div>
          </div>
          <div className="relative mt-24">
            <h1 className="text-[56px] font-extrabold leading-[1.04] tracking-tight">
              WIN THE
              <br />
              FABRIKLO
              <br />
              <span className="text-brand">T-SHIRT</span>
            </h1>
            <p className="mt-6 max-w-[420px] text-[16.5px] font-medium leading-relaxed text-[#c9cae4]">
              Manage registrations, run the winners draw and redeem prizes — from one secure place. Not for
              everyone. Always for you!
            </p>
          </div>
          <div className="relative mt-auto space-y-6 pt-16">
            {points.map((pt) => (
              <div key={pt.title} className="flex items-start gap-4">
                <span className="flex h-11 w-11 flex-none items-center justify-center rounded-xl bg-[#26274a] text-mint">
                  <pt.icon className="h-5 w-5" />
                </span>
                <span>
                  <span className="block text-[15px] font-bold">{pt.title}</span>
                  <span className="mt-0.5 block text-[13.5px] font-medium text-[#9b9cc4]">{pt.sub}</span>
                </span>
              </div>
            ))}
          </div>
        </aside>

        <main className="flex items-center justify-center px-5 py-12">
          <form
            onSubmit={submit}
            className="w-full max-w-[520px] rounded-[22px] border border-line bg-[#fffdf8] p-8 shadow-[0_18px_50px_rgba(28,29,57,0.08)] sm:p-11"
          >
            <div className="mb-7 flex items-center gap-3 lg:hidden">
              <LogoTile size={44} />
              <p className="text-[16px] font-extrabold tracking-[2px] text-ink">
                FABRIKLO <span className="block text-[10px] tracking-[2.2px] text-faint">GIVEAWAY ADMIN PANEL</span>
              </p>
            </div>
            <p className="text-[11.5px] font-extrabold tracking-[2.2px] text-brand">SECURE SIGN IN</p>
            <h2 className="mt-3 text-[32px] font-extrabold tracking-tight text-ink">Welcome back</h2>
            <p className="mt-2 text-[14.5px] font-medium leading-relaxed text-muted">
              Sign in with your Fabriklo admin account to manage the giveaway campaign.
            </p>

            {notice && (
              <p className="mt-5 rounded-xl bg-[#fbf0dc] px-4 py-3 text-[13.5px] font-semibold text-[#8a5c0d]">
                {notice}
              </p>
            )}
            {error && (
              <p className="mt-5 flex items-start gap-2 rounded-xl bg-[#fde8e9] px-4 py-3 text-[13.5px] font-semibold text-brand-dark">
                <CircleAlert className="mt-0.5 h-4 w-4 flex-none" /> {error}
              </p>
            )}

            <div className="mt-7">
              <label htmlFor="admin-email" className={labelCls}>
                Email address
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-faint" />
                <input
                  id="admin-email"
                  type="email"
                  required
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@fabriklo"
                  className={`${inputCls} h-[54px] pl-11`}
                />
              </div>
            </div>
            <div className="mt-5">
              <label htmlFor="admin-password" className={labelCls}>
                Password
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-faint" />
                <input
                  id="admin-password"
                  type={show ? "text" : "password"}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••"
                  className={`${inputCls} h-[54px] pl-11 pr-12`}
                />
                <button
                  type="button"
                  onClick={() => setShow((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-faint hover:text-ink"
                  aria-label={show ? "Hide password" : "Show password"}
                >
                  {show ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                </button>
              </div>
            </div>

            <div className="mt-5 flex items-center justify-between">
              <label className="flex cursor-pointer items-center gap-2.5 text-[13.5px] font-semibold text-body">
                <input
                  type="checkbox"
                  checked={keep}
                  onChange={(e) => setKeep(e.target.checked)}
                  className="h-[18px] w-[18px] rounded accent-[#1c1d39]"
                />
                Keep me signed in
              </label>
              <span className="text-[13.5px] font-bold text-brand" title="Ask the server admin to reset it">
                Forgot password?
              </span>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="mt-7 flex h-[54px] w-full items-center justify-center gap-2.5 rounded-xl bg-navy text-[15.5px] font-bold text-white transition hover:bg-ink disabled:opacity-60"
            >
              {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Lock className="h-[18px] w-[18px]" />}
              Sign in to Admin Panel
            </button>

            <div className="mt-7 flex items-start gap-3 border-t border-dashed border-stitch pt-6">
              <ShieldCheck className="mt-0.5 h-5 w-5 flex-none text-green" />
              <p className="text-[13px] font-medium leading-relaxed text-muted">
                This panel is for authorised Fabriklo staff only. Unauthorised access attempts are logged. If you
                received this link by mistake, please close this page.
              </p>
            </div>
          </form>
        </main>
      </div>
    </div>
  );
}

/* ------------------------------- Shell ------------------------------- */

const NAV: { key: Screen; label: string; icon: typeof LayoutDashboard; group: string }[] = [
  { key: "dashboard", label: "Dashboard", icon: LayoutDashboard, group: "CAMPAIGN" },
  { key: "registrations", label: "Registrations", icon: Users, group: "CAMPAIGN" },
  { key: "draw", label: "Draw", icon: Shuffle, group: "CAMPAIGN" },
  { key: "winners", label: "Winners", icon: Trophy, group: "CAMPAIGN" },
  { key: "audit", label: "Audit Log", icon: ScrollText, group: "SYSTEM" },
];

function Shell({
  screen,
  setScreen,
  stats,
  email,
  onLogout,
  title,
  crumb,
  children,
}: {
  screen: Screen;
  setScreen: (s: Screen) => void;
  stats: AdminStats | null;
  email: string;
  onLogout: () => void;
  title: string;
  crumb: string;
  children: ReactNode;
}) {
  const counts: Partial<Record<Screen, string>> = {
    registrations: stats ? stats.totalRegistrations.toLocaleString() : undefined,
    winners: stats ? stats.winners.toLocaleString() : undefined,
  };
  return (
    <div className="min-h-screen bg-cream">
      <ColourStrip />
      <div className="mx-auto flex max-w-[1440px]">
        <aside className="sticky top-0 hidden h-screen w-[264px] flex-none flex-col bg-navy text-white lg:flex">
          <div className="flex items-center gap-3.5 px-6 pb-5 pt-7">
            <LogoTile />
            <div>
              <p className="whitespace-nowrap text-[17px] font-extrabold tracking-[2.2px]">
                FABRIKLO <span className="align-super text-[11px] font-bold tracking-normal text-brand">It's you!</span>
              </p>
              <p className="mt-1 text-[10px] font-bold tracking-[2.2px] text-[#9b9cc4]">GIVEAWAY ADMIN</p>
            </div>
          </div>
          <nav className="flex flex-col gap-1 px-3.5">
            {NAV.map((item, i) => (
              <div key={item.key}>
                {(i === 0 || NAV[i - 1].group !== item.group) && (
                  <p className="px-3 pb-2 pt-4 text-[11px] font-bold tracking-[2px] text-[#7c7da6]">{item.group}</p>
                )}
                <button
                  type="button"
                  onClick={() => setScreen(item.key)}
                  className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-[13px] text-left text-[15px] font-semibold transition ${
                    screen === item.key
                      ? "bg-[#26274a] text-white shadow-[inset_3px_0_0_#f10915]"
                      : "text-[#c9cae4] hover:bg-[#23244a] hover:text-white"
                  }`}
                >
                  <item.icon className="h-5 w-5 flex-none" />
                  {item.label}
                  {counts[item.key] && (
                    <span
                      className={`ml-auto rounded-full px-2.5 py-0.5 text-[12px] font-bold ${
                        screen === item.key ? "bg-brand text-white" : "bg-[#2c2d52] text-[#c9cae4]"
                      }`}
                    >
                      {counts[item.key]}
                    </span>
                  )}
                </button>
              </div>
            ))}
          </nav>
          <div className="mt-auto px-3.5 pb-6">
            <div className="flex items-center gap-3 rounded-[14px] border border-[#32335e] bg-[#23244a] p-3.5">
              <span className="flex h-10 w-10 flex-none items-center justify-center rounded-full bg-green text-[14px] font-extrabold">
                FA
              </span>
              <span className="min-w-0">
                <span className="block text-[14px] font-bold">Fabriklo Admin</span>
                <span className="block truncate text-[12px] font-medium text-[#9b9cc4]">{email}</span>
              </span>
              <button
                type="button"
                onClick={onLogout}
                className="ml-auto rounded-lg p-1.5 text-[#9b9cc4] hover:text-white"
                aria-label="Sign out"
                title="Sign out"
              >
                <LogOut className="h-[18px] w-[18px]" />
              </button>
            </div>
            <p className="flex items-start gap-2 px-2 pt-4 text-[12px] font-medium leading-relaxed text-[#8b8cb8]">
              <ShieldCheck className="mt-0.5 h-4 w-4 flex-none text-mint" />
              Restricted access. Every action in this panel is recorded in the audit log.
            </p>
          </div>
        </aside>

        <div className="min-w-0 flex-1">
          <header className="flex flex-wrap items-start justify-between gap-4 px-5 pt-7 sm:px-10">
            <div>
              <h1 className="text-[30px] font-extrabold tracking-tight text-ink">{title}</h1>
              <p className="mt-1 text-[13.5px] font-medium text-faint">{crumb}</p>
            </div>
            <div className="flex items-center gap-3">
              <span className="flex items-center gap-2 rounded-full bg-[#e4f2ea] px-4 py-2.5 text-[13px] font-bold text-green">
                <span className="h-2 w-2 rounded-full bg-green" /> Registration open
              </span>
              <span className="hidden h-[42px] w-[42px] items-center justify-center rounded-xl border border-line bg-paper text-body sm:flex">
                <Bell className="h-5 w-5" />
              </span>
              <span className="flex h-[42px] w-[42px] items-center justify-center rounded-full bg-navy text-[13px] font-extrabold text-white">
                FA
              </span>
              <button
                type="button"
                onClick={onLogout}
                className="flex h-[42px] w-[42px] items-center justify-center rounded-xl border border-line bg-paper text-body lg:hidden"
                aria-label="Sign out"
              >
                <LogOut className="h-5 w-5" />
              </button>
            </div>
          </header>

          <nav className="flex gap-2 overflow-x-auto px-5 pt-5 lg:hidden">
            {NAV.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setScreen(item.key)}
                className={`flex flex-none items-center gap-2 rounded-full px-4 py-2.5 text-[13.5px] font-bold ${
                  screen === item.key ? "bg-navy text-white" : "border border-line bg-paper text-body"
                }`}
              >
                <item.icon className="h-4 w-4" /> {item.label}
              </button>
            ))}
          </nav>

          <main className="flex flex-col gap-[22px] px-5 py-7 sm:px-10">{children}</main>
        </div>
      </div>
    </div>
  );
}

/* ----------------------------- Dashboard ----------------------------- */

function DashboardScreen({
  stats,
  recent,
  recentLoading,
  go,
}: {
  stats: AdminStats | null;
  recent: AdminRegistration[];
  recentLoading: boolean;
  go: (s: Screen) => void;
}) {
  if (!stats) return <Spinner label="Loading dashboard…" />;
  const waiting = Math.max(0, stats.winners - stats.redeemed);
  const cards = [
    {
      label: "TOTAL REGISTRATIONS",
      value: stats.totalRegistrations,
      icon: Users,
      chip: "bg-navy text-white",
      note: (
        <>
          <b className="text-green">+{stats.todayRegistrations.toLocaleString()} today</b> · OTP verified
        </>
      ),
    },
    {
      label: "ELIGIBLE FOR DRAW",
      value: stats.eligible,
      icon: UserCheck,
      chip: "bg-[#e4f2ea] text-green",
      note: <>Confirmed, not yet winners</>,
    },
    {
      label: "WINNERS DRAWN",
      value: stats.winners,
      icon: Trophy,
      chip: "bg-brand text-white",
      note: (
        <>
          In {stats.drawBatches} draw batch{stats.drawBatches === 1 ? "" : "es"}
        </>
      ),
    },
    {
      label: "PRIZES REDEEMED",
      value: stats.redeemed,
      icon: Ticket,
      chip: "bg-[#fbf0dc] text-[#b97a12]",
      note: <>{waiting.toLocaleString()} winners yet to collect</>,
    },
  ];
  const sizeTotal = SIZES.reduce((sum, s) => sum + (stats.bySize[s] ?? 0), 0);

  return (
    <>
      <div className="grid gap-[18px] sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((c) => (
          <div key={c.label} className="rounded-[18px] border border-line bg-[#fffdf8] p-6">
            <div className="flex items-start justify-between gap-3">
              <p className="pt-1 text-[10.5px] font-bold tracking-[1.3px] text-faint">{c.label}</p>
              <span className={`flex h-11 w-11 flex-none items-center justify-center rounded-[13px] ${c.chip}`}>
                <c.icon className="h-5 w-5" />
              </span>
            </div>
            <p className="mt-3 text-[38px] font-extrabold leading-none tracking-tight text-ink">
              {c.value.toLocaleString()}
            </p>
            <p className="mt-2.5 text-[13px] font-medium text-faint">{c.note}</p>
          </div>
        ))}
      </div>

      <div className="grid items-start gap-[22px] xl:grid-cols-[1fr_380px]">
        <Card>
          <CardHead
            title="Recent registrations"
            sub="Latest OTP-verified entries"
            right={
              <button
                type="button"
                onClick={() => go("registrations")}
                className="flex items-center gap-1 text-[13.5px] font-bold text-brand"
              >
                View all <ChevronRight className="h-4 w-4" />
              </button>
            }
          />
          {recentLoading ? (
            <Spinner label="Loading registrations…" />
          ) : recent.length === 0 ? (
            <Empty title="No registrations yet" sub="New verified entries will appear here." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-left">
                <thead>
                  <tr className="text-[11px] font-bold tracking-[1.5px] text-faint">
                    <th className="pb-3 pr-4 font-bold">PARTICIPANT</th>
                    <th className="pb-3 pr-4 font-bold">SIZE</th>
                    <th className="pb-3 pr-4 font-bold">CODE</th>
                    <th className="pb-3 pr-4 font-bold">STATUS</th>
                    <th className="pb-3 text-right font-bold">REGISTERED</th>
                  </tr>
                </thead>
                <tbody>
                  {recent.map((r) => (
                    <tr key={r.id} className="border-t border-[#f0e9da]">
                      <td className="py-3.5 pr-4">
                        <Participant name={r.name} phone={r.phone} />
                      </td>
                      <td className="py-3.5 pr-4">
                        <SizeTag size={r.size} />
                      </td>
                      <td className="py-3.5 pr-4 text-[13.5px] font-bold tracking-wide text-body">{r.code ?? "—"}</td>
                      <td className="py-3.5 pr-4">
                        <StatusPill status={r.status} isWinner={r.isWinner} />
                      </td>
                      <td className="py-3.5 text-right text-[13px] font-semibold text-faint">
                        {timeAgo(r.verifiedAt ?? r.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <div className="flex flex-col gap-[22px]">
          <Card>
            <CardHead title="Size breakdown" sub="Plan stock by demand" />
            {SIZES.map((s) => {
              const count = stats.bySize[s] ?? 0;
              const pct = sizeTotal ? Math.round((count / sizeTotal) * 100) : 0;
              return (
                <div key={s} className="flex items-center gap-4 border-t border-[#f0e9da] py-3 first:border-t-0">
                  <SizeTag size={s} />
                  <div className="h-2.5 min-w-0 flex-1 overflow-hidden rounded-full bg-[#efe8d9]">
                    <div className={`h-full rounded-full ${SIZE_BAR[s]}`} style={{ width: `${pct}%` }} />
                  </div>
                  <p className="w-[104px] flex-none text-right text-[14px] font-bold text-ink">
                    {count.toLocaleString()} <span className="font-semibold text-faint">· {pct}%</span>
                  </p>
                </div>
              );
            })}
          </Card>

          <section className="relative overflow-hidden rounded-[18px] bg-navy p-7 text-white">
            <div className="pointer-events-none absolute inset-3 rounded-[14px] border border-dashed border-white/20" />
            <div className="relative">
              <p className="text-[11px] font-bold tracking-[2px] text-mint">NEXT DRAW</p>
              <h3 className="mt-3 text-[26px] font-extrabold leading-tight">
                {stats.eligible.toLocaleString()} people are waiting for the draw
              </h3>
              <p className="mt-3 text-[13.5px] font-medium leading-relaxed text-[#c9cae4]">
                {stats.lastDraw?.at
                  ? `Last batch drew ${stats.lastDraw.winners ?? ""} winners on ${fmtDate(stats.lastDraw.at)}. Winners are notified by SMS.`
                  : "No draw has run yet. Winners are notified by SMS after each draw."}
              </p>
              <button
                type="button"
                onClick={() => go("draw")}
                className="mt-5 flex h-12 items-center gap-2.5 rounded-xl bg-brand px-6 text-[15px] font-bold text-white transition hover:bg-brand-dark"
              >
                <Shuffle className="h-[18px] w-[18px]" /> Go to Draw
              </button>
            </div>
          </section>
        </div>
      </div>
    </>
  );
}

/* --------------------------- Registrations --------------------------- */

function RegistrationsScreen({
  onAuthLost,
  notify,
  refreshStats,
}: {
  onAuthLost: () => void;
  notify: (msg: string, ok?: boolean) => void;
  refreshStats: () => void;
}) {
  const [items, setItems] = useState<AdminRegistration[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [size, setSize] = useState("");
  const [exporting, setExporting] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [confirm, setConfirm] = useState<{ reg: AdminRegistration; action: "cancel" | "unblock" } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminApi.registrations({ search, status, size, page, limit: PAGE_LIMIT });
      setItems(res.items);
      setTotal(res.total);
    } catch (err) {
      if (is401(err)) onAuthLost();
      else notify(errMsg(err), false);
    } finally {
      setLoading(false);
    }
  }, [search, status, size, page, onAuthLost, notify]);

  useEffect(() => {
    void load();
  }, [load]);

  async function exportCsv() {
    setExporting(true);
    try {
      const blob = await adminApi.exportCsv();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "registrations.csv";
      a.click();
      URL.revokeObjectURL(url);
      notify("CSV exported. The export was recorded in the audit log.");
    } catch (err) {
      if (is401(err)) onAuthLost();
      else notify(errMsg(err), false);
    } finally {
      setExporting(false);
    }
  }

  async function runAction() {
    if (!confirm) return;
    setBusyId(confirm.reg.id);
    try {
      await adminApi.patchRegistration(confirm.reg.id, confirm.action);
      notify(
        confirm.action === "cancel"
          ? `Registration ${confirm.reg.code ?? ""} cancelled and excluded from future draws.`
          : `${confirm.reg.name} restored — they can register again with the same mobile.`,
      );
      setConfirm(null);
      await load();
      refreshStats();
    } catch (err) {
      if (is401(err)) onAuthLost();
      else notify(errMsg(err), false);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Card>
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <form
          className="relative min-w-[240px] flex-1"
          onSubmit={(e) => {
            e.preventDefault();
            setPage(1);
            setSearch(searchInput.trim());
          }}
        >
          <Search className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-faint" />
          <input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search by name, mobile or code…"
            className={`${inputCls} pl-11`}
          />
        </form>
        <select
          value={status}
          onChange={(e) => {
            setPage(1);
            setStatus(e.target.value);
          }}
          className="h-12 rounded-xl border border-warm-border bg-white px-3 text-[14px] font-semibold text-body outline-none"
          aria-label="Filter by status"
        >
          <option value="">All statuses</option>
          <option value="confirmed">Confirmed</option>
          <option value="pending_otp">Pending OTP</option>
          <option value="redeemed">Redeemed</option>
          <option value="cancelled">Cancelled</option>
        </select>
        <select
          value={size}
          onChange={(e) => {
            setPage(1);
            setSize(e.target.value);
          }}
          className="h-12 rounded-xl border border-warm-border bg-white px-3 text-[14px] font-semibold text-body outline-none"
          aria-label="Filter by size"
        >
          <option value="">All sizes</option>
          {SIZES.map((s) => (
            <option key={s} value={s}>
              Size {s}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={exportCsv}
          disabled={exporting}
          className="flex h-12 items-center gap-2 rounded-xl bg-navy px-5 text-[14px] font-bold text-white transition hover:bg-ink disabled:opacity-60"
        >
          {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
          Export CSV
        </button>
      </div>

      {loading ? (
        <Spinner label="Loading registrations…" />
      ) : items.length === 0 ? (
        <Empty title="No registrations found" sub="Try a different search or filter." />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left">
            <thead>
              <tr className="text-[11px] font-bold tracking-[1.5px] text-faint">
                <th className="pb-3 pr-4 font-bold">PARTICIPANT</th>
                <th className="pb-3 pr-4 font-bold">SIZE</th>
                <th className="pb-3 pr-4 font-bold">CODE</th>
                <th className="pb-3 pr-4 font-bold">STATUS</th>
                <th className="pb-3 pr-4 font-bold">REGISTERED</th>
                <th className="pb-3 text-right font-bold">ACTIONS</th>
              </tr>
            </thead>
            <tbody>
              {items.map((r) => (
                <tr key={r.id} className="border-t border-[#f0e9da]">
                  <td className="py-3.5 pr-4">
                    <Participant name={r.name} phone={r.phone} />
                    {r.riskFlags?.possible_same_device ? (
                      <span
                        className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-[#fff3d6] px-2.5 py-0.5 text-[11px] font-extrabold text-[#8a6100]"
                        title="Hardware signals closely match another registration. Review before the draw."
                      >
                        Possible same device
                        {typeof r.riskFlags.device_match_score === "number"
                          ? ` · ${r.riskFlags.device_match_score}% match`
                          : ""}
                      </span>
                    ) : null}
                  </td>
                  <td className="py-3.5 pr-4">
                    <SizeTag size={r.size} />
                  </td>
                  <td className="py-3.5 pr-4 text-[13.5px] font-bold tracking-wide text-body">{r.code ?? "—"}</td>
                  <td className="py-3.5 pr-4">
                    <StatusPill status={r.status} isWinner={r.isWinner} />
                  </td>
                  <td className="py-3.5 pr-4 text-[13px] font-semibold text-faint">{fmtDate(r.createdAt)}</td>
                  <td className="py-3.5 text-right">
                    {r.status === "cancelled" ? (
                      <button
                        type="button"
                        onClick={() => setConfirm({ reg: r, action: "unblock" })}
                        className="inline-flex items-center gap-1.5 rounded-[10px] border border-line bg-paper px-3.5 py-2 text-[13px] font-bold text-green"
                      >
                        <RotateCcw className="h-3.5 w-3.5" /> Restore
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirm({ reg: r, action: "cancel" })}
                        className="inline-flex items-center gap-1.5 rounded-[10px] border border-line bg-paper px-3.5 py-2 text-[13px] font-bold text-brand-dark"
                      >
                        <Ban className="h-3.5 w-3.5" /> Cancel
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="mt-2">
        <Pagination page={page} total={total} limit={PAGE_LIMIT} onPage={setPage} />
      </div>

      {confirm && (
        <ConfirmModal
          title={confirm.action === "cancel" ? "Cancel this registration?" : "Restore this registration?"}
          body={
            confirm.action === "cancel"
              ? `${confirm.reg.name} (${confirm.reg.code ?? "no code"}) will be excluded from future draws and can no longer redeem. This is recorded in the audit log.`
              : `${confirm.reg.name} will be unblocked and can register again with the same mobile and device.`
          }
          confirmLabel={confirm.action === "cancel" ? "Yes, cancel registration" : "Yes, restore"}
          danger={confirm.action === "cancel"}
          busy={busyId === confirm.reg.id}
          onCancel={() => setConfirm(null)}
          onConfirm={runAction}
        />
      )}
    </Card>
  );
}

function ConfirmModal({
  title,
  body,
  confirmLabel,
  danger,
  busy,
  onCancel,
  onConfirm,
  children,
}: {
  title: string;
  body: string;
  confirmLabel: string;
  danger?: boolean;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  children?: ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/55 p-4" role="dialog" aria-modal>
      <div className="w-full max-w-[480px] rounded-[20px] border border-line bg-[#fffdf8] p-7 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <h3 className="text-[19px] font-extrabold text-ink">{title}</h3>
          <button type="button" onClick={onCancel} className="rounded-lg p-1 text-faint hover:text-ink" aria-label="Close">
            <X className="h-5 w-5" />
          </button>
        </div>
        <p className="mt-2.5 text-[14px] font-medium leading-relaxed text-muted">{body}</p>
        {children}
        <div className="mt-6 flex gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="h-12 flex-1 rounded-xl border border-warm-border bg-paper text-[14.5px] font-bold text-body"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className={`flex h-12 flex-[1.4] items-center justify-center gap-2 rounded-xl text-[14.5px] font-bold text-white disabled:opacity-50 ${
              danger ? "bg-brand hover:bg-brand-dark" : "bg-navy hover:bg-ink"
            }`}
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------- Draw -------------------------------- */

function DrawScreen({
  stats,
  onAuthLost,
  notify,
  refreshStats,
  go,
}: {
  stats: AdminStats | null;
  onAuthLost: () => void;
  notify: (msg: string, ok?: boolean) => void;
  refreshStats: () => void;
  go: (s: Screen) => void;
}) {
  const [count, setCount] = useState(50);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [understood, setUnderstood] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<DrawResult | null>(null);
  const eligible = stats?.eligible ?? 0;
  const valid = Number.isInteger(count) && count >= 1 && count <= Math.max(eligible, 0);

  async function runDraw() {
    setBusy(true);
    try {
      const res = await adminApi.draw(count);
      setResult(res);
      setConfirmOpen(false);
      setUnderstood(false);
      notify(`Draw complete — ${res.drawn} winners selected from ${res.eligibleBeforeDraw.toLocaleString()} eligible registrations.`);
      refreshStats();
    } catch (err) {
      if (is401(err)) onAuthLost();
      else notify(errMsg(err), false);
    } finally {
      setBusy(false);
    }
  }

  const pool = [
    { label: "ELIGIBLE POOL", value: eligible, sub: "Confirmed, not yet winners", cls: "text-ink" },
    { label: "WINNERS SO FAR", value: stats?.winners ?? 0, sub: `Across ${stats?.drawBatches ?? 0} batches`, cls: "text-ink" },
    { label: "CANCELLED", value: stats?.byStatus.cancelled ?? 0, sub: "Excluded from every draw", cls: "text-brand-dark" },
  ];

  return (
    <>
      <div className="grid gap-[18px] sm:grid-cols-3">
        {pool.map((p) => (
          <div key={p.label} className="rounded-[18px] border border-line bg-[#fffdf8] p-6">
            <p className="text-[10.5px] font-bold tracking-[1.3px] text-faint">{p.label}</p>
            <p className={`mt-2.5 text-[34px] font-extrabold leading-none tracking-tight ${p.cls}`}>
              {p.value.toLocaleString()}
            </p>
            <p className="mt-2 text-[13px] font-medium text-faint">{p.sub}</p>
          </div>
        ))}
      </div>

      <div className="grid items-start gap-[22px] xl:grid-cols-[1fr_380px]">
        <Card>
          <CardHead
            title="Step 1 — How many winners?"
            sub="Winners are picked at random from the eligible pool. Previous winners never re-enter."
          />
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center overflow-hidden rounded-xl border border-warm-border bg-white">
              <button
                type="button"
                onClick={() => setCount((c) => Math.max(1, c - 1))}
                className="flex h-[54px] w-12 items-center justify-center text-body hover:bg-paper"
                aria-label="One fewer winner"
              >
                <Minus className="h-5 w-5" />
              </button>
              <input
                type="number"
                min={1}
                max={eligible || undefined}
                value={Number.isNaN(count) ? "" : count}
                onChange={(e) => setCount(e.target.valueAsNumber)}
                className="h-[54px] w-[110px] border-x border-warm-border text-center text-[20px] font-extrabold text-ink outline-none"
                aria-label="Number of winners to draw"
              />
              <button
                type="button"
                onClick={() => setCount((c) => c + 1)}
                className="flex h-[54px] w-12 items-center justify-center text-body hover:bg-paper"
                aria-label="One more winner"
              >
                <Plus className="h-5 w-5" />
              </button>
            </div>
            <div className="flex gap-2">
              {[10, 25, 50, 100].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setCount(n)}
                  className={`h-11 rounded-full px-4 text-[13.5px] font-bold ${
                    count === n ? "bg-navy text-white" : "border border-line bg-paper text-body"
                  }`}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>
          {eligible === 0 ? (
            <p className="mt-4 flex items-start gap-2 rounded-xl bg-[#fbf0dc] px-4 py-3 text-[13.5px] font-semibold text-[#8a5c0d]">
              <TriangleAlert className="mt-0.5 h-4 w-4 flex-none" />
              No eligible registrations right now — everyone confirmed has already won, or nobody has registered yet.
            </p>
          ) : !valid ? (
            <p className="mt-4 text-[13.5px] font-semibold text-brand-dark">
              Enter a number between 1 and {eligible.toLocaleString()}.
            </p>
          ) : (
            <p className="mt-4 text-[13.5px] font-medium text-muted">
              This draw will select <b className="text-ink">{count.toLocaleString()} winners</b> from{" "}
              {eligible.toLocaleString()} eligible registrations.
            </p>
          )}

          <div className="mt-6 flex items-start gap-3 rounded-xl border border-[#f3d9a4] bg-[#fdf6e3] px-4 py-3.5">
            <TriangleAlert className="mt-0.5 h-5 w-5 flex-none text-[#b97a12]" />
            <p className="text-[13.5px] font-medium leading-relaxed text-[#7a5a12]">
              <b>A draw is final.</b> Winners cannot be un-drawn from this panel, and the result is written to the
              audit log with your account and time.
            </p>
          </div>

          <button
            type="button"
            disabled={!valid || busy}
            onClick={() => {
              setUnderstood(false);
              setConfirmOpen(true);
            }}
            className="mt-6 flex h-[54px] w-full items-center justify-center gap-2.5 rounded-xl bg-brand text-[15.5px] font-bold text-white transition hover:bg-brand-dark disabled:opacity-50 sm:w-auto sm:px-10"
          >
            <Shuffle className="h-5 w-5" /> Review &amp; draw {valid ? count.toLocaleString() : ""} winners
          </button>

          {result && (
            <div className="mt-7 rounded-xl border border-[#bfe3d2] bg-[#eef7f2] p-5">
              <p className="flex items-center gap-2 text-[15px] font-extrabold text-green">
                <Check className="h-5 w-5" /> Draw complete — {result.drawn} winners
              </p>
              <p className="mt-1.5 text-[13.5px] font-medium text-body">
                Batch <span className="font-bold">{result.drawBatch}</span>. Winners are listed under Winners, ready
                for SMS notification and collection.
              </p>
              <button
                type="button"
                onClick={() => go("winners")}
                className="mt-3 text-[13.5px] font-bold text-brand"
              >
                View winners →
              </button>
            </div>
          )}
        </Card>

        <Card>
          <CardHead title="Previous batches" sub="Most recent draws first" />
          {!stats || stats.recentBatches.length === 0 ? (
            <Empty title="No draws yet" sub="Completed batches will be listed here." />
          ) : (
            <div>
              {stats.recentBatches.map((b) => (
                <div key={b.batch} className="flex items-center gap-3.5 border-t border-[#f0e9da] py-3.5 first:border-t-0">
                  <span className="flex h-10 w-10 flex-none items-center justify-center rounded-xl bg-[#fde8e9] text-brand">
                    <Trophy className="h-[18px] w-[18px]" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[14px] font-bold text-ink">{b.winners} winners</span>
                    <span className="block truncate text-[12.5px] font-medium text-faint">
                      {fmtDateTime(b.at)} · {b.batch}
                    </span>
                  </span>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {confirmOpen && (
        <ConfirmModal
          title={`Draw ${count.toLocaleString()} winners now?`}
          body="Step 2 — final confirmation. Winners are selected at random from the eligible pool."
          confirmLabel={`Yes, draw ${count.toLocaleString()} winners`}
          danger
          busy={busy || !understood}
          onCancel={() => setConfirmOpen(false)}
          onConfirm={runDraw}
        >
          <dl className="mt-5 space-y-2.5 rounded-xl bg-paper p-4 text-[13.5px] font-medium text-body">
            <div className="flex justify-between">
              <dt>Eligible pool</dt>
              <dd className="font-bold text-ink">{eligible.toLocaleString()}</dd>
            </div>
            <div className="flex justify-between">
              <dt>Winners this draw</dt>
              <dd className="font-bold text-ink">{count.toLocaleString()}</dd>
            </div>
            <div className="flex justify-between">
              <dt>Batch</dt>
              <dd className="font-bold text-ink">#{(stats?.drawBatches ?? 0) + 1}</dd>
            </div>
          </dl>
          <label className="mt-5 flex cursor-pointer items-start gap-3 text-[13.5px] font-semibold leading-relaxed text-body">
            <input
              type="checkbox"
              checked={understood}
              onChange={(e) => setUnderstood(e.target.checked)}
              className="mt-0.5 h-[18px] w-[18px] flex-none accent-[#f10915]"
            />
            I understand this draw is final and will be recorded in the audit log.
          </label>
        </ConfirmModal>
      )}
    </>
  );
}

/* -------------------------- Winners & Redeem -------------------------- */

function WinnersScreen({
  onAuthLost,
  notify,
  refreshStats,
}: {
  onAuthLost: () => void;
  notify: (msg: string, ok?: boolean) => void;
  refreshStats: () => void;
}) {
  const [items, setItems] = useState<AdminWinner[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [code, setCode] = useState("");
  const [phone, setPhone] = useState("");
  const [redeemBusy, setRedeemBusy] = useState(false);
  const [redeemError, setRedeemError] = useState<string | null>(null);
  const [redeemOk, setRedeemOk] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminApi.winners({ search, status: filter, page, limit: PAGE_LIMIT });
      setItems(res.winners);
      setTotal(res.total);
    } catch (err) {
      if (is401(err)) onAuthLost();
      else notify(errMsg(err), false);
    } finally {
      setLoading(false);
    }
  }, [search, filter, page, onAuthLost, notify]);

  useEffect(() => {
    void load();
  }, [load]);

  async function submitRedeem(e: FormEvent) {
    e.preventDefault();
    setRedeemBusy(true);
    setRedeemError(null);
    setRedeemOk(null);
    try {
      const res = await adminApi.redeem({ code: code.trim(), phone: phone.trim() });
      setRedeemOk(`Redeemed for ${res.name} — size ${res.size ?? "—"}. Hand over the T-shirt.`);
      setCode("");
      setPhone("");
      await load();
      refreshStats();
    } catch (err) {
      if (is401(err)) onAuthLost();
      else setRedeemError(errMsg(err));
    } finally {
      setRedeemBusy(false);
    }
  }

  const chips = [
    { value: "", label: "All winners" },
    { value: "waiting", label: "Waiting to collect" },
    { value: "redeemed", label: "Redeemed" },
  ];

  return (
    <>
      <section className="relative overflow-hidden rounded-[18px] bg-navy p-6 text-white sm:p-7">
        <div className="pointer-events-none absolute inset-3 rounded-[14px] border border-dashed border-white/20" />
        <div className="relative">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="flex items-center gap-2.5 text-[18px] font-extrabold">
                <PackageCheck className="h-5 w-5 text-mint" /> Redeem a prize
              </h3>
              <p className="mt-1.5 max-w-[560px] text-[13.5px] font-medium leading-relaxed text-[#c9cae4]">
                Enter the winner's registration code and the mobile number they registered with. Each code works
                once only.
              </p>
            </div>
            <span className="rounded-full bg-[#26274a] px-3.5 py-1.5 text-[12px] font-bold text-mint">SINGLE-USE</span>
          </div>
          <form onSubmit={submitRedeem} className="mt-5 grid gap-3 md:grid-cols-[1fr_1fr_auto]">
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="Registration code (e.g. FBK-8K2P4)"
              required
              className="h-[54px] rounded-xl border border-[#32335e] bg-[#23244a] px-4 text-[15px] font-bold tracking-wide text-white outline-none placeholder:font-medium placeholder:text-[#8b8cb8] focus:border-mint"
            />
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Registered mobile (01XXXXXXXXX)"
              required
              inputMode="tel"
              className="h-[54px] rounded-xl border border-[#32335e] bg-[#23244a] px-4 text-[15px] font-bold tracking-wide text-white outline-none placeholder:font-medium placeholder:text-[#8b8cb8] focus:border-mint"
            />
            <button
              type="submit"
              disabled={redeemBusy}
              className="flex h-[54px] items-center justify-center gap-2 rounded-xl bg-brand px-7 text-[15px] font-bold text-white transition hover:bg-brand-dark disabled:opacity-60"
            >
              {redeemBusy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Check className="h-5 w-5" />}
              Verify &amp; redeem
            </button>
          </form>
          {redeemError && (
            <p className="mt-4 flex items-start gap-2 rounded-xl bg-[#3a1d2e] px-4 py-3 text-[13.5px] font-semibold text-[#ffb3ba]">
              <CircleAlert className="mt-0.5 h-4 w-4 flex-none" /> {redeemError}
            </p>
          )}
          {redeemOk && (
            <p className="mt-4 flex items-start gap-2 rounded-xl bg-[#173d31] px-4 py-3 text-[13.5px] font-semibold text-[#a9e6c8]">
              <Check className="mt-0.5 h-4 w-4 flex-none" /> {redeemOk}
            </p>
          )}
        </div>
      </section>

      <Card>
        <div className="mb-6 flex flex-wrap items-center gap-3">
          <div className="flex gap-2">
            {chips.map((c) => (
              <button
                key={c.value}
                type="button"
                onClick={() => {
                  setPage(1);
                  setFilter(c.value);
                }}
                className={`h-11 rounded-full px-4 text-[13.5px] font-bold ${
                  filter === c.value ? "bg-navy text-white" : "border border-line bg-paper text-body"
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>
          <form
            className="relative ml-auto min-w-[220px] flex-1 sm:max-w-[320px]"
            onSubmit={(e) => {
              e.preventDefault();
              setPage(1);
              setSearch(searchInput.trim());
            }}
          >
            <Search className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-faint" />
            <input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search winners…"
              className={`${inputCls} pl-11`}
            />
          </form>
        </div>

        {loading ? (
          <Spinner label="Loading winners…" />
        ) : items.length === 0 ? (
          <Empty
            title="No winners here yet"
            sub={filter || search ? "Try a different filter or search." : "Run a draw and winners will appear here."}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left">
              <thead>
                <tr className="text-[11px] font-bold tracking-[1.5px] text-faint">
                  <th className="pb-3 pr-4 font-bold">WINNER</th>
                  <th className="pb-3 pr-4 font-bold">SIZE</th>
                  <th className="pb-3 pr-4 font-bold">CODE</th>
                  <th className="pb-3 pr-4 font-bold">DRAWN</th>
                  <th className="pb-3 pr-4 font-bold">STATUS</th>
                  <th className="pb-3 text-right font-bold">REDEEMED AT</th>
                </tr>
              </thead>
              <tbody>
                {items.map((w) => (
                  <tr key={w.id} className="border-t border-[#f0e9da]">
                    <td className="py-3.5 pr-4">
                      <Participant name={w.name} phone={w.phone} />
                    </td>
                    <td className="py-3.5 pr-4">
                      <SizeTag size={w.size} />
                    </td>
                    <td className="py-3.5 pr-4 text-[13.5px] font-bold tracking-wide text-body">{w.code ?? "—"}</td>
                    <td className="py-3.5 pr-4 text-[13px] font-semibold text-faint">{fmtDate(w.winnerAt)}</td>
                    <td className="py-3.5 pr-4">
                      {w.status === "redeemed" ? (
                        <StatusPill status="redeemed" />
                      ) : (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#fbf0dc] px-3 py-1 text-[12.5px] font-bold text-[#b97a12]">
                          <span className="h-[7px] w-[7px] rounded-full bg-current" /> Waiting
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 text-right text-[13px] font-semibold text-faint">
                      {fmtDateTime(w.redeemedAt ?? null)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="mt-2">
          <Pagination page={page} total={total} limit={PAGE_LIMIT} onPage={setPage} />
        </div>
      </Card>
    </>
  );
}

/* ------------------------------ Audit Log ------------------------------ */

const AUDIT_META: Record<string, { label: string; icon: typeof Shuffle; chip: string }> = {
  draw: { label: "Draw completed", icon: Shuffle, chip: "bg-[#fde8e9] text-brand" },
  redeem: { label: "Prize redeemed", icon: PackageCheck, chip: "bg-[#e4f2ea] text-green" },
  cancel: { label: "Registration cancelled", icon: Ban, chip: "bg-[#fde8e9] text-brand-dark" },
  restore: { label: "Registration restored", icon: RotateCcw, chip: "bg-[#e4f2ea] text-green" },
  export_csv: { label: "CSV exported", icon: Download, chip: "bg-[#e8e6f5] text-navy" },
  login: { label: "Admin signed in", icon: ShieldCheck, chip: "bg-[#e4f2ea] text-green" },
  login_failed: { label: "Failed sign-in", icon: TriangleAlert, chip: "bg-[#fbf0dc] text-[#b97a12]" },
  logout: { label: "Admin signed out", icon: LogOut, chip: "bg-sand text-muted" },
};

function AuditScreen({
  onAuthLost,
  notify,
}: {
  onAuthLost: () => void;
  notify: (msg: string, ok?: boolean) => void;
}) {
  const [items, setItems] = useState<AdminAuditEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState(false);
  const [action, setAction] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminApi.audit({ search, action, page, limit: PAGE_LIMIT });
      setItems(res.items);
      setTotal(res.total);
      setUnavailable(Boolean(res.unavailable));
    } catch (err) {
      if (is401(err)) onAuthLost();
      else notify(errMsg(err), false);
    } finally {
      setLoading(false);
    }
  }, [search, action, page, onAuthLost, notify]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <Card>
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <form
          className="relative min-w-[240px] flex-1"
          onSubmit={(e) => {
            e.preventDefault();
            setPage(1);
            setSearch(searchInput.trim());
          }}
        >
          <Search className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-faint" />
          <input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search the audit log…"
            className={`${inputCls} pl-11`}
          />
        </form>
        <select
          value={action}
          onChange={(e) => {
            setPage(1);
            setAction(e.target.value);
          }}
          className="h-12 rounded-xl border border-warm-border bg-white px-3 text-[14px] font-semibold text-body outline-none"
          aria-label="Filter by action"
        >
          <option value="">All actions</option>
          {Object.entries(AUDIT_META).map(([value, meta]) => (
            <option key={value} value={value}>
              {meta.label}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => void load()}
          className="flex h-12 items-center gap-2 rounded-xl border border-line bg-paper px-4 text-[14px] font-bold text-body"
        >
          <RefreshCw className="h-4 w-4" /> Refresh
        </button>
      </div>

      <p className="mb-5 flex items-start gap-2.5 rounded-xl bg-paper px-4 py-3 text-[13px] font-medium leading-relaxed text-muted">
        <FileClock className="mt-0.5 h-4 w-4 flex-none text-green" />
        Append-only record: entries are written by the server and cannot be edited or deleted from this panel.
      </p>

      {loading ? (
        <Spinner label="Loading audit log…" />
      ) : unavailable ? (
        <Empty
          title="Audit log not available yet"
          sub="Run the latest database migration on the server, then refresh."
        />
      ) : items.length === 0 ? (
        <Empty title="Nothing recorded yet" sub="Admin actions will appear here as they happen." />
      ) : (
        <div>
          {items.map((entry) => {
            const meta = AUDIT_META[entry.action] ?? {
              label: entry.action,
              icon: ScrollText,
              chip: "bg-sand text-muted",
            };
            return (
              <div key={entry.id} className="flex items-start gap-4 border-t border-[#f0e9da] py-4 first:border-t-0">
                <span className={`flex h-11 w-11 flex-none items-center justify-center rounded-xl ${meta.chip}`}>
                  <meta.icon className="h-5 w-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[14.5px] font-bold text-ink">{meta.label}</p>
                  {entry.details && (
                    <p className="mt-0.5 break-words text-[13.5px] font-medium leading-relaxed text-muted">
                      {entry.details}
                    </p>
                  )}
                  <p className="mt-1 text-[12.5px] font-medium text-faint">
                    {entry.adminEmail ?? "Unknown admin"}
                    {entry.ipAddress ? ` · ${entry.ipAddress}` : ""}
                  </p>
                </div>
                <p className="flex-none text-right text-[12.5px] font-semibold text-faint">
                  {fmtDateTime(entry.createdAt)}
                  <span className="block font-medium">{timeAgo(entry.createdAt)}</span>
                </p>
              </div>
            );
          })}
        </div>
      )}
      <div className="mt-2">
        <Pagination page={page} total={total} limit={PAGE_LIMIT} onPage={setPage} />
      </div>
    </Card>
  );
}

/* --------------------------------- App --------------------------------- */

const TITLES: Record<Screen, { title: string; crumb: string }> = {
  dashboard: { title: "Dashboard", crumb: "Fabriklo T-shirt Giveaway · Campaign overview" },
  registrations: { title: "Registrations", crumb: "Fabriklo T-shirt Giveaway · All verified entries" },
  draw: { title: "Draw", crumb: "Fabriklo T-shirt Giveaway · Select winners by draw" },
  winners: { title: "Winners & Redeem", crumb: "Fabriklo T-shirt Giveaway · Prize collection" },
  audit: { title: "Audit Log", crumb: "Fabriklo T-shirt Giveaway · Admin activity record" },
};

export default function Admin() {
  const [auth, setAuth] = useState<"checking" | "in" | "out">("checking");
  const [email, setEmail] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [screen, setScreen] = useState<Screen>("dashboard");
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [recent, setRecent] = useState<AdminRegistration[]>([]);
  const [recentLoading, setRecentLoading] = useState(false);
  const [banner, setBanner] = useState<{ msg: string; ok: boolean } | null>(null);

  const notify = useCallback((msg: string, ok = true) => {
    setBanner({ msg, ok });
    window.setTimeout(() => setBanner(null), 6000);
  }, []);

  const onAuthLost = useCallback(() => {
    setAuth("out");
    setNotice("Your session has expired. Please sign in again.");
  }, []);

  const refreshStats = useCallback(async () => {
    try {
      setStats(await adminApi.stats());
    } catch (err) {
      if (is401(err)) onAuthLost();
    }
  }, [onAuthLost]);

  const loadRecent = useCallback(async () => {
    setRecentLoading(true);
    try {
      const res = await adminApi.registrations({ status: "confirmed", page: 1, limit: 5 });
      setRecent(res.items);
    } catch (err) {
      if (is401(err)) onAuthLost();
    } finally {
      setRecentLoading(false);
    }
  }, [onAuthLost]);

  useEffect(() => {
    (async () => {
      try {
        const me = await adminApi.me();
        setEmail(me.email ?? "");
        setAuth("in");
      } catch {
        setAuth("out");
      }
    })();
  }, []);

  useEffect(() => {
    if (auth === "in") {
      void refreshStats();
      void loadRecent();
    }
  }, [auth, refreshStats, loadRecent]);

  useEffect(() => {
    if (auth === "in" && screen === "dashboard") {
      void refreshStats();
      void loadRecent();
    }
  }, [screen, auth, refreshStats, loadRecent]);

  async function handleLogout() {
    try {
      await adminApi.logout();
    } catch {
      /* session already gone */
    }
    setAuth("out");
    setStats(null);
    setScreen("dashboard");
    setNotice(null);
  }

  if (auth === "checking") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-cream text-[14px] font-semibold text-muted">
        <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Checking session…
      </div>
    );
  }

  if (auth === "out") {
    return (
      <LoginScreen
        notice={notice}
        onLoggedIn={(em) => {
          setEmail(em);
          setNotice(null);
          setAuth("in");
        }}
      />
    );
  }

  return (
    <Shell
      screen={screen}
      setScreen={setScreen}
      stats={stats}
      email={email}
      onLogout={handleLogout}
      title={TITLES[screen].title}
      crumb={TITLES[screen].crumb}
    >
      {banner && (
        <p
          className={`flex items-start gap-2.5 rounded-xl px-4 py-3.5 text-[13.5px] font-semibold ${
            banner.ok ? "bg-[#e4f2ea] text-green" : "bg-[#fde8e9] text-brand-dark"
          }`}
          role="status"
        >
          {banner.ok ? (
            <Check className="mt-0.5 h-4 w-4 flex-none" />
          ) : (
            <CircleAlert className="mt-0.5 h-4 w-4 flex-none" />
          )}
          {banner.msg}
        </p>
      )}
      {screen === "dashboard" && (
        <DashboardScreen stats={stats} recent={recent} recentLoading={recentLoading} go={setScreen} />
      )}
      {screen === "registrations" && (
        <RegistrationsScreen onAuthLost={onAuthLost} notify={notify} refreshStats={refreshStats} />
      )}
      {screen === "draw" && (
        <DrawScreen
          stats={stats}
          onAuthLost={onAuthLost}
          notify={notify}
          refreshStats={refreshStats}
          go={setScreen}
        />
      )}
      {screen === "winners" && (
        <WinnersScreen onAuthLost={onAuthLost} notify={notify} refreshStats={refreshStats} />
      )}
      {screen === "audit" && <AuditScreen onAuthLost={onAuthLost} notify={notify} />}
    </Shell>
  );
}
