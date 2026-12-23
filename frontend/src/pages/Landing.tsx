import { useEffect, useRef, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Turnstile } from "@marsidev/react-turnstile";
import {
  ArrowRight,
  Asterisk,
  Award,
  BadgeCheck,
  Check,
  CircleAlert,
  Loader2,
  MessageCircle,
  Shirt,
  Smartphone,
} from "lucide-react";
import { api, ApiError } from "../lib/api";
import type { CampaignStatus } from "../lib/api";
import { getDeviceFingerprint } from "../lib/fingerprint";
import { getDeviceSignals } from "../lib/deviceSignals";
import OtpInput from "../components/OtpInput";
import { logo, productFront } from "../assets/images";

/**
 * Fabriklo T-shirt Draw — free entry, winners selected by draw from
 * OTP-verified registrations. Registration is unlimited and free;
 * registering does not guarantee a T-shirt.
 */

const STORAGE_KEY = "giveaway_registration";
const WHATSAPP_DISPLAY = "01901-648561";
const WHATSAPP_LINK = "https://wa.me/8801901648561";
const SIZES = ["M", "L", "XL", "XXL"] as const;
type ShirtSize = (typeof SIZES)[number];

interface SavedRegistration {
  code: string;
  status: string;
  phone: string;
  size?: ShirtSize;
}

const formSchema = z.object({
  name: z.string().trim().min(2, "Please enter your full name").max(100),
  phone: z
    .string()
    .trim()
    .regex(
      /^(?:\+?880|0)?1[3-9](?:[\s-]?\d){8}$/,
      "Enter a valid Bangladeshi mobile number (01XXXXXXXXX)",
    ),
  address: z.string().trim().min(5, "Please enter your full address").max(300),
  size: z.enum(SIZES),
});
type FormValues = z.infer<typeof formSchema>;

type Step = "form" | "otp" | "done" | "already";

/** Normalize 1XXXXXXXXX / 8801XXXXXXXXX / +8801XXXXXXXXX to 01XXXXXXXXX. */
function normalizePhone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.startsWith("880")) return `0${digits.slice(3)}`;
  if (digits.startsWith("1")) return `0${digits}`;
  return digits;
}

function formatCountdown(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/* ---------------------------------- chrome --------------------------------- */

function ColourStrip() {
  return (
    <div className="flex h-[5px]" aria-hidden="true">
      <span className="flex-1 bg-brand" />
      <span className="flex-1 bg-mint" />
      <span className="flex-1 bg-navy" />
      <span className="flex-1 bg-green" />
      <span className="flex-1 bg-magenta" />
    </div>
  );
}

function Brand({ dark = false, compact = false }: { dark?: boolean; compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5 lg:gap-3.5">
      <img
        src={logo}
        alt="Fabriklo logo"
        className={compact ? "h-10 w-auto lg:h-[52px]" : "h-[52px] w-auto lg:h-[60px]"}
      />
      <div>
        <div
          className={`text-[19px] leading-none font-extrabold tracking-[3px] lg:text-[25px] lg:tracking-[4px] ${
            dark ? "text-white" : "text-navy"
          }`}
        >
          FABRIKLO
          <em className="ml-1.5 align-super text-[11px] font-bold tracking-[0.4px] text-brand not-italic lg:ml-2 lg:text-[13px]">
            It&rsquo;s you!
          </em>
        </div>
        <div
          className={`mt-[5px] hidden text-[11px] font-semibold tracking-[2px] uppercase lg:block ${
            dark ? "text-[#8e90a6]" : "text-faint"
          }`}
        >
          Not for everyone. Always for you!
        </div>
      </div>
    </div>
  );
}

function Header({ onRegister }: { onRegister?: () => void }) {
  return (
    <header className="border-b border-line bg-paper">
      <div className="mx-auto flex h-[68px] w-full max-w-[1280px] items-center justify-between px-5 lg:h-[84px]">
        <Brand compact />
        {onRegister && (
          <div className="flex items-center gap-9">
            <span className="hidden text-[13.5px] font-medium tracking-[0.3px] text-muted lg:block">
              The Fabriklo T-shirt Draw
            </span>
            <button
              type="button"
              onClick={onRegister}
              className="rounded-full bg-navy px-5 py-[11px] text-[13.5px] font-bold text-white transition hover:bg-ink lg:px-[26px] lg:py-3.5 lg:text-[14.5px]"
            >
              Register<span className="hidden lg:inline"> Free</span>
            </button>
          </div>
        )}
      </div>
    </header>
  );
}

function Footer() {
  return (
    <footer className="bg-ink text-white">
      <div className="mx-auto w-full max-w-[1280px] px-5">
        <div className="flex flex-col gap-7 pt-10 pb-2 lg:flex-row lg:items-center lg:justify-between lg:pt-[52px] lg:pb-14">
          <Brand dark />
          <div className="flex flex-col items-start gap-[22px] lg:flex-row lg:items-center lg:gap-10">
            <p className="text-[15px] leading-normal text-[#c9cad6]">
              Not for everyone. <span className="lg:block">Always for you!</span>
            </p>
            <a
              href={WHATSAPP_LINK}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-3.5 rounded-2xl border-[1.5px] border-dashed border-[#4a4c66] px-[22px] py-4 transition hover:border-mint"
            >
              <MessageCircle className="h-6 w-6 shrink-0" aria-hidden="true" />
              <span>
                <span className="block text-[12.5px] text-[#c9cad6]">Questions? WhatsApp us</span>
                <span className="text-[16.5px] font-bold">{WHATSAPP_DISPLAY}</span>
              </span>
            </a>
          </div>
        </div>
        <div className="flex flex-col gap-2 border-t border-[#262840] pt-[22px] pb-[124px] text-[13px] text-[#8e90a6] lg:flex-row lg:justify-between lg:pb-[22px]">
          <span>&copy; Fabriklo. All rights reserved.</span>
          <span>One person &middot; One device &middot; One entry</span>
        </div>
      </div>
    </footer>
  );
}

/* --------------------------------- sections -------------------------------- */

const HERO_POINTS = [
  {
    n: "01",
    icon: Shirt,
    title: "Open to everyone",
    desktop: "Anyone can register. No purchase, no payment.",
    mobile: "Anyone can register free. No purchase needed.",
  },
  {
    n: "02",
    icon: Award,
    title: "Winners by draw",
    desktop: "Selected fairly from verified registrations.",
    mobile: "Selected fairly from verified registrations.",
  },
  {
    n: "03",
    icon: Smartphone,
    title: "One entry each",
    desktop: "One person, one device, one registration.",
    mobile: "One person, one device, one registration.",
  },
];

const STEPS = [
  {
    title: "Register free",
    body: "Fill in your name, mobile number, address and T-shirt size. Registration is open to everyone — no purchase needed.",
  },
  {
    title: "Verify with OTP",
    body: "We send a 6-digit code to your mobile. Enter it to confirm your entry in the draw.",
  },
  {
    title: "Winners drawn & notified",
    body: "Winners are selected by draw from all verified registrations and notified by SMS and call on their registered number.",
  },
];

const RULES = [
  "One registration per person and per device — duplicate registrations are rejected automatically.",
  "Winners are chosen by draw from verified registrations. Registering does not guarantee a T-shirt.",
  "Keep your registration code safe — winners collect with their code and registered mobile number.",
];

const MARQUEE_ITEMS = ["Register Free", "Winners by Draw", "OTP Verified Entry", "It's You"];

function Marquee() {
  const set = (hidden: boolean) => (
    <div
      aria-hidden={hidden || undefined}
      className="flex shrink-0 items-center gap-12 pr-12 text-[15px] font-extrabold tracking-[2.6px] whitespace-nowrap uppercase"
    >
      {MARQUEE_ITEMS.map((item) => (
        <span key={item} className="flex items-center gap-12">
          {item}
          <span className="text-brand" aria-hidden="true">
            &#10022;
          </span>
        </span>
      ))}
    </div>
  );
  return (
    <div className="marquee hidden overflow-hidden bg-navy py-[18px] text-white md:block">
      <div className="marquee-track flex w-max">
        {set(false)}
        {set(true)}
        {set(true)}
        {set(true)}
      </div>
    </div>
  );
}

function ProductMedia() {
  return (
    <div className="relative order-1 pt-[26px] lg:order-2 lg:pt-0">
      <div className="relative overflow-hidden rounded-3xl bg-[#23232b] lg:rounded-[28px]">
        <img
          src={productFront}
          alt="The navy Fabriklo T-shirt with red It's you chest print"
          className="h-[400px] w-full object-cover lg:h-[660px]"
        />
        <div
          className="pointer-events-none absolute inset-4 rounded-[18px] border-[1.5px] border-dashed border-white/55"
          aria-hidden="true"
        />
      </div>
      <div className="absolute top-[44px] right-[18px] flex h-[92px] w-[92px] rotate-[8deg] flex-col items-center justify-center rounded-full bg-brand text-center text-white lg:top-7 lg:right-7 lg:h-[118px] lg:w-[118px]">
        <span className="text-base leading-[1.05] font-extrabold tracking-[0.5px] uppercase lg:text-[21px]">
          Free
          <br />
          Entry
        </span>
        <span className="mt-1 text-[10.5px] font-bold tracking-[1.6px] uppercase">Draw</span>
      </div>
      <div className="absolute bottom-[18px] left-[18px] flex items-center gap-3 rounded-2xl bg-paper px-4 py-3 lg:bottom-8 lg:left-8 lg:gap-4 lg:px-5 lg:py-4">
        <img src={logo} alt="" className="h-[34px] w-auto lg:h-11" />
        <div>
          <span className="block text-[15px] font-bold text-ink">The navy Fabriklo tee</span>
          <span className="text-[13px] text-muted">
            <span className="lg:hidden">Front &amp; back, as pictured</span>
            <span className="hidden lg:inline">Red chest print &middot; It&rsquo;s you</span>
          </span>
        </div>
      </div>
    </div>
  );
}

function HowItWorks() {
  return (
    <div className="order-2 mt-[52px] flex-1 lg:order-1 lg:mt-0 lg:pt-2">
      <p className="text-xs font-bold tracking-[2.4px] text-brand uppercase">How it works</p>
      <h2 className="mt-4 text-[32px] leading-[1.08] font-extrabold tracking-[-1.2px] text-ink lg:text-[46px]">
        Three steps.
        <br />
        One fair draw.
      </h2>
      <p className="mt-3.5 text-[15.5px] leading-[1.65] text-body lg:mt-[18px] lg:w-[520px] lg:text-[17px]">
        <span className="lg:hidden">Register any time, verify your number, and wait for the draw.</span>
        <span className="hidden lg:inline">
          No queues, no first-come rush. Register any time, verify your number, and wait for the
          draw — winners hear from us directly.
        </span>
      </p>

      <div>
        {STEPS.map((step, i) => (
          <div
            key={step.title}
            className={`flex gap-5 border-b border-line py-[26px] lg:gap-6 lg:py-[30px] ${
              i === 0 ? "mt-8 border-t lg:mt-11" : ""
            }`}
          >
            <div className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-full border-[1.5px] border-dashed border-[#b9af99] bg-white text-[17px] font-extrabold text-navy">
              {i + 1}
            </div>
            <div>
              <h3 className="text-xl font-bold text-ink">{step.title}</h3>
              <p className="mt-1.5 text-[15.5px] leading-[1.6] text-muted lg:w-[480px]">{step.body}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-[34px] mb-12 rounded-[20px] bg-sand px-6 py-[26px] lg:mt-10 lg:mb-0 lg:px-8 lg:py-[30px]">
        <h4 className="text-[13px] font-extrabold tracking-[2px] text-ink uppercase">
          Fair for everyone
        </h4>
        <ul className="mt-4">
          {RULES.map((rule) => (
            <li key={rule} className="flex gap-3 py-[7px] text-[15px] leading-[1.55] text-[#3e4152]">
              <Check className="mt-0.5 h-[18px] w-[18px] shrink-0 text-green" strokeWidth={2.6} aria-hidden="true" />
              <span>{rule}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/* ----------------------------------- page ---------------------------------- */

export default function Landing() {
  const [step, setStep] = useState<Step>("form");
  const [saved, setSaved] = useState<SavedRegistration | null>(null);
  const [campaign, setCampaign] = useState<CampaignStatus | null>(null);
  const [phone, setPhone] = useState("");
  const [pendingSize, setPendingSize] = useState<ShirtSize>("L");
  const [otp, setOtp] = useState("");
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState<string | undefined>(undefined);
  const [resendIn, setResendIn] = useState(0);
  const [formInView, setFormInView] = useState(false);
  const ticketRef = useRef<HTMLDivElement>(null);

  const turnstileSiteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined;
  const registrationClosed = campaign !== null && !campaign.active;

  const {
    register,
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: { name: "", phone: "", address: "", size: "L" },
  });

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        setSaved(JSON.parse(raw) as SavedRegistration);
        setStep("already");
      }
    } catch {
      // ignore corrupted storage
    }
    // Fetched for the closed-registration state only; no counts are shown.
    api.campaignStatus().then(setCampaign).catch(() => setCampaign(null));
  }, []);

  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  useEffect(() => {
    if (step !== "form") window.scrollTo({ top: 0 });
  }, [step]);

  // Hide the sticky mobile register bar while the registration form itself
  // is on screen, so the form's own submit button is the only one visible.
  // rootMargin expands the viewport a little so the bar slides away just
  // before the form arrives and returns once the user scrolls away from it.
  useEffect(() => {
    if (step !== "form") {
      setFormInView(false);
      return;
    }
    const ticket = ticketRef.current;
    if (!ticket || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      ([entry]) => setFormInView(entry.isIntersecting),
      { rootMargin: "80px 0px 120px 0px", threshold: 0 },
    );
    observer.observe(ticket);
    return () => observer.disconnect();
  }, [step]);

  const scrollToForm = () => {
    ticketRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const onSubmitForm = async (values: FormValues) => {
    setError("");
    setInfo("");
    if (turnstileSiteKey && !turnstileToken) {
      setError("Please complete the captcha check.");
      return;
    }
    setSubmitting(true);
    try {
      const [fingerprint, deviceSignals] = await Promise.all([getDeviceFingerprint(), getDeviceSignals()]);
      const res = await api.startRegistration({
        name: values.name,
        phone: normalizePhone(values.phone),
        address: values.address,
        size: values.size,
        fingerprint,
        deviceSignals,
        turnstileToken,
      });
      setPhone(res.phone);
      setPendingSize(values.size);
      setOtp("");
      setResendIn(60);
      setStep("otp");
      setInfo(`We sent a 6-digit OTP to ${res.phone}.`);
    } catch (err) {
      if (err instanceof ApiError && err.code === "already_registered") {
        setStep("already");
      } else {
        setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const onVerifyOtp = async () => {
    setError("");
    if (otp.length !== 6) {
      setError("Please enter the 6-digit OTP.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.verifyOtp({ phone, otp });
      const record: SavedRegistration = {
        code: res.code,
        status: res.status,
        phone,
        size: pendingSize,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(record));
      setSaved(record);
      setStep("done");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const onResend = async () => {
    setError("");
    setInfo("");
    setSubmitting(true);
    try {
      await api.resendOtp({ phone });
      setResendIn(60);
      setInfo("A new OTP has been sent.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not resend OTP. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const labelClass = "block text-[13px] font-bold tracking-[1.2px] text-ink uppercase";
  const inputClass =
    "mt-2.5 h-14 w-full rounded-[14px] border-[1.5px] border-warm-border bg-[#fcfaf6] px-[18px] text-base text-ink outline-none transition placeholder:text-[#9a9587] focus:border-navy focus:ring-4 focus:ring-navy/10 lg:h-[58px]";
  const fieldErrorClass = "mt-1.5 text-sm font-medium text-brand-dark";
  const submitClass =
    "flex h-[62px] w-full items-center justify-center gap-3 rounded-full bg-brand text-[17px] font-bold text-white transition hover:bg-brand-dark active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60";

  const errorBanner = error && (
    <div
      role="alert"
      className="mb-5 flex items-start gap-2.5 rounded-[14px] border border-brand/30 bg-brand/5 px-4 py-3 text-sm leading-relaxed font-medium text-brand-dark"
    >
      <CircleAlert className="mt-0.5 h-[18px] w-[18px] shrink-0" aria-hidden="true" />
      <span>{error}</span>
    </div>
  );
  const infoBanner = info && (
    <div className="mb-5 flex items-start gap-2.5 rounded-[14px] border border-green/30 bg-green/5 px-4 py-3 text-sm leading-relaxed font-medium text-green">
      <BadgeCheck className="mt-0.5 h-[18px] w-[18px] shrink-0" aria-hidden="true" />
      <span>{info}</span>
    </div>
  );

  /* ------------------------------ OTP state ------------------------------ */
  if (step === "otp") {
    return (
      <div className="flex min-h-screen flex-col bg-cream">
        <ColourStrip />
        <Header />
        <main className="mx-auto flex w-full max-w-[520px] flex-1 flex-col items-center px-6 pt-10 pb-10 lg:pt-[52px] text-center">
          <div className="flex h-[84px] w-[84px] items-center justify-center rounded-full border-[1.5px] border-dashed border-[#b9af99] bg-navy outline-8 outline-[#efe9db]">
            <Smartphone className="h-[34px] w-[34px] text-white" aria-hidden="true" />
          </div>
          <h2 className="mt-7 text-[30px] lg:mt-[34px] leading-[1.1] font-extrabold tracking-[-1px] text-ink lg:text-[36px]">
            Verify your
            <br />
            mobile number
          </h2>
          <p className="mt-3.5 max-w-[420px] text-[15.5px] leading-[1.65] text-body">
            We sent a 6-digit code to <strong className="text-ink">{phone}</strong>. Enter the code
            to confirm your entry in the draw. It expires in 5 minutes.
          </p>

          <div className="mt-8 w-full text-left">
            {errorBanner}
            {infoBanner}
          </div>

          <OtpInput value={otp} onChange={setOtp} disabled={submitting} />

          <button
            type="button"
            onClick={onVerifyOtp}
            disabled={submitting || otp.length !== 6}
            className={`${submitClass} mt-7`}
          >
            {submitting && <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />}
            {submitting ? "Verifying..." : "Verify & Enter Draw"}
          </button>

          <p className="mt-[26px] text-sm leading-[1.6] text-muted">
            Didn&rsquo;t get the code?{" "}
            {resendIn > 0 ? (
              <strong className="font-bold text-brand">Resend in {formatCountdown(resendIn)}</strong>
            ) : (
              <button
                type="button"
                onClick={onResend}
                disabled={submitting}
                className="font-bold text-brand hover:underline disabled:opacity-60"
              >
                Resend OTP
              </button>
            )}
          </p>
          <button
            type="button"
            onClick={() => {
              setStep("form");
              setError("");
              setInfo("");
            }}
            className="mt-3 text-sm text-muted underline-offset-4 hover:underline"
          >
            Use a different number
          </button>
        </main>
      </div>
    );
  }

  /* --------------------------- success / already -------------------------- */
  if (step === "done" || step === "already") {
    const isDone = step === "done";
    return (
      <div className="flex min-h-screen flex-col bg-cream">
        <ColourStrip />
        <Header />
        <main className="mx-auto flex w-full max-w-[520px] flex-1 flex-col items-center px-6 pt-10 pb-10 lg:pt-[52px] text-center">
          <div className="flex h-[84px] w-[84px] items-center justify-center rounded-full border-[1.5px] border-dashed border-[#b9af99] bg-green outline-8 outline-[#efe9db]">
            <Check className="h-9 w-9 text-white" strokeWidth={2.4} aria-hidden="true" />
          </div>
          <h2 className="mt-7 text-[30px] lg:mt-[34px] leading-[1.1] font-extrabold tracking-[-1px] text-ink lg:text-[36px]">
            {isDone ? (
              <>
                You&rsquo;re in
                <br />
                the draw!
              </>
            ) : (
              <>
                You&rsquo;re already
                <br />
                in the draw
              </>
            )}
          </h2>
          <p className="mt-3.5 max-w-[440px] text-[15.5px] leading-[1.65] text-body">
            {isDone
              ? "Your registration is confirmed. Winners will be selected by draw and notified by SMS and call on your registered number."
              : "This device has already been registered. One person and one device can register only once. Winners are selected by draw and notified by SMS and call."}
          </p>

          {saved?.code ? (
            <div className="relative mt-7 w-full rounded-[20px] bg-ink px-6 py-7 text-white">
              <div
                className="pointer-events-none absolute inset-2.5 rounded-[14px] border-[1.5px] border-dashed border-white/35"
                aria-hidden="true"
              />
              <span className="text-xs font-bold tracking-[2.4px] text-[#c9cad6] uppercase">
                Registration code
              </span>
              <span className="mt-2.5 block text-[32px] font-extrabold tracking-[5px] break-all">
                {saved.code}
              </span>
              {(saved.phone || saved.size) && (
                <span className="mt-2 block text-sm text-[#c9cad6]">
                  {saved.phone}
                  {saved.phone && saved.size ? " · " : ""}
                  {saved.size ? `Size ${saved.size}` : ""}
                </span>
              )}
            </div>
          ) : (
            <div className="mt-7 w-full rounded-[20px] bg-sand px-6 py-6 text-[15px] leading-[1.6] text-[#3e4152]">
              This mobile number or device is already registered, so a second entry can&rsquo;t be
              added. Keep your original registration code safe.
            </div>
          )}

          <div className="mt-5 flex w-full gap-3.5 rounded-2xl bg-sand px-[22px] py-5 text-left text-[14.5px] leading-[1.6] text-[#3e4152]">
            <Award className="mt-0.5 h-5 w-5 shrink-0 text-magenta" aria-hidden="true" />
            <span>
              Keep this code safe. If you win, you will collect your T-shirt with this code and your
              registered mobile number. Registering does not guarantee a T-shirt — winners are
              chosen by draw.
            </span>
          </div>

          {isDone ? (
            <button type="button" onClick={() => setStep("already")} className={`${submitClass} mt-7`}>
              Done
            </button>
          ) : (
            <a
              href={WHATSAPP_LINK}
              target="_blank"
              rel="noreferrer"
              className="mt-7 flex h-[62px] w-full items-center justify-center gap-3 rounded-full bg-navy text-[17px] font-bold text-white transition hover:bg-ink"
            >
              <MessageCircle className="h-5 w-5" aria-hidden="true" />
              Questions? WhatsApp {WHATSAPP_DISPLAY}
            </a>
          )}

          <p className="mt-[26px] text-sm leading-[1.6] text-muted">
            One person and one device can register only once.
            <br />
            Registration is free — never pay anyone to register.
          </p>
        </main>
      </div>
    );
  }

  /* ------------------------------- landing ------------------------------- */
  return (
    <div className="min-h-screen bg-cream">
      <ColourStrip />
      <Header onRegister={scrollToForm} />

      {/* Hero */}
      <section className="bg-cream">
        <div className="mx-auto grid w-full max-w-[1280px] px-5 lg:grid-cols-[600px_1fr] lg:items-center lg:gap-14 lg:pt-[72px] lg:pb-[84px]">
          <ProductMedia />

          <div className="relative order-2 pt-[34px] lg:order-1 lg:pt-0">
            <div className="inline-flex items-center gap-2.5 rounded-full bg-navy py-[9px] pr-[18px] pl-3 text-white">
              <span className="flex h-[22px] w-[22px] items-center justify-center rounded-full bg-brand">
                <Asterisk className="h-3.5 w-3.5" strokeWidth={3} aria-hidden="true" />
              </span>
              <span className="text-[11.5px] font-bold tracking-[1.8px] uppercase sm:text-[12.5px]">
                Free Entry — Winners by Draw
              </span>
            </div>

            <h1 className="mt-[22px] text-[47px] leading-[0.98] font-extrabold tracking-[-1.4px] text-ink uppercase lg:mt-[30px] lg:text-[78px] lg:tracking-[-2px]">
              Win the
              <br />
              <span className="text-brand">Fabriklo</span>
              <br />
              T-shirt
            </h1>

            <p className="mt-5 text-[16.5px] leading-[1.65] text-body lg:mt-7 lg:w-[540px] lg:text-[19px]">
              <span className="lg:hidden">
                Register free, verify your mobile with an OTP, and you are in the draw. Winners are
                selected by draw and notified by SMS and call.
              </span>
              <span className="hidden lg:inline">
                Register free for the Fabriklo T-shirt draw. Verify your mobile number with an OTP,
                and you are in. Winners are selected by draw and notified by SMS and call.
              </span>
            </p>

            <div className="mt-[38px] hidden items-center gap-[22px] lg:flex">
              <button
                type="button"
                onClick={scrollToForm}
                className="inline-flex items-center gap-3 rounded-full bg-brand px-[38px] py-5 text-[17px] font-bold text-white transition hover:bg-brand-dark active:scale-[0.99]"
              >
                Enter the Draw
                <ArrowRight className="h-5 w-5" strokeWidth={2.4} aria-hidden="true" />
              </button>
              <p className="text-sm leading-[1.5] text-muted">
                <strong className="block text-[14.5px] text-ink">Takes less than a minute</strong>
                Free entry &middot; OTP verified
              </p>
            </div>

            {/* Desktop hero points */}
            <div className="mt-[52px] hidden border-t-[1.5px] border-dashed border-stitch pt-[30px] lg:flex">
              {HERO_POINTS.map((point, i) => (
                <div
                  key={point.n}
                  className={`flex-1 pr-6 ${i > 0 ? "border-l border-[#e2dacb] pl-6" : ""}`}
                >
                  <div className="text-[13px] font-extrabold tracking-[1.6px] text-brand">
                    {point.n}
                  </div>
                  <h4 className="mt-2 text-[16.5px] leading-[1.35] font-bold text-ink">
                    {point.title}
                  </h4>
                  <p className="mt-1.5 text-sm leading-[1.55] text-muted">{point.desktop}</p>
                </div>
              ))}
            </div>

            {/* Mobile points card */}
            <div className="mt-[30px] rounded-[20px] border border-line bg-white px-[22px] py-2 lg:hidden">
              {HERO_POINTS.map((point, i) => (
                <div
                  key={point.n}
                  className={`flex gap-4 py-[18px] ${i > 0 ? "border-t border-dashed border-[#e2dacb]" : ""}`}
                >
                  <div className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-xl bg-navy">
                    <point.icon className="h-5 w-5 text-white" aria-hidden="true" />
                  </div>
                  <div>
                    <h4 className="text-[15.5px] font-bold text-ink">{point.title}</h4>
                    <p className="mt-[3px] text-[13.5px] leading-[1.55] text-muted">{point.mobile}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <Marquee />

      {/* How it works + registration ticket */}
      <section className="bg-cream lg:bg-paper">
        <div className="mx-auto flex w-full max-w-[1280px] flex-col px-5 pt-[26px] lg:flex-row lg:items-start lg:gap-[72px] lg:pt-[88px] lg:pb-24">
          <HowItWorks />

          <div
            ref={ticketRef}
            id="register"
            className="order-1 w-full shrink-0 scroll-mt-6 overflow-hidden rounded-3xl bg-white shadow-[0_32px_64px_rgba(20,21,43,0.12)] lg:order-2 lg:w-[520px] lg:rounded-[28px]"
          >
            <div className="flex items-center justify-between bg-navy px-6 pt-6 pb-5 text-white lg:px-9 lg:pt-[30px] lg:pb-[26px]">
              <div>
                <h3 className="text-[21px] font-extrabold tracking-[-0.4px] lg:text-2xl">
                  Enter the draw
                </h3>
                <p className="mt-1.5 max-w-[380px] text-sm leading-normal text-[#c9cad6]">
                  Free registration. We send a one-time code (OTP) to your mobile to verify you.
                </p>
              </div>
              <img src={logo} alt="" className="ml-5 h-11 w-auto shrink-0 lg:h-14" />
            </div>

            {/* Perforated ticket edge */}
            <div className="relative border-t-2 border-dashed border-[#d8d0be]" aria-hidden="true">
              <span className="absolute top-0 -left-3 h-6 w-6 -translate-y-1/2 rounded-full bg-cream lg:bg-paper" />
              <span className="absolute top-0 -right-3 h-6 w-6 -translate-y-1/2 rounded-full bg-cream lg:bg-paper" />
            </div>

            <div className="px-6 py-[26px] pb-7 lg:px-9 lg:pt-8 lg:pb-9">
              {errorBanner}
              {registrationClosed && (
                <div className="mb-5 rounded-[14px] bg-sand px-4 py-3 text-sm leading-relaxed font-medium text-[#3e4152]">
                  Registration is currently closed. Please check back soon.
                </div>
              )}

              <form onSubmit={handleSubmit(onSubmitForm)} noValidate>
                <div>
                  <label htmlFor="name" className={labelClass}>
                    Full name
                  </label>
                  <input
                    id="name"
                    className={inputClass}
                    placeholder="Your full name"
                    autoComplete="name"
                    {...register("name")}
                  />
                  {errors.name && <p className={fieldErrorClass}>{errors.name.message}</p>}
                </div>

                <div className="mt-[22px]">
                  <label htmlFor="phone" className={labelClass}>
                    Mobile number
                  </label>
                  <div
                    className={`mt-2.5 flex h-14 items-center gap-2 rounded-[14px] border-[1.5px] bg-[#fcfaf6] px-[18px] transition focus-within:border-navy focus-within:ring-4 focus-within:ring-navy/10 lg:h-[58px] ${
                      errors.phone ? "border-brand" : "border-warm-border"
                    }`}
                  >
                    <span className="font-bold text-ink">+880</span>
                    <input
                      id="phone"
                      className="min-w-0 flex-1 bg-transparent text-base text-ink outline-none placeholder:text-[#9a9587]"
                      placeholder="1XXXXXXXXX"
                      inputMode="tel"
                      autoComplete="tel"
                      {...register("phone")}
                    />
                  </div>
                  {errors.phone && <p className={fieldErrorClass}>{errors.phone.message}</p>}
                </div>

                <div className="mt-[22px]">
                  <label htmlFor="address" className={labelClass}>
                    Address
                  </label>
                  <input
                    id="address"
                    className={inputClass}
                    placeholder="House, road, area, district"
                    autoComplete="street-address"
                    {...register("address")}
                  />
                  {errors.address && <p className={fieldErrorClass}>{errors.address.message}</p>}
                </div>

                <div className="mt-[22px]">
                  <span className={labelClass} id="size-label">
                    T-shirt size
                  </span>
                  <Controller
                    control={control}
                    name="size"
                    render={({ field }) => (
                      <div className="mt-2.5 flex gap-2.5" role="group" aria-labelledby="size-label">
                        {SIZES.map((size) => (
                          <button
                            key={size}
                            type="button"
                            aria-pressed={field.value === size}
                            onClick={() => field.onChange(size)}
                            className={`h-[54px] flex-1 rounded-[14px] border-[1.5px] text-[15.5px] font-bold transition ${
                              field.value === size
                                ? "border-navy bg-navy text-white"
                                : "border-warm-border bg-[#fcfaf6] text-[#3e4152] hover:border-navy/50"
                            }`}
                          >
                            {size}
                          </button>
                        ))}
                      </div>
                    )}
                  />
                </div>

                {turnstileSiteKey && (
                  <div className="mt-5 flex justify-center">
                    <Turnstile
                      siteKey={turnstileSiteKey}
                      onSuccess={setTurnstileToken}
                      onExpire={() => setTurnstileToken(undefined)}
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting || registrationClosed}
                  className={`${submitClass} mt-[30px]`}
                >
                  {submitting ? (
                    <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                  ) : null}
                  {submitting ? "Sending OTP..." : "Register for the Draw"}
                  {!submitting && (
                    <ArrowRight className="h-5 w-5" strokeWidth={2.4} aria-hidden="true" />
                  )}
                </button>

                <p className="mt-5 text-center text-[13.5px] leading-[1.6] text-muted">
                  <strong className="text-ink">One registration per person and per device.</strong>
                  <br />
                  Winners are selected by draw from verified registrations.
                </p>
              </form>
            </div>
          </div>
        </div>
      </section>

      <Footer />

      {/* Sticky mobile register bar — hidden while the form is in view so
          it never duplicates the form's own submit button. */}
      <div
        aria-hidden={formInView}
        className={`fixed inset-x-0 bottom-0 z-40 border-t border-line bg-paper/95 px-5 pt-3.5 pb-[max(1.25rem,env(safe-area-inset-bottom))] backdrop-blur transition-all duration-300 ease-out lg:hidden ${
          formInView
            ? "pointer-events-none translate-y-full opacity-0"
            : "translate-y-0 opacity-100"
        }`}
      >
        <button
          type="button"
          tabIndex={formInView ? -1 : 0}
          onClick={scrollToForm}
          className="flex h-[58px] w-full items-center justify-center gap-3 rounded-full bg-brand text-[17px] font-bold text-white shadow-lg shadow-brand/25 transition hover:bg-brand-dark active:scale-[0.99]"
        >
          Register for the Draw
          <ArrowRight className="h-5 w-5" strokeWidth={2.4} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
