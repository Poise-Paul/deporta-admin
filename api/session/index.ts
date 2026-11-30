import { useMutation, useQuery } from "@tanstack/react-query";
import { api } from "../axios";
import { endSession } from "@/lib/session";
import type { ActiveSessionsResponse, Response } from "@/types";

// Every device the signed-in admin is currently signed in on.
export const getActiveSessions = async (): Promise<ActiveSessionsResponse> => {
  const res = await api.get("/api/users/session/get");
  return res.data;
};

export const useActiveSessions = () =>
  useQuery({
    queryKey: ["activeSessions"],
    queryFn: getActiveSessions,
    retry: false,
  });

// Sign out of this device: revoke the session on the server, then clear it
// here and go to the login page. If the server can't be reached the admin is
// still signed out locally; the token just stays valid until it expires.
export const signOutThisDevice = async () => {
  try {
    await api.post("/api/users/session/logout", undefined, {
      skipSessionCheck: true,
      // Don't keep the admin waiting on a slow (cold-starting) server.
      timeout: 5000,
    });
  } catch {
    // Signed out locally below either way.
  }
  await endSession("signed_out");
};

// Revoke every session, this device's included, so this device is signed
// out too once it succeeds. If this session had already ended, the usual
// signed-out handling (api/axios.ts) takes the admin to the login page.
export const useSignOutAllDevices = () =>
  useMutation({
    mutationFn: async (): Promise<Response> => {
      const res = await api.post("/api/users/session/logout/all");
      return res.data;
    },
    onSuccess: () => endSession("signed_out_all"),
  });
