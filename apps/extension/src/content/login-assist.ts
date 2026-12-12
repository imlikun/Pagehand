import {
  LOGIN_CANCEL,
  LOGIN_STEP,
  type LoginMessage,
  type LoginPlan,
  type LoginState,
} from "@/lib/login-assist";
import type { OverlayController } from "./overlay-controller";

// All tests run in the top-frame content script's isolated world. Neither the
// document nor the input crosses the message boundary. No form data is read.
const ACCOUNT = [
  '[autocomplete~="username" i]',
  '[type="email" i]',
  '[type="tel" i]',
  '[name="account" i]',
  '[name="user" i]',
  '[name="username" i]',
  '[name="email" i]',
  '[name="login" i]',
  '[name="loginId" i]',
  '[name="loginName" i]',
  '[name="phone" i]',
  '[name="mobile" i]',
  '[id="username" i]',
  '[id="account" i]',
  '[id="loginId" i]',
  '[id="email" i]',
  '[id="loginName" i]',
  '[placeholder*="账号"]',
  '[placeholder*="帐号"]',
  '[placeholder*="用户名"]',
  '[placeholder*="邮箱"]',
  '[placeholder*="手机号"]',
  '[aria-label*="账号"]',
  '[placeholder*="email" i]',
  '[placeholder*="username" i]',
  '[autocomplete~="email" i]',
  '[aria-label*="username" i]',
  '[aria-label*="email" i]',
  '[aria-label*="用户名"]',
  '[aria-label*="邮箱"]',
].join(",");
const CHALLENGE = [
  '[autocomplete~="one-time-code" i]',
  '[autocomplete~="new-password" i]',
  '[name*="otp" i]',
  '[name*="captcha" i]',
  '[name*="code" i]',
  '[id*="captcha" i]',
  '[id*="otp" i]',
  '[placeholder*="验证码"]',
  '[aria-label*="验证码"]',
].join(",");

function visible(el: Element): boolean {
  if (el.closest('[hidden],[inert],[aria-hidden="true"]')) return false;
  if (
    !el.checkVisibility({
      opacityProperty: true,
      visibilityProperty: true,
      contentVisibilityAuto: true,
    })
  )
    return false;
  const box = el.getBoundingClientRect();
  return box.width > 1 && box.height > 1;
}

function editable(input: HTMLInputElement): boolean {
  return (
    !input.matches(':disabled,[readonly],[aria-disabled="true"],[aria-readonly="true"]') &&
    getComputedStyle(input).pointerEvents !== "none"
  );
}

interface Probe {
  state: LoginState;
  input?: HTMLInputElement;
}

export function inspectLogin(plan: LoginPlan): Probe {
  const { origin, pathname } = window.location;
  if (window !== window.top || (origin !== plan.login.origin && origin !== plan.goal.origin))
    return { state: "outside" };
  const atLogin = origin === plan.login.origin && pathname === plan.login.path;
  const atGoal = origin === plan.goal.origin && pathname === plan.goal.path;
  if (!atLogin && !atGoal) return { state: "pending" };
  const inputs = Array.from(document.querySelectorAll("input")).filter(visible);
  const passwords = inputs.filter(
    (el) => el.type === "password" || el.matches('[autocomplete~="current-password" i]'),
  );
  const candidates = inputs.filter(
    (el) =>
      ["text", "email", "tel"].includes(el.type) &&
      !el.matches(CHALLENGE) &&
      !el.matches('[autocomplete~="current-password" i]') &&
      (el.matches('[autocomplete~="username" i]') ||
        (el.matches(ACCOUNT) && passwords.some((pw) => pw.form === el.form))),
  );
  const challenge =
    inputs.some((input) => input.matches(CHALLENGE)) ||
    Array.from(
      document.querySelectorAll('iframe[title*="captcha" i], .g-recaptcha, [data-sitekey]'),
    ).some(visible);
  if (
    atGoal &&
    !challenge &&
    !passwords.length &&
    !candidates.length &&
    document.readyState === "complete"
  ) {
    const markers = document.querySelectorAll(plan.marker);
    if (
      markers.length === 1 &&
      !markers[0].matches("input,select,textarea,iframe,form") &&
      visible(markers[0])
    )
      return { state: "ready" };
  }
  if (!atLogin) return { state: "pending" };
  if (
    atGoal &&
    candidates.length &&
    Array.from(document.querySelectorAll(plan.marker)).some(visible)
  )
    return { state: "blocked" };
  if (challenge || passwords.length > 1) return { state: "blocked" };
  const usable = candidates.filter(editable);
  if (usable.length > 1) return { state: "ambiguous" };
  if (usable.length !== 1) return { state: "pending" };
  const input = usable[0];
  if (passwords.length && passwords[0].form !== input.form) return { state: "blocked" };
  return { state: "login", input };
}

function focusAccount(plan: LoginPlan, input: HTMLInputElement): LoginState {
  // Chrome can keep keyboard focus in its address bar after switching windows.
  // The worker verifies the focused window and selected tab separately.
  if (document.visibilityState !== "visible") return "blocked";
  const current = document.activeElement;
  if (
    current &&
    current !== input &&
    current.matches("input,textarea,select,[contenteditable=true]")
  )
    return "blocked";
  input.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" });
  const box = input.getBoundingClientRect();
  const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
  if (hit !== input || inspectLogin(plan).input !== input || document.visibilityState !== "visible")
    return "blocked";
  // Leave Chrome's picker, authentication, account choice and submit to the user.
  if (current !== input) input.focus({ preventScroll: true });
  return document.activeElement === input &&
    input.isConnected &&
    window.location.origin === plan.login.origin &&
    window.location.pathname === plan.login.path
    ? "focused"
    : "blocked";
}

export function loginContent(overlays: OverlayController, render: () => void) {
  let activeId: string | undefined;
  let cancelledId: string | undefined;
  let expiry: number | undefined;
  const clear = () => {
    if (!activeId) return;
    window.clearTimeout(expiry);
    overlays.clearAgentHelpRequest(activeId);
    activeId = undefined;
    render();
  };
  const receive = (message: LoginMessage): LoginState => {
    const { id } = message;
    if (message.type !== LOGIN_STEP || !id || window !== window.top) return "blocked";
    if (message.action === "clear") {
      if (id === activeId) clear();
      return "cleared";
    }
    if (cancelledId === id) return "cancelled";
    const snapshot = overlays.snapshot();
    if (
      snapshot.activeRecord ||
      snapshot.borrowRequests.length ||
      (snapshot.activeHelp && snapshot.activeHelp.id !== id) ||
      snapshot.controlMode === "manual" ||
      snapshot.controlMode === "taking-over"
    )
      return "busy";
    const result = inspectLogin(message.plan);
    if (message.action === "inspect" || result.state === "outside") return result.state;
    if (message.action === "focus" && !result.input) return "blocked";
    // A lost background connection must not leave an old login prompt behind.
    window.clearTimeout(expiry);
    expiry = window.setTimeout(clear, 4500);
    const showPicker =
      result.state === "login" && window.location.origin === message.plan.login.origin;
    const title = showPicker ? message.plan.login.origin : "等待返回目标页面";
    if (
      snapshot.activeHelp?.id !== id ||
      snapshot.activeHelp.title !== title ||
      snapshot.activeHelp.loginField !== result.input
    ) {
      activeId = id;
      overlays.setAgentHelpRequest({
        id,
        loginAssist: true,
        loginField: result.input,
        title,
        prompt: showPicker
          ? "请核对地址栏，选择 Chrome 保存的账号并确认登录。若没有列表，点一下橙框。"
          : "请按网站提示完成验证。返回目标页面后，任务会自动继续。",
        selectors: [],
        onContinue: () => {},
        onCancel() {
          cancelledId = id;
          clear();
          void chrome.runtime.sendMessage({ type: LOGIN_CANCEL, id }).catch(() => {});
        },
      });
      render();
    }
    if (message.action === "focus" && result.input) return focusAccount(message.plan, result.input);
    return result.state;
  };
  return { receive, clear };
}
