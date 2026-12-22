import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Turnstile } from "@marsidev/react-turnstile";
import { BadgeCheck, Gift, Loader2, ShieldCheck, Smartphone, Ticket } from "lucide-react";
import { api, ApiError } from "../lib/api";
import type { CampaignStatus } from "../lib/api";
import { getDeviceFingerprint } from "../lib/fingerprint";
import OtpInput from "../components/OtpInput";

/**
 * PLACEHOLDER BRAND COPY — replace with the real client/brand and product
 * details before launch.
 */
const BRAND_NAME = "Your Brand"; // TODO: replace
const PRODUCT_NAME = "Giveaway Product"; // TODO: replace

const STORAGE_KEY = "giveaway_registration";

interface SavedRegistration {
  code: string;
  status: string;
  phone: string;
}

const formSchema = z.object({
  name: z.string().trim().min(2, "Please enter your full name").max(100),
  phone: z
    .string()
    .trim()
    .regex(/^(\+?880|0)1[3-9][\d\s-]{8,}$/, "Enter a valid Bangladeshi mobile number (01XXXXXXXXX)"),
  address: z.string().trim().min(5, "Please enter your full address").max(300),
});
type FormValues = z.infer<typeof formSchema>;

type Step = "form" | "otp" | "done" | "already";

export default function Landing() {
  const [step, setStep] = useState<Step>("form");
  const [saved, setSaved] = useState<SavedRegistration | null>(null);
  const [campaign, setCampaign] = useState<CampaignStatus | null>(null);
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState<string | undefined>(undefined);
  const [resendIn, setResendIn] = useState(0);

  const turnstileSiteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined;

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<FormValues>({ resolver: zodResolver(formSchema) });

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
    api.campaignStatus().then(setCampaign).catch(() => setCampaign(null));
  }, []);

  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  const onSubmitForm = async (values: FormValues) => {
    setError("");
    setInfo("");
    if (turnstileSiteKey && !turnstileToken) {
      setError("Please complete the captcha check.");
      return;
    }
    setSubmitting(true);
    try {
      const fingerprint = await getDeviceFingerprint();
      const res = await api.startRegistration({
        name: values.name,
        phone: values.phone,
        address: values.address,
        fingerprint,
        turnstileToken,
      });
      setPhone(res.phone);
      setOtp("");
      setResendIn(60);
      setStep("otp");
      setInfo(`We sent a 6-digit OTP to ${res.phone}.`);
    } catch (err) {
      if (err instanceof ApiError && err.code === "already_registered") {
        setStep("already");
      }
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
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
      const record: SavedRegistration = { code: res.code, status: res.status, phone };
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

  const inputClass =
    "w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 outline-none placeholder:text-slate-400 focus:border-teal-700 focus:ring-2 focus:ring-teal-100";
  const labelClass = "mb-1.5 block text-sm font-semibold text-slate-800";
  const errorClass = "mt-1 text-sm text-red-600";

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-xl flex-col px-4 py-8 sm:py-12">
      <header className="mb-8 text-center">
        <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-teal-700 text-white">
          <Gift className="h-8 w-8" />
        </div>
        <p className="text-sm font-bold tracking-widest text-teal-700 uppercase">{BRAND_NAME} Giveaway</p>
        <h1 className="mt-2 text-3xl font-extrabold text-slate-900 sm:text-4xl">
          Register to get your free {PRODUCT_NAME}
        </h1>
        <p className="mx-auto mt-3 max-w-md text-base leading-relaxed text-slate-600">
          Only registered participants will receive the product. One person and one device can register only once.
        </p>
        {campaign?.active && (
          <p className="mt-4 inline-flex items-center gap-2 rounded-full bg-teal-50 px-4 py-1.5 text-sm font-semibold text-teal-800">
            <Ticket className="h-4 w-4" />
            {campaign.slotsLeft > 0
              ? `${campaign.slotsLeft} of ${campaign.totalSlots} slots left`
              : "All slots are filled — new registrations join the waitlist"}
          </p>
        )}
      </header>

      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        {error && (
          <div className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-relaxed text-red-700">
            {error}
          </div>
        )}
        {info && step === "otp" && (
          <div className="mb-5 rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-sm leading-relaxed text-teal-800">
            {info}
          </div>
        )}

        {step === "form" && (
          <form onSubmit={handleSubmit(onSubmitForm)} noValidate>
            <div className="mb-4">
              <label htmlFor="name" className={labelClass}>Full name</label>
              <input id="name" className={inputClass} placeholder="Your full name" autoComplete="name" {...register("name")} />
              {errors.name && <p className={errorClass}>{errors.name.message}</p>}
            </div>
            <div className="mb-4">
              <label htmlFor="phone" className={labelClass}>Mobile number</label>
              <input
                id="phone"
                className={inputClass}
                placeholder="01XXXXXXXXX"
                inputMode="tel"
                autoComplete="tel"
                {...register("phone")}
              />
              {errors.phone && <p className={errorClass}>{errors.phone.message}</p>}
              <p className="mt-1 text-xs text-slate-500">An OTP will be sent to this number for verification.</p>
            </div>
            <div className="mb-5">
              <label htmlFor="address" className={labelClass}>Address</label>
              <textarea
                id="address"
                className={inputClass}
                rows={2}
                placeholder="House/holding, road, area, district"
                autoComplete="street-address"
                {...register("address")}
              />
              {errors.address && <p className={errorClass}>{errors.address.message}</p>}
            </div>

            {turnstileSiteKey && (
              <div className="mb-5 flex justify-center">
                <Turnstile siteKey={turnstileSiteKey} onSuccess={setTurnstileToken} onExpire={() => setTurnstileToken(undefined)} />
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-6 py-3.5 text-base font-bold text-white transition hover:bg-teal-800 disabled:opacity-60"
            >
              {submitting ? <Loader2 className="h-5 w-5 animate-spin" /> : <Smartphone className="h-5 w-5" />}
              {submitting ? "Sending OTP..." : "Register and get OTP"}
            </button>
            <p className="mt-4 flex items-start gap-2 text-xs leading-relaxed text-slate-500">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />
              Your mobile number and device are checked to prevent duplicate registrations. The same number or device cannot register twice.
            </p>
          </form>
        )}

        {step === "otp" && (
          <div>
            <h2 className="text-center text-xl font-bold text-slate-900">Enter the OTP</h2>
            <p className="mt-2 mb-6 text-center text-sm leading-relaxed text-slate-600">
              We sent a 6-digit code to <span className="font-semibold text-slate-900">{phone}</span>. It expires in 5 minutes.
            </p>
            <OtpInput value={otp} onChange={setOtp} disabled={submitting} />
            <button
              type="button"
              onClick={onVerifyOtp}
              disabled={submitting || otp.length !== 6}
              className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-6 py-3.5 text-base font-bold text-white transition hover:bg-teal-800 disabled:opacity-60"
            >
              {submitting && <Loader2 className="h-5 w-5 animate-spin" />}
              {submitting ? "Verifying..." : "Verify and complete registration"}
            </button>
            <div className="mt-4 text-center text-sm text-slate-600">
              Did not get the code?{" "}
              {resendIn > 0 ? (
                <span className="font-semibold text-slate-500">Resend in {resendIn}s</span>
              ) : (
                <button type="button" onClick={onResend} disabled={submitting} className="font-bold text-teal-700 hover:underline disabled:opacity-60">
                  Resend OTP
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => { setStep("form"); setError(""); setInfo(""); }}
              className="mt-3 w-full text-center text-sm text-slate-500 hover:underline"
            >
              Use a different number
            </button>
          </div>
        )}

        {(step === "done" || step === "already") && (
          <div className="text-center">
            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-teal-50 text-teal-700">
              <BadgeCheck className="h-9 w-9" />
            </div>
            <h2 className="text-2xl font-extrabold text-slate-900">
              {step === "done" ? "Registration successful" : "Already Registered"}
            </h2>
            <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-slate-600">
              {saved?.status === "waitlisted"
                ? "All slots are currently filled, so you are on the waitlist. We will contact you if a slot opens."
                : step === "done"
                  ? "Your registration is confirmed. Please keep your code safe — you will need it with your mobile number to receive the product."
                  : "This device has already been registered. One person and one device can register only once."}
            </p>
            {saved?.code && (
              <div className="mx-auto mt-6 max-w-xs rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 px-6 py-4">
                <p className="text-xs font-bold tracking-widest text-slate-500 uppercase">Your registration code</p>
                <p className="mt-1 text-2xl font-extrabold tracking-wider text-slate-900">{saved.code}</p>
                {saved.phone && <p className="mt-1 text-sm text-slate-500">{saved.phone}</p>}
              </div>
            )}
            <p className="mt-5 text-xs leading-relaxed text-slate-500">
              Take a screenshot of this code. The code can be used only once, together with your registered mobile number.
            </p>
          </div>
        )}
      </section>

      <footer className="mt-8 text-center text-xs text-slate-400">
        {BRAND_NAME} Giveaway — registration is free. Never pay anyone for registration.
      </footer>
    </main>
  );
}
