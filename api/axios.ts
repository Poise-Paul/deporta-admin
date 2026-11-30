import { store } from "@/lib/store";
import {
  endSession,
  isAccessDeniedMessage,
  isSessionRevokedMessage,
  isTokenExpired,
  sessionEndReasonFor,
} from "@/lib/session";
import axios, { type AxiosError } from "axios";

declare module "axios" {
  interface AxiosRequestConfig {
    // Set on the session check itself so its failure doesn't trigger another.
    skipSessionCheck?: boolean;
  }
}

// production-url - https://deporta.onrender.com/
// test-url - https://deporta-development.onrender.com

// test - pro - https://7ae75e4c4a22.ngrok-free.app
export const api = axios.create({
  baseURL: "https://deporta-development.onrender.com", // Use your actual production URL
  timeout: 15000, // Increased to 15s because Render cold starts are slow
  headers: {
    "Content-Type": "application/json",
    "ngrok-skip-browser-warning": true,
  },
});

// Interceptor to inject the Bearer token automatically
api.interceptors.request.use(async (config) => {
  const state = store.getState();
  const token = state.auth.token;

  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// --- Signed-out detection -------------------------------------------------
// When the saved token stops working (usually it has expired) every request
// fails with 400 "You don't have access to this route" and the pages used to
// break. Detect that here, sign the admin out and send them to the login page.

const errorMessage = (error: AxiosError) =>
  (error.response?.data as { error?: { message?: string } } | undefined)
    ?.error?.message;

const isAuthRejection = (error: AxiosError) => {
  const status = error.response?.status;
  if (status === 401) return true;
  return (
    (status === 400 || status === 403) &&
    isAccessDeniedMessage(errorMessage(error))
  );
};

// The same answer can mean "your role can't use this route", so confirm with
// the admin's own profile (which every signed-in admin can read) before
// signing out. One check at a time, and none again for a minute once the
// session has been confirmed good.
const SESSION_OK_FOR_MS = 60_000;
let sessionCheck: Promise<void> | null = null;
let sessionOkAt = 0;

const confirmSession = () => {
  if (sessionCheck || Date.now() - sessionOkAt < SESSION_OK_FOR_MS) return;
  sessionCheck = api
    .get("/api/users/get", { skipSessionCheck: true })
    .then(() => {
      sessionOkAt = Date.now();
    })
    .catch((err) => {
      if (axios.isAxiosError(err) && isAuthRejection(err)) {
        // "Session has ended" (revoked) or expired/invalid.
        endSession(sessionEndReasonFor(errorMessage(err)));
      }
    })
    .finally(() => {
      sessionCheck = null;
    });
};

api.interceptors.response.use(undefined, (error) => {
  const token = store.getState().auth.token;
  if (
    axios.isAxiosError(error) &&
    token &&
    !error.config?.skipSessionCheck &&
    isAuthRejection(error)
  ) {
    if (isTokenExpired(token)) endSession("expired");
    // Revoked (signed out from this or another device): no need to confirm.
    else if (isSessionRevokedMessage(errorMessage(error))) endSession("ended");
    else confirmSession();
  }
  return Promise.reject(error);
});
