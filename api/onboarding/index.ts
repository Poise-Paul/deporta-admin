import { useMutation } from "@tanstack/react-query";
import { api } from "../axios";
import {
  AdminSignInResponse,
  ErrorrResponse,
  LoginPayload,
  LoginResponse,
  NewPasswordPayload,
  Response,
  VerifyAdminOtpPayload,
} from "@/types";
import { toast } from "react-hot-toast";
import axios from "axios";

// The server's error message, or a fallback when there is none (e.g. the
// request timed out).
export const apiErrorMessage = (error: unknown, fallback: string) => {
  if (axios.isAxiosError(error)) {
    const err = error.response?.data as ErrorrResponse | undefined;
    return err?.error?.message || fallback;
  }
  return fallback;
};

// What sign-in answers (HTTP 400) for an account whose email isn't verified
// yet: "Kindly verify your email to continue, A verification code has been
// sent to <email>". The code is already on its way when this comes back.
export const isEmailUnverifiedMessage = (message: unknown) =>
  typeof message === "string" && /verify your email/i.test(message);

// Step 1 of admin sign-in: checks the email and password and emails a
// 6-digit code. Returns the temp_token the code is verified against.
export const useLoginUser = () => {
  return useMutation({
    mutationFn: async (data: LoginPayload): Promise<AdminSignInResponse> => {
      const res = await api.post("/api/users/admin/sign-in", {
        email: data.email,
        password: data.password,
      });
      return res.data;
    },
    onSuccess: (data) => {
      toast.success(`${data.message}`);
    },
    onError: (error) => {
      const message = apiErrorMessage(error, "Couldn't sign in. Please try again.");
      // The login form shows the email verification screen instead.
      if (isEmailUnverifiedMessage(message)) return;
      toast.error(message);
    },
  });
};

// Verifies a new admin's email with the code the server emailed when they
// first tried to sign in. Errors are shown on the code screen.
export const useVerifyEmail = () =>
  useMutation({
    mutationFn: async (data: { email: string; otp: string }): Promise<Response> => {
      const res = await api.patch("/api/users/email/verify", data);
      return res.data;
    },
  });

// Emails a new email verification code.
export const useResendEmailVerification = () =>
  useMutation({
    mutationFn: async (email: string): Promise<Response> => {
      const res = await api.patch("/api/users/email/verification/request", {
        email,
      });
      return res.data;
    },
  });

// Step 2 of admin sign-in: exchanges the emailed code (with the temp_token
// from step 1) for the real token and refresh token. Errors (wrong or expired
// code) are shown on the code screen, not as a toast.
export const useVerifyAdminOtp = () => {
  return useMutation({
    mutationFn: async (data: VerifyAdminOtpPayload): Promise<LoginResponse> => {
      const res = await api.post("/api/users/admin/sign-in/verify", {
        temp_token: data.temp_token,
        otp: data.otp,
      });
      return res.data;
    },
  });
};

export const useChangePassword = () => {
  return useMutation({
    mutationFn: async (data: NewPasswordPayload) => {
      const res = await api.patch("/api/users/edit-password", {
        otp: data.otp,
        email: data.email,
        password: data.password,
        confirm_password: data.confirm_password,
      });
      return res.data;
    },
    onSuccess: (data: Response) => {
      toast.success(`${data.message}`);
      return data;
    },
    onError: (error, variables) => {
      if (axios.isAxiosError(error)) {
        const err = error.response?.data as ErrorrResponse;

        toast.error(`${err?.error.message}`);
      } else {
        console.error("❌ Unexpected error:", error);
      }
    },
  });
};
