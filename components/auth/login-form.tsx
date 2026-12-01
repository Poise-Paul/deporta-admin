"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "react-hot-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  InputOTP,
  InputOTPGroup,
  InputOTPSlot,
} from "@/components/ui/input-otp";
import { useAppDispatch } from "@/lib/store/hooks";
import { login } from "@/lib/store/slices/auth-slice";
import { ArrowLeft, Clock, Loader2, LogOut, MailCheck } from "lucide-react";
import { safeNextPath } from "@/lib/session";
import {
  apiErrorMessage,
  isEmailUnverifiedMessage,
  useLoginUser,
  useResendEmailVerification,
  useVerifyAdminOtp,
  useVerifyEmail,
} from "@/api/onboarding";
import { PasswordInput } from "../ui/password-input";
import type { LoginPayload } from "@/types";

const loginSchema = z.object({
  email: z.string().email("Please enter a valid email address"),
  password: z.string().min(6, "Password must be at least 6 characters"),
});

type LoginFormData = z.infer<typeof loginSchema>;

const OTP_LENGTH = 6;
// Wait this long before the code can be sent again.
const RESEND_COOLDOWN_S = 30;

// How long a JWT is valid for (exp − iat, in ms), or null if it can't be
// read. Using the lifetime rather than `exp` itself keeps the countdown right
// even when this computer's clock is off. Display only; the server decides.
const jwtLifetimeMs = (token: string): number | null => {
  try {
    const part = token.split(".")[1];
    const { iat, exp } = JSON.parse(
      atob(part.replace(/-/g, "+").replace(/_/g, "/")),
    );
    return typeof iat === "number" && typeof exp === "number" && exp > iat
      ? (exp - iat) * 1000
      : null;
  } catch {
    return null;
  }
};

// The note shown above the form, by the ?reason= the app was sent here with.
const SIGN_IN_NOTICES: Record<string, { text: string; warn: boolean }> = {
  expired: {
    text: "Your session has expired. Please sign in again to continue.",
    warn: true,
  },
  ended: {
    text: "You were signed out, possibly from another device. Please sign in again to continue.",
    warn: true,
  },
  signed_out_all: {
    text: "You've been signed out of all devices.",
    warn: false,
  },
};

const formatSeconds = (s: number) =>
  `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

// Admin sign-in in two steps: email + password, then the 6-digit code the
// server emails (verified against the temp_token from step one). A new admin
// whose email isn't verified yet verifies it first, with a code the server
// emails when they try to sign in; then sign-in carries on as usual.
export function LoginForm() {
  const router = useRouter();
  const dispatch = useAppDispatch();
  const loginUser = useLoginUser();
  const verifyOtp = useVerifyAdminOtp();
  const verifyEmail = useVerifyEmail();
  const resendEmailCode = useResendEmailVerification();

  // Set while a new admin verifies their email (the address to verify).
  const [emailToVerify, setEmailToVerify] = useState<string | null>(null);

  // Set once the password is accepted and a code has been emailed.
  const [tempToken, setTempToken] = useState<string | null>(null);
  // Bumped for every code sent, so the code screen starts fresh on resend
  // even if the server hands back an identical temp_token.
  const [codeVersion, setCodeVersion] = useState(0);
  // Kept in memory only, so "Resend code" can repeat step one.
  const credentialsRef = useRef<LoginPayload | null>(null);

  // Sent here because the session stopped working or was signed out
  // (?reason=expired|ended|signed_out_all), and/or from a page to return to
  // after signing in (?next=/trips/123). Read from the URL directly so the
  // page needs no Suspense boundary.
  const [notice, setNotice] = useState<(typeof SIGN_IN_NOTICES)[string] | null>(
    null,
  );
  const [nextPath, setNextPath] = useState<string | null>(null);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setNotice(SIGN_IN_NOTICES[params.get("reason") ?? ""] ?? null);
    setNextPath(safeNextPath(params.get("next")));
  }, []);

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm<LoginFormData>({
    resolver: zodResolver(loginSchema),
  });
  const { email, password } = watch();
  const canSubmit = !!email && !!password && !loginUser.isPending;

  const signIn = (credentials: LoginPayload) => {
    credentialsRef.current = credentials;
    loginUser.mutate(credentials, {
      onSuccess: (res) => {
        setEmailToVerify(null);
        setTempToken(res.temp_token);
        setCodeVersion((v) => v + 1);
      },
      onError: (err) => {
        if (isEmailUnverifiedMessage(apiErrorMessage(err, ""))) {
          // The server has emailed a verification code; ask for it.
          setEmailToVerify(credentials.email);
          setCodeVersion((v) => v + 1);
        } else {
          // Shown as a toast; back to the form if we came from verifying.
          setEmailToVerify(null);
        }
      },
    });
  };

  const finishLogin = (token: string, refreshToken: string, message?: string) => {
    dispatch(
      login({
        user: {
          id: "1",
          name: "Deporta Official",
          email: credentialsRef.current?.email ?? "",
          role: "super_admin",
          avatar: "/placeholder-user.jpg",
          refresh_token: refreshToken,
        },
        token,
      }),
    );
    if (message) toast.success(message);
    router.push(nextPath ?? "/dashboard");
  };

  const backToCredentials = () => {
    setTempToken(null);
    setEmailToVerify(null);
    verifyOtp.reset();
    verifyEmail.reset();
  };

  if (emailToVerify && !tempToken) {
    return (
      <OtpStep
        key={`email-${codeVersion}`}
        email={emailToVerify}
        title="Verify your email"
        intro="Your email isn't verified yet. Enter the 6-digit code we sent to"
        submitLabel="Verify email"
        // How long the code lasts isn't known here; the server says if expired.
        lifetimeMs={null}
        // Stays busy while sign-in carries on after the email is verified.
        verifying={verifyEmail.isPending || loginUser.isPending}
        resending={resendEmailCode.isPending}
        onVerify={(otp, onError) =>
          verifyEmail.mutate(
            { email: emailToVerify, otp },
            {
              onSuccess: (res) => {
                toast.success(res?.message || "Email verified");
                // Now sign in properly; this emails the sign-in code.
                if (credentialsRef.current) signIn(credentialsRef.current);
              },
              onError: (err) =>
                onError(
                  apiErrorMessage(err, "Couldn't verify the code. Please try again."),
                ),
            },
          )
        }
        onResend={() => {
          verifyEmail.reset();
          resendEmailCode.mutate(emailToVerify, {
            onSuccess: (res) => {
              toast.success(res?.message || "A new code has been sent to your email.");
              setCodeVersion((v) => v + 1);
            },
            onError: (err) =>
              toast.error(
                apiErrorMessage(err, "Couldn't send a new code. Please try again."),
              ),
          });
        }}
        onBack={backToCredentials}
      />
    );
  }

  if (tempToken) {
    return (
      <OtpStep
        key={codeVersion}
        email={credentialsRef.current?.email ?? ""}
        title="Check your email"
        intro="Enter the 6-digit code we sent to"
        submitLabel="Verify and continue"
        lifetimeMs={jwtLifetimeMs(tempToken)}
        verifying={verifyOtp.isPending}
        resending={loginUser.isPending}
        onVerify={(otp, onError) =>
          verifyOtp.mutate(
            { temp_token: tempToken, otp },
            {
              onSuccess: (res) =>
                finishLogin(res.token, res.refresh_token, res.message),
              onError: (err) =>
                onError(
                  apiErrorMessage(err, "Couldn't verify the code. Please try again."),
                ),
            },
          )
        }
        onResend={() => {
          verifyOtp.reset();
          if (credentialsRef.current) signIn(credentialsRef.current);
        }}
        onBack={backToCredentials}
      />
    );
  }

  return (
    <form
      onSubmit={handleSubmit((data) => signIn(data))}
      className="space-y-6"
    >
      {notice && (
        <div
          role="status"
          className={`flex items-start gap-2 rounded-md border px-3 py-2 text-sm ${
            notice.warn
              ? "border-amber-200 bg-amber-50 text-amber-800"
              : "border-border bg-muted text-foreground"
          }`}
        >
          {notice.warn ? (
            <Clock className="mt-0.5 h-4 w-4 shrink-0" />
          ) : (
            <LogOut className="mt-0.5 h-4 w-4 shrink-0" />
          )}
          <span>{notice.text}</span>
        </div>
      )}
      <div className="space-y-2">
        <Label htmlFor="email" className="sr-only">
          Email
        </Label>
        <Input
          id="email"
          type="email"
          placeholder="Email"
          autoComplete="email"
          className="h-12 border-0 border-b-2 border-border rounded-none px-0 focus-visible:ring-0 focus-visible:border-primary bg-transparent"
          {...register("email")}
        />
        {errors.email && (
          <p className="text-sm text-destructive">{errors.email.message}</p>
        )}
      </div>

      <div className="space-y-2">
        <Label htmlFor="password" className="sr-only">
          Password
        </Label>
        <PasswordInput
          id="password"
          placeholder="Password"
          autoComplete="current-password"
          className="h-12 border-0 border-b-2 border-border rounded-none px-0 focus-visible:ring-0 focus-visible:border-primary bg-transparent"
          {...register("password")}
        />
        {errors.password && (
          <p className="text-sm text-destructive">{errors.password.message}</p>
        )}
      </div>

      <Button
        type="submit"
        className={`w-full h-12 bg-primary ${
          canSubmit ? "" : "opacity-30"
        } hover:bg-primary/90 text-primary-foreground font-semibold`}
        disabled={!canSubmit}
      >
        {loginUser.isPending ? (
          <>
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            Logging in...
          </>
        ) : (
          "Login"
        )}
      </Button>
    </form>
  );
}

function OtpStep({
  email,
  title,
  intro,
  submitLabel,
  lifetimeMs,
  verifying,
  resending,
  onVerify,
  onResend,
  onBack,
}: {
  email: string;
  title: string;
  intro: string;
  submitLabel: string;
  // How long the code is valid for, if known; shows a countdown.
  lifetimeMs: number | null;
  verifying: boolean;
  resending: boolean;
  onVerify: (otp: string, onError: (message: string) => void) => void;
  onResend: () => void;
  onBack: () => void;
}) {
  const [otp, setOtp] = useState("");
  const [error, setError] = useState<string | null>(null);

  // Time left on this code (its lifetime, counted from when it arrived) and
  // on the resend cooldown. The parent remounts this screen for each new
  // code, so both restart then.
  const [now, setNow] = useState(() => Date.now());
  const [sentAt] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const secondsLeft =
    lifetimeMs === null
      ? null
      : Math.max(0, Math.ceil((sentAt + lifetimeMs - now) / 1000));
  // Expired by our countdown, or the server said so ("Verification code has
  // expired. Please sign in again.") — either way only a new code helps.
  const expired = secondsLeft === 0 || /expired/i.test(error ?? "");
  const resendIn = Math.max(
    0,
    RESEND_COOLDOWN_S - Math.floor((now - sentAt) / 1000),
  );

  const submit = (code: string) => {
    if (code.length !== OTP_LENGTH || verifying) return;
    setError(null);
    onVerify(code, (message) => {
      setError(message);
      setOtp("");
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
          <MailCheck className="h-5 w-5" />
        </div>
        <div>
          <h3 className="font-semibold text-foreground">{title}</h3>
          <p className="text-sm text-muted-foreground">
            {intro}{" "}
            <span className="font-medium text-foreground">{email}</span>
          </p>
        </div>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit(otp);
        }}
        className="space-y-4"
      >
        <InputOTP
          maxLength={OTP_LENGTH}
          value={otp}
          onChange={(value) => {
            setOtp(value.replace(/\D/g, ""));
            if (error) setError(null);
          }}
          // Submit as soon as the last digit is typed or a code is pasted.
          onComplete={submit}
          inputMode="numeric"
          pattern="^[0-9]*$"
          autoComplete="one-time-code"
          autoFocus
          disabled={verifying || expired}
          containerClassName="justify-center"
          aria-invalid={!!error}
        >
          <InputOTPGroup>
            {Array.from({ length: OTP_LENGTH }, (_, i) => (
              <InputOTPSlot
                key={i}
                index={i}
                aria-invalid={!!error}
                className="h-12 w-12 text-lg"
              />
            ))}
          </InputOTPGroup>
        </InputOTP>

        {error && (
          <p role="alert" className="text-center text-sm text-destructive">
            {error}
          </p>
        )}
        {!error && expired && (
          <p role="alert" className="text-center text-sm text-destructive">
            This code has expired. Send a new one to continue.
          </p>
        )}
        {!error && !expired && secondsLeft !== null && (
          <p className="text-center text-sm text-muted-foreground">
            Code expires in {formatSeconds(secondsLeft)}
          </p>
        )}

        <Button
          type="submit"
          className="w-full h-12 bg-primary hover:bg-primary/90 text-primary-foreground font-semibold"
          disabled={otp.length !== OTP_LENGTH || verifying || expired}
        >
          {verifying ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Verifying...
            </>
          ) : (
            submitLabel
          )}
        </Button>
      </form>

      <div className="flex items-center justify-between text-sm">
        <button
          type="button"
          onClick={onBack}
          className="flex items-center gap-1 text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" />
          Use a different account
        </button>
        <button
          type="button"
          onClick={onResend}
          disabled={resending || (resendIn > 0 && !expired)}
          className="font-medium text-primary hover:underline disabled:cursor-not-allowed disabled:text-muted-foreground disabled:no-underline"
        >
          {resending
            ? "Sending..."
            : resendIn > 0 && !expired
              ? `Resend code in ${resendIn}s`
              : "Resend code"}
        </button>
      </div>
    </div>
  );
}
