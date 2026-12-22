import { useRef } from "react";

interface Props {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}

/** 6-box OTP input with auto-advance and paste support. */
export default function OtpInput({ value, onChange, disabled }: Props) {
  const inputs = useRef<Array<HTMLInputElement | null>>([]);
  const digits = value.padEnd(6, " ").slice(0, 6).split("");

  const setDigit = (index: number, digit: string) => {
    const next = digits.map((d, i) => (i === index ? digit : d)).join("").replace(/ /g, "");
    onChange(next.slice(0, 6));
  };

  return (
    <div className="flex justify-center gap-2 sm:gap-2.5">
      {digits.map((digit, i) => (
        <input
          key={i}
          ref={(el) => {
            inputs.current[i] = el;
          }}
          type="text"
          inputMode="numeric"
          autoComplete={i === 0 ? "one-time-code" : "off"}
          maxLength={1}
          disabled={disabled}
          value={digit.trim()}
          onChange={(e) => {
            const v = e.target.value.replace(/\D/g, "");
            if (!v) {
              setDigit(i, "");
              return;
            }
            setDigit(i, v[v.length - 1]);
            if (i < 5) inputs.current[i + 1]?.focus();
          }}
          onKeyDown={(e) => {
            if (e.key === "Backspace" && !digits[i].trim() && i > 0) {
              inputs.current[i - 1]?.focus();
            }
          }}
          onPaste={(e) => {
            e.preventDefault();
            const text = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
            if (text) onChange(text);
          }}
          className="h-[62px] w-12 rounded-[14px] border-[1.5px] border-warm-border bg-white text-center text-2xl font-extrabold text-ink caret-brand outline-none transition focus:border-brand focus:ring-4 focus:ring-brand/10 disabled:opacity-50 sm:h-[68px] sm:w-14"
          aria-label={`OTP digit ${i + 1}`}
        />
      ))}
    </div>
  );
}
