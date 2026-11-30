import { store, persistor } from "@/lib/store";
import { logout } from "@/lib/store/slices/auth-slice";

// What the backend answers (HTTP 400, not 401) when the token is unusable:
// "You don't have access to this route" with no token, or the JWT library's
// own error passed through — "jwt expired", "invalid signature",
// "jwt malformed", "invalid token", and the like — or "Session has ended.
// Please sign in again." once the session was revoked (signed out on this or
// another device). The first may also mean the admin's role can't use that
// route, so none of these alone proves the session is gone; the caller
// confirms first.
const SESSION_REVOKED = /session has ended/i;

const AUTH_REJECTED = [
  /don.t have access to this route/i,
  SESSION_REVOKED,
  /^jwt (expired|malformed|must be provided|not active|signature is required)/i,
  /^jwt (audience|issuer|id|subject) invalid/i,
  /^invalid (signature|token|algorithm)/i,
];

export const isAccessDeniedMessage = (message: unknown) =>
  typeof message === "string" &&
  AUTH_REJECTED.some((pattern) => pattern.test(message.trim()));

// "Session has ended": the session was revoked, so it's gone for certain.
export const isSessionRevokedMessage = (message: unknown) =>
  typeof message === "string" && SESSION_REVOKED.test(message);

// Why the session stopped working, for the notice on the login page.
export const sessionEndReasonFor = (message: unknown): SessionEndReason =>
  isSessionRevokedMessage(message)
    ? "ended"
    : "expired";

const jwtPayload = (token: string): Record<string, unknown> | null => {
  try {
    const part = token.split(".")[1];
    return JSON.parse(atob(part.replace(/-/g, "+").replace(/_/g, "/")));
  } catch {
    return null;
  }
};

// True when the token is a JWT whose `exp` has passed. A token that can't be
// read counts as not expired; the server will reject it if it's bad.
export const isTokenExpired = (token: string | null | undefined) => {
  const exp = token ? jwtPayload(token)?.exp : undefined;
  return typeof exp === "number" && exp * 1000 <= Date.now();
};

// The values in the token, so a listed session whose id the token carries
// (as `sid`, `session_id`, …) can be marked as this device. Empty when the
// token doesn't carry one.
export const tokenClaimValues = (token: string | null | undefined) =>
  new Set(
    Object.values((token && jwtPayload(token)) || {}).filter(
      (v): v is string => typeof v === "string",
    ),
  );

// Where to come back to after signing in again. Only same-site paths.
export const safeNextPath = (next: string | null | undefined) =>
  next && next.startsWith("/") && !next.startsWith("//") && next !== "/login"
    ? next
    : null;

// expired / ended: the session stopped working (ended = revoked, e.g. from
// another device). signed_out / signed_out_all: the admin chose to sign out.
export type SessionEndReason =
  | "expired"
  | "ended"
  | "signed_out"
  | "signed_out_all";

let ending = false;

// True while endSession is signing out and redirecting; other redirects
// (e.g. the dashboard layout's) must wait so they don't cancel it.
export const isEndingSession = () => ending;

// Sign out here, then reload on the login page. When the session stopped
// working on its own, the login page explains why and links back to where
// the admin was. The full reload also clears cached data and the socket
// opened with the old token.
export async function endSession(reason: SessionEndReason = "expired") {
  if (ending || typeof window === "undefined") return;
  ending = true;
  store.dispatch(logout());
  // Write the signed-out state to storage before the page unloads.
  await persistor.flush().catch(() => {});
  const params = new URLSearchParams();
  if (reason !== "signed_out") params.set("reason", reason);
  if (reason === "expired" || reason === "ended") {
    const next = safeNextPath(window.location.pathname + window.location.search);
    if (next) params.set("next", next);
  }
  const query = params.toString();
  window.location.replace(query ? `/login?${query}` : "/login");
}
