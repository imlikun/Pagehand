import type { RequestHelpParams } from "@/transport/types";

// A namespaced request-help target keeps the existing CLI and daemon compatible.
// It is consumed before generic selector resolution and never treated as CSS.
export const LOGIN_TARGET = "pagehand:login:v1";
export const LOGIN_STEP = "bsk-login-step";
export const LOGIN_CANCEL = "bsk-login-cancel";
export const LOGIN_FRAME_STEP = "pagehand-login-frame-step";

export interface LoginRoute {
  origin: string;
  path: string;
}

export interface LoginPlan {
  login: LoginRoute;
  goal: LoginRoute;
  marker: string;
}

export function aliyunLoginFrame(plan: LoginPlan): LoginRoute | undefined {
  if (
    plan.login.origin === "https://account.aliyun.com" &&
    plan.login.path === "/login/login.htm"
  ) {
    return { origin: "https://passport.aliyun.com", path: "/havanaone/login/login.htm" };
  }
}

export function matchesLoginRoute(url: string, route: LoginRoute): boolean {
  try {
    const { origin, pathname } = new URL(url);
    return origin === route.origin && pathname === route.path;
  } catch {
    return false;
  }
}

export interface LoginPoint {
  x: number;
  y: number;
}

export type LoginMessage =
  | { type: typeof LOGIN_STEP; id: string; action: "clear" }
  | {
      type: typeof LOGIN_STEP;
      id: string;
      action: "inspect" | "prepare" | "watch" | "point";
      plan: LoginPlan;
      framePoint?: LoginPoint;
    };

export interface LoginFrameMessage {
  type: typeof LOGIN_FRAME_STEP;
  action: "prepare" | "point";
  plan: LoginPlan;
}

export type LoginReply = LoginState | LoginPoint;

export type LoginState =
  | "login"
  | "framed"
  | "pending"
  | "outside"
  | "ambiguous"
  | "blocked"
  | "cancelled"
  | "ready"
  | "busy"
  | "cleared";

export function isLoginRequest(params?: RequestHelpParams): boolean {
  return (
    Array.isArray(params?.targets) &&
    params.targets.some(
      (t) => typeof t?.selector === "string" && t.selector.startsWith("pagehand:login:"),
    )
  );
}

function publicRoute(raw: string): LoginRoute | null {
  // Public paths only. No userinfo, wildcards, query, fragment, encoding or dot segments.
  if (raw.length > 320 || !/^https?:\/\/[a-z0-9.-]+(?::[0-9]+)?(?:\/[a-zA-Z0-9._~-]*)*$/.test(raw))
    return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" && !["127.0.0.1", "localhost"].includes(url.hostname))
      return null;
    if (url.hostname.endsWith(".") || url.hostname.includes("..")) return null;
    if (raw !== url.origin && raw !== url.origin + url.pathname) return null;
    return { origin: url.origin, path: url.pathname };
  } catch {
    return null;
  }
}

export function parseLoginPlan(params: RequestHelpParams): LoginPlan | null {
  const [target] = params.targets ?? [];
  if (
    !Number.isSafeInteger(params.tab_id) ||
    !params.tab_id ||
    params.tab_id < 1 ||
    params.targets?.length !== 1 ||
    target?.ref ||
    !target?.selector ||
    params.completion_criteria ||
    !Number.isSafeInteger(params.timeout_ms) ||
    !params.timeout_ms ||
    params.timeout_ms < 5000 ||
    params.timeout_ms > 600000
  )
    return null;
  const parts = target.selector.split("|");
  if (parts.length !== 4 || parts[0] !== LOGIN_TARGET) return null;
  const login = publicRoute(parts[1]);
  const goal = publicRoute(parts[2]);
  const marker = parts[3];
  if (!login || !goal || !/^(?:#|\.|testid:)[a-zA-Z][a-zA-Z0-9_-]{0,79}$/.test(marker)) return null;
  return {
    login,
    goal,
    marker: marker.startsWith("testid:") ? '[data-testid="' + marker.slice(7) + '"]' : marker,
  };
}
