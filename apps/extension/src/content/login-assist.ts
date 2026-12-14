import {
  aliyunLoginFrame,
  LOGIN_CANCEL,
  LOGIN_FRAME_STEP,
  LOGIN_STEP,
  type LoginFrameMessage,
  type LoginMessage,
  type LoginPlan,
  type LoginPoint,
  type LoginReply,
  type LoginState,
  matchesLoginRoute,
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
  frame?: HTMLIFrameElement;
}

function findLoginFrames(plan: LoginPlan): HTMLIFrameElement[] {
  const route = aliyunLoginFrame(plan);
  if (!route) return [];
  return Array.from(document.querySelectorAll("iframe")).filter(
    (frame) => visible(frame) && matchesLoginRoute(frame.src, route),
  );
}

export function inspectLogin(plan: LoginPlan, inFrame = false): Probe {
  const { origin, pathname } = window.location;
  if (inFrame) {
    const frameRoute = aliyunLoginFrame(plan);
    if (
      !frameRoute ||
      window === window.top ||
      window.parent !== window.top ||
      !matchesLoginRoute(window.location.href, frameRoute)
    )
      return { state: "outside" };
  } else if (
    window !== window.top ||
    (origin !== plan.login.origin && origin !== plan.goal.origin)
  ) {
    return { state: "outside" };
  }
  const atLogin = inFrame || (origin === plan.login.origin && pathname === plan.login.path);
  const atGoal = !inFrame && origin === plan.goal.origin && pathname === plan.goal.path;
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
        (inFrame &&
          el.matches('input[name="fm-login-id"],input#fm-login-id') &&
          passwords.some((pw) => pw.form === el.form)) ||
        (el.matches(ACCOUNT) && passwords.some((pw) => pw.form === el.form))),
  );
  const frames = inFrame ? [] : findLoginFrames(plan);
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
    !frames.length &&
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
    (candidates.length || frames.length) &&
    Array.from(document.querySelectorAll(plan.marker)).some(visible)
  )
    return { state: "blocked" };
  if (challenge || passwords.length > 1) return { state: "blocked" };
  const usable = candidates.filter(editable);
  if (frames.length) {
    if (usable.length || frames.length !== 1) return { state: "ambiguous" };
    return { state: "framed", frame: frames[0] };
  }
  if (usable.length > 1) return { state: "ambiguous" };
  if (usable.length !== 1) return { state: "pending" };
  const input = usable[0];
  if (passwords.length && passwords[0].form !== input.form) return { state: "blocked" };
  return { state: "login", input };
}

function acceptsPointer(element: Element): boolean {
  const current = document.activeElement;
  return (
    document.visibilityState === "visible" &&
    (!current ||
      current === element ||
      !current.matches("input,textarea,select,[contenteditable=true]"))
  );
}

function hitPoint(element: Element, x: number, y: number): LoginReply {
  if (!acceptsPointer(element) || document.elementFromPoint(x, y) !== element) return "blocked";
  return { x, y };
}

function accountPoint(input: HTMLInputElement): LoginReply {
  const box = input.getBoundingClientRect();
  return hitPoint(input, box.left + box.width / 2, box.top + box.height / 2);
}

function framePointInPage(frame: HTMLIFrameElement, point: LoginPoint): LoginReply {
  const box = frame.getBoundingClientRect();
  // Translate a direct child viewport only when CSS has not changed its geometry.
  const style = getComputedStyle(frame);
  if (
    Math.abs(box.width - frame.offsetWidth) > 1 ||
    Math.abs(box.height - frame.offsetHeight) > 1 ||
    ["padding-left", "padding-right", "padding-top", "padding-bottom"].some(
      (key) => Number.parseFloat(style.getPropertyValue(key)) > 0,
    ) ||
    point.x < 0 ||
    point.x >= frame.clientWidth ||
    point.y < 0 ||
    point.y >= frame.clientHeight
  )
    return "blocked";
  for (let node: HTMLElement | null = frame; node; node = node.parentElement) {
    if (getComputedStyle(node).transform !== "none") return "blocked";
  }
  return hitPoint(
    frame,
    box.left + frame.clientLeft + point.x,
    box.top + frame.clientTop + point.y,
  );
}

export function receiveLoginFrame(message: LoginFrameMessage): LoginReply {
  if (message.type !== LOGIN_FRAME_STEP) return "blocked";
  const { input, state } = inspectLogin(message.plan, true);
  if (!input || !acceptsPointer(input)) return input ? "blocked" : state;
  if (message.action === "prepare")
    input.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
  return accountPoint(input);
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
  const receive = (message: LoginMessage): LoginReply => {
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
    if (message.action === "point") {
      if (activeId !== id) return "blocked";
      if (result.input && !message.framePoint) return accountPoint(result.input);
      if (result.frame && message.framePoint)
        return framePointInPage(result.frame, message.framePoint);
      return "blocked";
    }
    if (message.action === "prepare") {
      const target = result.input ?? result.frame;
      if (!target || !acceptsPointer(target)) return "blocked";
      target.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" });
    }
    // A lost background connection must not leave an old login prompt behind.
    window.clearTimeout(expiry);
    expiry = window.setTimeout(clear, 4500);
    const showPicker =
      (result.state === "login" || result.state === "framed") &&
      window.location.origin === message.plan.login.origin;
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
          ? "请核对地址栏，再从浏览器的列表选账号并登录。列表没弹出时，直接点一下账号框。"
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
    // Rendering the handoff first removes Pagehand's own full-page control
    // overlay. A site overlay or the login banner can still block the hit.
    if (message.action === "prepare" && result.input && typeof accountPoint(result.input) === "string")
      return "blocked";
    return result.state;
  };
  return { receive, clear };
}
