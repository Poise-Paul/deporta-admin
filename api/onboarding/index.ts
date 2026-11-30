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
      toast.error(apiErrorMessage(error, "Couldn't sign in. Please try again."));
    },
  });
};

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
