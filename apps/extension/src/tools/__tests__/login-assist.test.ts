import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InteractionPreferenceStore } from "@/lib/interaction-preferences";
import {
  LOGIN_CANCEL,
  LOGIN_TARGET,
  type LoginMessage,
  type LoginReply,
  type LoginState,
  parseLoginPlan,
} from "@/lib/login-assist";
import { SessionManager } from "@/session-manager/manager";
import type { RequestHelpParams } from "@/transport/types";
import { handleLoginAssist } from "../login-assist";

const args = (
  login = "https://id.example.test/login",
  goal = "https://app.example.test/console",
  marker = "#signed-in",
): RequestHelpParams => ({
  session_id: "mine",
  tab_id: 42,
  timeout_ms: 8000,
  prompt: "login",
  targets: [{ selector: [LOGIN_TARGET, login, goal, marker].join("|") }],
});

describe("login plan", () => {
  it.each([
    "http://example.test",
    "https://user@example.test",
    "https://*.example.test",
    "https://example.test/login?x=1",
    "https://example.test/login#abc",
    "https://example.test/../login",
    "https://example.test/%2f",
    "javascript:alert(1)",
    "https://example.test:443/login",
  ])("rejects unsafe route %s", (route) => {
    expect(parseLoginPlan(args(route))).toBeNull();
    expect(parseLoginPlan(args(undefined, route))).toBeNull();
  });
  it.each([
    "body",
    "[value]",
    "input:valid",
    "#menu, #other",
    ".x:has(*)",
    "testid:x]",
  ])("rejects arbitrary query %s", (marker) => {
    expect(parseLoginPlan(args(undefined, undefined, marker))).toBeNull();
  });
  it("accepts public endpoints, a non-default port and a literal testid", () => {
    expect(
      parseLoginPlan(args("http://127.0.0.1:8000/", undefined, "testid:nav-menu")),
    ).toMatchObject({
      login: { origin: "http://127.0.0.1:8000", path: "/" },
      marker: '[data-testid="nav-menu"]',
    });
  });
  it("requires one target, explicit tab and built-in success criteria", () => {
    expect(parseLoginPlan({ ...args(), tab_id: undefined })).toBeNull();
    expect(
      parseLoginPlan({ ...args(), completion_criteria: { any: [{ url_contains: "login" }] } }),
    ).toBeNull();
    expect(
      parseLoginPlan({ ...args(), targets: [...(args().targets ?? []), { selector: "body" }] }),
    ).toBeNull();
  });
});

async function fixture(request = args()) {
  const mgr = new SessionManager({
    agentWindow: {
      create: async () => ({ windowId: 8, initialTabIds: [42] }),
      ensureActiveTab: async () => 42,
      remove: async () => {},
    },
  });
  const ctx = await mgr.start("mine");
  const pref = new InteractionPreferenceStore({ get: async () => ({}), set: async () => {} });
  vi.spyOn(pref, "ready").mockResolvedValue();
  const abort = new AbortController();
  const listeners = new Set<(msg: unknown, sender: unknown) => void>();
  const tab = { id: 42, windowId: 8, active: true, status: "complete" };
  const frame = { documentId: "doc", documentLifecycle: "active", errorOccurred: false };
  const page: { state: LoginState } = { state: "login" };
  const send = vi.fn(
    async (_tab: number, message: LoginMessage, _options: object): Promise<LoginReply> => {
      if (message.action === "point") return { x: 380, y: 240 };
      return message.action === "clear" ? "cleared" : page.state;
    },
  );
  const tabs = { get: vi.fn(async () => tab), update: vi.fn(async () => tab), sendMessage: send };
  const windows = {
    update: vi.fn(async () => ({})),
    get: vi.fn(async () => ({ id: 8, focused: true })),
  };
  const cdp = {
    send: vi.fn(),
    releaseSessionTab: vi.fn(async () => {}),
    getAttachmentId: vi.fn((): string | undefined => undefined),
  };
  const input = {
    attach: vi.fn(async () => {}),
    sendCommand: vi.fn(async (_target: object, _method: string, _params: object) => {}),
    detach: vi.fn(async () => {}),
  };
  const getAllFrames = vi.fn(async () => [
    {
      frameId: 3,
      parentFrameId: 0,
      parentDocumentId: "doc",
      documentId: "ali-form",
      documentLifecycle: "active",
      errorOccurred: false,
      url: "https://passport.aliyun.com/havanaone/login/login.htm?fixture=1",
    },
  ]);
  vi.stubGlobal("chrome", {
    tabs,
    windows,
    webNavigation: { getFrame: vi.fn(async () => ({ ...frame })), getAllFrames },
    debugger: input,
    runtime: {
      onMessage: {
        addListener: listeners.add.bind(listeners),
        removeListener: listeners.delete.bind(listeners),
      },
    },
  });
  const start = () => handleLoginAssist(mgr, request, pref, abort.signal, cdp);
  const focus = () => send.mock.calls.filter(([, m]) => m.action === "prepare");
  const cancel = (tabId: number, frameId = 0) => {
    for (const fn of listeners)
      fn({ type: LOGIN_CANCEL, id: focus()[0][1].id }, { tab: { id: tabId }, frameId });
  };
  return {
    ctx,
    pref,
    abort,
    tab,
    frame,
    page,
    send,
    tabs,
    windows,
    cdp,
    input,
    getAllFrames,
    start,
    focus,
    cancel,
    listeners,
  };
}

describe("login handoff", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
  it("clicks the field once without enabling debugger read domains and waits for stable return", async () => {
    const f = await fixture();
    const result = f.start();
    await vi.advanceTimersByTimeAsync(900);
    expect(f.cdp.releaseSessionTab).toHaveBeenCalledWith("mine", 42);
    expect(f.cdp.send).not.toHaveBeenCalled();
    expect(f.input.attach).toHaveBeenCalledExactlyOnceWith({ tabId: 42 }, "1.3");
    expect(f.input.sendCommand.mock.calls).toEqual([
      [
        { tabId: 42 },
        "Input.dispatchMouseEvent",
        { type: "mousePressed", x: 380, y: 240, button: "left", buttons: 1, clickCount: 1 },
      ],
      [
        { tabId: 42 },
        "Input.dispatchMouseEvent",
        { type: "mouseReleased", x: 380, y: 240, button: "left", buttons: 0, clickCount: 1 },
      ],
    ]);
    expect(f.input.detach).not.toHaveBeenCalled();
    expect(f.tabs.update).toHaveBeenCalledWith(42, { active: true });
    expect(f.windows.update).toHaveBeenCalledWith(8, { focused: true });
    expect(f.focus()).toHaveLength(1);
    expect(f.focus()[0][2]).toEqual({ documentId: "doc" });
    f.page.state = "ready";
    await vi.advanceTimersByTimeAsync(1300);
    f.frame.documentId = "doc-2";
    await vi.advanceTimersByTimeAsync(1400);
    expect(f.listeners.size).toBe(1);
    await vi.advanceTimersByTimeAsync(600);
    expect(f.input.detach).toHaveBeenCalledExactlyOnceWith({ tabId: 42 });
    expect(await result).toEqual({
      outcome: "completed",
      completed_by: "system",
      tab_id: 42,
      resolved_targets: [{ matched: true, selector: LOGIN_TARGET }],
    });
    expect(f.listeners.size).toBe(0);
    expect(f.send.mock.calls.at(-1)?.[1].action).toBe("clear");
  });
  it("requires the ready predicate even after a redirect", async () => {
    const f = await fixture();
    const result = f.start();
    await vi.advanceTimersByTimeAsync(500);
    f.page.state = "pending";
    await vi.advanceTimersByTimeAsync(7900);
    expect(await result).toMatchObject({ outcome: "timed_out" });
    expect(f.focus()).toHaveLength(1);
  });
  it("routes the Aliyun account click through the exact direct child document", async () => {
    const f = await fixture(args("https://account.aliyun.com/login/login.htm"));
    f.page.state = "framed";
    f.send.mockImplementation(async (_tab, message, options) => {
      if (JSON.stringify(options).includes("ali-form")) return { x: 20, y: 19 };
      if (message.action === "point") {
        expect(message.framePoint).toEqual({ x: 20, y: 19 });
        return { x: 380, y: 240 };
      }
      return f.page.state;
    });
    const task = f.start();
    await vi.advanceTimersByTimeAsync(450);
    expect(f.input.sendCommand).toHaveBeenCalledTimes(2);
    f.abort.abort();
    await task;
  });
  it("abandons a replaced child document before sending a pointer event", async () => {
    const f = await fixture(args("https://account.aliyun.com/login/login.htm"));
    f.page.state = "framed";
    const frames = await f.getAllFrames();
    f.send.mockImplementation(async (_tab, message, options) =>
      message.action === "point" || JSON.stringify(options).includes("ali-form")
        ? { x: 10, y: 10 }
        : "framed",
    );
    f.getAllFrames
      .mockClear()
      .mockResolvedValueOnce(frames)
      .mockResolvedValue([{ ...frames[0], documentId: "new-form" }]);
    const task = f.start();
    await vi.advanceTimersByTimeAsync(450);
    expect(f.input.sendCommand).not.toHaveBeenCalled();
    expect(f.getAllFrames).toHaveBeenCalledTimes(2);
    f.abort.abort();
    await task;
  });
  it("does not activate a tab that is already at the verified goal", async () => {
    const f = await fixture();
    f.page.state = "ready";
    const result = f.start();
    await vi.advanceTimersByTimeAsync(1700);
    expect(await result).toMatchObject({ outcome: "completed" });
    expect(f.tabs.update).not.toHaveBeenCalled();
    expect(f.windows.update).not.toHaveBeenCalled();
  });
  it.each([
    "outside",
    "ambiguous",
    "blocked",
    "busy",
  ] as const)("does nothing on %s", async (state) => {
    const f = await fixture();
    f.page.state = state;
    expect(await f.start()).toMatchObject({ outcome: "cancelled" });
    expect(f.tabs.update).not.toHaveBeenCalled();
    expect(f.cdp.releaseSessionTab).not.toHaveBeenCalled();
  });
  it("refuses unowned, borrowed, remote or moved tabs", async () => {
    const f = await fixture();
    f.ctx.agentCreatedTabs.clear();
    f.ctx.borrowedTabs.set(42, { tabId: 42, originalIndex: 0, originalWindowId: 1 });
    expect(await f.start()).toMatchObject({ outcome: "cancelled" });
    f.ctx.agentCreatedTabs.add(42);
    f.ctx.remote = true;
    expect(await f.start()).toMatchObject({ outcome: "cancelled" });
    f.ctx.remote = false;
    f.tab.windowId = 9;
    expect(await f.start()).toMatchObject({ outcome: "cancelled" });
    expect(f.send).not.toHaveBeenCalled();
  });
  it("re-checks document identity after foreground activation", async () => {
    const f = await fixture();
    f.windows.update.mockImplementation(async () => {
      f.frame.documentId = "changed";
      return {};
    });
    expect(await f.start()).toMatchObject({ note: "page_changed" });
    expect(f.focus()).toHaveLength(0);
  });
  it("does not focus a field if the OS did not activate its window", async () => {
    const f = await fixture();
    f.windows.get.mockResolvedValue({ id: 8, focused: false });
    const result = f.start();
    await vi.advanceTimersByTimeAsync(750);
    expect(await result).toMatchObject({ note: "focus_failed" });
    expect(f.focus()).toHaveLength(0);
    expect(f.windows.update).toHaveBeenCalledTimes(1);
  });
  it("honors disabled and unavailable preferences before touching a tab", async () => {
    const f = await fixture();
    vi.mocked(f.pref.ready).mockRejectedValueOnce(new Error("unavailable"));
    expect(await f.start()).toMatchObject({ outcome: "disabled" });
    await f.pref.set({ requestHelpEnabled: false, confirmTabBorrow: true });
    expect(await f.start()).toMatchObject({ outcome: "disabled" });
    expect(f.tabs.get).not.toHaveBeenCalled();
  });
  it("stops on preference change, without auto-retrying", async () => {
    const f = await fixture();
    const result = f.start();
    await vi.advanceTimersByTimeAsync(100);
    await f.pref.set({ requestHelpEnabled: false, confirmTabBorrow: true });
    expect(await result).toMatchObject({ outcome: "disabled" });
    await vi.advanceTimersByTimeAsync(2000);
    expect(f.focus()).toHaveLength(1);
  });
  it("only accepts cancellation from the bound main frame", async () => {
    const f = await fixture();
    const result = f.start();
    await vi.advanceTimersByTimeAsync(50);
    f.cancel(41);
    f.cancel(42, 3);
    await vi.advanceTimersByTimeAsync(500);
    expect(f.listeners.size).toBe(1);
    f.cancel(42);
    expect(await result).toMatchObject({ outcome: "cancelled" });
    expect(f.listeners.size).toBe(0);
  });
  it("cancels despite a stalled delivery and ignores late replies", async () => {
    const f = await fixture();
    let finish!: (result: LoginState) => void;
    f.send.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const result = f.start();
    await vi.advanceTimersByTimeAsync(50);
    f.abort.abort();
    expect(await result).toMatchObject({ outcome: "cancelled" });
    finish("login");
    await vi.advanceTimersByTimeAsync(800);
    expect(f.tabs.update).not.toHaveBeenCalled();
  });
  it("refuses a remaining debugger claim", async () => {
    const f = await fixture();
    f.cdp.getAttachmentId.mockReturnValue("still-in-use");
    expect(await f.start()).toMatchObject({ note: "busy" });
    expect(f.tabs.update).not.toHaveBeenCalled();
  });
});
