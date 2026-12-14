import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LOGIN_STEP, type LoginPlan } from "@/lib/login-assist";
import { inspectLogin, loginContent } from "../login-assist";
import { OverlayController } from "../overlay-controller";

const login = '<input autocomplete="username" id="account"><input type="password">';
const marker = '<nav id="signed-in">Home</nav>';
const plan: LoginPlan = {
  login: { origin: window.location.origin, path: "/login" },
  goal: { origin: window.location.origin, path: "/console" },
  marker: "#signed-in",
};

function mount(path: string, markup: string) {
  history.replaceState(null, "", path);
  document.body.innerHTML = markup;
  for (const node of document.querySelectorAll("*")) {
    node.checkVisibility = () => !node.hasAttribute("data-invisible");
    node.getBoundingClientRect = () => new DOMRect(0, 0, 150, 38);
  }
}
describe("login fields", () => {
  beforeEach(() => {
    vi.spyOn(document, "readyState", "get").mockReturnValue("complete");
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    vi.spyOn(document, "elementFromPoint").mockImplementation(() =>
      document.querySelector("#account"),
    );
  });
  afterEach(() => {
    document.body.innerHTML = "";
    vi.restoreAllMocks();
  });
  it.each([
    '<input type="email"><input type="password">',
    '<input placeholder="手机号码或账号"><input type="password">',
    '<input name="loginId"><input type="password">',
    '<input autocomplete="username">',
    '<input hidden autocomplete="username">' + login,
    '<input data-invisible autocomplete="username">' + login,
  ])("detects one visible login candidate %s", (html) => {
    mount("/login", html);
    expect(inspectLogin(plan).state).toBe("login");
  });
  it.each([
    '<input type="search"><input type="password">',
    '<input type="email">',
    '<input disabled autocomplete="username">',
    '<input readonly autocomplete="username">',
    '<input type="password">',
    '<input type="tel" autocomplete="one-time-code"><input type="password">',
    '<input autocomplete="username"><input type="password" autocomplete="new-password">',
    '<input autocomplete="username" name="captcha">',
    '<form><input type="email"></form><form><input type="password"></form>',
    '<iframe title="Login"></iframe>',
    '<input autocomplete="username">' + login,
  ])("does not pick an unsafe or ambiguous field %s", (html) => {
    mount("/login", html);
    expect(inspectLogin(plan)).not.toHaveProperty("input");
  });
  it("never reads input values, clicks, types or submits", () => {
    mount("/login", login);
    const nodes = document.querySelectorAll("input");
    const onClick = vi.fn();
    const reads = vi.fn(() => {
      throw new Error("form data accessed");
    });
    for (const field of nodes) {
      Object.defineProperty(field, "value", { get: reads, set: reads });
      field.addEventListener("click", onClick);
      field.scrollIntoView = vi.fn();
    }
    const ui = new OverlayController();
    const client = loginContent(ui, () => {});
    expect(client.receive({ type: LOGIN_STEP, id: "test", action: "prepare", plan })).toBe("login");
    expect(client.receive({ type: LOGIN_STEP, id: "test", action: "point", plan })).toEqual({
      x: 75,
      y: 19,
    });
    expect(document.activeElement).not.toBe(nodes[0]);
    expect(client.receive({ type: LOGIN_STEP, id: "test", action: "watch", plan })).toBe("login");
    expect(reads).not.toHaveBeenCalled();
    expect(onClick).not.toHaveBeenCalled();
    client.clear();
    expect(ui.snapshot().activeHelp).toBeNull();
  });
  it("does not expose a click point when the tab is in the background", () => {
    mount("/login", login);
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    const client = loginContent(new OverlayController(), () => {});
    expect(client.receive({ type: LOGIN_STEP, id: "test", action: "prepare", plan })).toBe(
      "blocked",
    );
    expect(document.activeElement).not.toBe(document.querySelector("input"));
    client.clear();
  });
  it("rejects a same-page marker already present alongside the login form", () => {
    mount("/login", login + marker);
    expect(inspectLogin({ ...plan, goal: plan.login }).state).toBe("blocked");
  });
  it("requires exact origin and path, ignoring query and fragment as signals", () => {
    mount("/login?next=/console#/console", marker);
    expect(inspectLogin(plan).state).not.toBe("ready");
    mount("/console-extra", marker);
    expect(inspectLogin(plan).state).not.toBe("ready");
    mount("/console?view=wide#section", marker);
    expect(
      inspectLogin({
        ...plan,
        goal: { origin: window.location.origin + ".other", path: "/console" },
      }).state,
    ).not.toBe("ready");
    expect(inspectLogin(plan).state).toBe("ready");
  });
  it.each([
    "<main></main>",
    marker + login,
    marker + '<input autocomplete="one-time-code">',
    '<nav hidden id="signed-in"></nav>',
    '<nav data-invisible id="signed-in"></nav>',
    marker + marker,
    '<input id="signed-in">',
    marker + '<iframe title="captcha"></iframe>',
  ])("requires a visible unambiguous marker, without login or challenge %s", (markup) => {
    mount("/console", markup);
    expect(inspectLogin(plan).state).not.toBe("ready");
  });
});
