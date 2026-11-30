"use client";

import { useState } from "react";
import { formatDistanceToNow, format } from "date-fns";
import { toast } from "sonner";
import { Laptop, Loader2, LogOut, Monitor, Smartphone } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { apiErrorMessage } from "@/api/onboarding";
import {
  signOutThisDevice,
  useActiveSessions,
  useSignOutAllDevices,
} from "@/api/session";
import { useAppSelector } from "@/lib/store/hooks";
import { isSessionRevokedMessage, tokenClaimValues } from "@/lib/session";
import type { UserSession } from "@/types";

// "Chrome on macOS" from a user-agent string; good enough for a device list.
const describeDevice = (userAgent: string) => {
  const ua = userAgent.trim();
  if (!ua) return { name: "Unknown device", mobile: false };

  const browser =
    (/Edg\//.test(ua) && "Edge") ||
    (/OPR\/|Opera/.test(ua) && "Opera") ||
    (/Firefox\//.test(ua) && "Firefox") ||
    (/Chrome\/|CriOS\//.test(ua) && "Chrome") ||
    (/Safari\//.test(ua) && "Safari") ||
    (/okhttp|Dart|Expo|CFNetwork/i.test(ua) && "Deporta app") ||
    null;
  const os =
    (/iPhone|iPad|iPod/.test(ua) && "iOS") ||
    (/Android/.test(ua) && "Android") ||
    (/Mac OS X|Macintosh/.test(ua) && "macOS") ||
    (/Windows/.test(ua) && "Windows") ||
    (/Linux/.test(ua) && "Linux") ||
    null;
  const mobile = /Mobile|iPhone|Android/.test(ua);

  const name =
    browser && os ? `${browser} on ${os}` : browser || os || ua.slice(0, 60);
  return { name, mobile };
};

const timeAgo = (iso: string) => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? "—"
    : formatDistanceToNow(date, { addSuffix: true });
};

const formatDate = (iso: string) => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "—" : format(date, "d MMM yyyy, HH:mm");
};

// The devices the admin is signed in on, with sign out of this device and
// sign out of all devices. The server has no endpoint to sign out a single
// other device, so other devices are listed only.
export function ActiveSessions() {
  const token = useAppSelector((state) => state.auth.token);
  const { data, isLoading, isError, error, refetch, isFetching } =
    useActiveSessions();
  const signOutAll = useSignOutAllDevices();
  const [signingOut, setSigningOut] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const sessions = [...(data?.sessions ?? [])].sort(
    (a, b) =>
      new Date(b.lastUsedAt).getTime() - new Date(a.lastUsedAt).getTime(),
  );
  // Which row is this browser, if the token says which session it belongs to.
  const claims = tokenClaimValues(token);
  const isCurrent = (s: UserSession) => claims.has(s._id);

  const handleSignOutHere = () => {
    setSigningOut(true);
    signOutThisDevice();
  };

  const handleSignOutAll = () =>
    signOutAll.mutate(undefined, {
      onError: (err) => {
        const message = apiErrorMessage(
          err,
          "Couldn't sign out of all devices. Try again.",
        );
        // Already signed out: the app is on its way to the login page.
        if (isSessionRevokedMessage(message)) return;
        setConfirmOpen(false);
        toast.error(message);
      },
    });

  return (
    <Card className="bg-card border border-border">
      <CardHeader>
        <div className="flex items-start justify-between gap-4">
          <div>
            <CardTitle>Signed-in devices</CardTitle>
            <CardDescription>
              Where your account is signed in right now
            </CardDescription>
          </div>
          <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
            <AlertDialogTrigger asChild>
              <Button
                variant="outline"
                className="text-destructive hover:text-destructive"
                disabled={isLoading || isError || sessions.length === 0}
              >
                <LogOut className="h-4 w-4" />
                Sign out of all devices
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Sign out of all devices?</AlertDialogTitle>
                <AlertDialogDescription>
                  You&apos;ll be signed out everywhere your account is signed
                  in, including this browser. You&apos;ll need your password
                  and an emailed code to sign in again.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel disabled={signOutAll.isPending}>
                  Cancel
                </AlertDialogCancel>
                <AlertDialogAction
                  className="bg-destructive text-white hover:bg-destructive/90"
                  disabled={signOutAll.isPending}
                  onClick={(e) => {
                    // Keep the dialog open while the request runs.
                    e.preventDefault();
                    handleSignOutAll();
                  }}
                >
                  {signOutAll.isPending ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Signing out...
                    </>
                  ) : (
                    "Sign out everywhere"
                  )}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </CardHeader>

      <CardContent>
        {isLoading ? (
          <div className="space-y-3">
            {[0, 1].map((i) => (
              <Skeleton key={i} className="h-16 w-full" />
            ))}
          </div>
        ) : isError ? (
          <div className="flex items-center justify-between gap-4 rounded-md border border-border p-4 text-sm">
            <span className="text-muted-foreground">
              {apiErrorMessage(error, "Couldn't load your devices.")}
            </span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => refetch()}
              disabled={isFetching}
            >
              {isFetching && <Loader2 className="h-4 w-4 animate-spin" />}
              Try again
            </Button>
          </div>
        ) : sessions.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No signed-in devices found.
          </p>
        ) : (
          <ul className="divide-y divide-border rounded-md border border-border">
            {sessions.map((session) => {
              const device = describeDevice(session.userAgent);
              const current = isCurrent(session);
              const Icon = !session.userAgent
                ? Monitor
                : device.mobile
                  ? Smartphone
                  : Laptop;
              return (
                <li
                  key={session._id}
                  className="flex items-center gap-4 p-4"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
                    <Icon className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="truncate font-medium" title={session.userAgent}>
                        {device.name}
                      </p>
                      {current && <Badge variant="secondary">This device</Badge>}
                    </div>
                    <p className="text-sm text-muted-foreground">
                      {[
                        session.ip || null,
                        `Active ${timeAgo(session.lastUsedAt)}`,
                        `Signed in ${formatDate(session.createdAt)}`,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                  {current && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={handleSignOutHere}
                      disabled={signingOut}
                    >
                      {signingOut ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <LogOut className="h-4 w-4" />
                      )}
                      Sign out
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
