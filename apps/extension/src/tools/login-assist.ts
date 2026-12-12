import type { InteractionPreferenceStore } from "@/lib/interaction-preferences";
import {
  LOGIN_CANCEL,
  LOGIN_STEP,
  LOGIN_TARGET,
  type LoginMessage,
  type LoginState,
  parseLoginPlan,
} from "@/lib/login-assist";
import type { SessionManager } from "@/session-manager/manager";
import type { RequestHelpParams, RequestHelpResult, RpcError } from "@/transport/types";
import type { CdpRunner } from "./shared";

const INTERVAL = 400;
const STABLE_MS = 1500;

export async function handleLoginAssist(
  manager: SessionManager,
  params: RequestHelpParams,
  preferences: InteractionPreferenceStore | undefined,
  signal: AbortSignal,
  cdp?: CdpRunner,
): Promise<RequestHelpResult | RpcError> {
  const plan = parseLoginPlan(params);
  const ctx = manager.get(params.session_id);
  const tabId = params.tab_id;
  if (!plan || !tabId)
    return { code: "invalid_params", message: "Invalid login assistance target" };
  const stopped = (note: string): RequestHelpResult => ({
    outcome: "cancelled",
    tab_id: tabId,
    note,
  });
  const disabled: RequestHelpResult = { outcome: "disabled", tab_id: tabId };
  if (!ctx || ctx.remote || !ctx.agentCreatedTabs.has(tabId)) return stopped("wrong_tab");
  if (!preferences) return disabled;

  const id = crypto.randomUUID();
  const deadline = Date.now() + (params.timeout_ms ?? 300000);
  const timeout: RequestHelpResult = { outcome: "timed_out", tab_id: tabId };
  let finished = false;
  let touched = false;
  let interrupt!: (result: RequestHelpResult) => void;
  const interrupted = new Promise<RequestHelpResult>((resolve) => {
    interrupt = (result) => {
      finished = true;
      resolve(result);
    };
  });
  const abort = () => interrupt(stopped("cancelled"));
  const onCancel = (msg: unknown, sender: chrome.runtime.MessageSender) => {
    const m = msg as { type?: string; id?: string } | null;
    if (m?.type === LOGIN_CANCEL && m.id === id && sender.tab?.id === tabId && sender.frameId === 0)
      abort();
  };
  const timer = setTimeout(() => interrupt(timeout), params.timeout_ms);
  const unsubscribe = preferences.subscribe((prefs) => {
    if (!prefs.requestHelpEnabled) interrupt(disabled);
  });
  chrome.runtime.onMessage.addListener(onCancel);
  signal.addEventListener("abort", abort, { once: true });

  const check = () => {
    if (finished || signal.aborted) throw new Error("cancelled");
    if (Date.now() >= deadline) interrupt(timeout);
    if (!preferences?.get().requestHelpEnabled) interrupt(disabled);
    if (finished || manager.get(params.session_id) !== ctx || !ctx.agentCreatedTabs.has(tabId))
      throw new Error("lost ownership");
  };

  // Keep permission and document checks next to every delivery, including after
  // window activation. Never follow a popup, the default tab or a replacement tab.
  const current = async (): Promise<string | null> => {
    check();
    const tab = await chrome.tabs.get(tabId);
    check();
    if (tab.id !== tabId || tab.windowId !== ctx.agentWindowId) throw new Error("wrong tab");
    if (tab.status === "loading" || tab.discarded) return null;
    const frame = await chrome.webNavigation.getFrame({ tabId, frameId: 0 });
    check();
    return frame && !frame.errorOccurred && frame.documentLifecycle === "active"
      ? frame.documentId
      : null;
  };

  const step = async (action: "inspect" | "focus" | "watch", documentId: string) => {
    check();
    if (action !== "inspect") touched = true;
    const msg: LoginMessage = { type: LOGIN_STEP, id, action, plan };
    const state = (await chrome.tabs.sendMessage(tabId, msg, { documentId })) as LoginState;
    check();
    return state;
  };

  const run = async (): Promise<RequestHelpResult> => {
    try {
      await preferences.ready();
    } catch {
      return disabled;
    }
    if (!preferences.get().requestHelpEnabled) return disabled;
    const start = Date.now();
    let handedOff = false;
    let stable: { documentId: string; since: number; last: number } | undefined;
    for (;;) {
      const doc = await current();
      let state: LoginState = "pending";
      if (doc) {
        try {
          state = await step(handedOff ? "watch" : "inspect", doc);
        } catch {
          check(); // Top-frame content scripts can be unavailable during a redirect.
          state = "pending";
        }
      }
      if (state === "outside") return stopped("wrong_site");
      if (state === "cancelled" || state === "busy") return stopped(state);
      if (!handedOff && (state === "blocked" || state === "ambiguous")) return stopped(state);
      if (doc && state === "ready") {
        const now = Date.now();
        if (stable?.documentId !== doc || now - stable.last > INTERVAL * 3)
          stable = { documentId: doc, since: now, last: now };
        stable.last = now;
        if (now - stable.since >= STABLE_MS && (await current()) === doc) {
          // Re-evaluate in the same document after the last ownership check.
          if ((await step("inspect", doc)) === "ready" && (await current()) === doc) {
            check();
            return {
              outcome: "completed",
              completed_by: "system",
              tab_id: tabId,
              resolved_targets: [{ matched: true, selector: LOGIN_TARGET }],
            };
          }
          stable = undefined;
        }
      } else {
        stable = undefined;
        if (doc && !handedOff && state === "login") {
          // Drop this task's Pagehand debugger claim (including any passive network
          // buffer and dialog handling) before bringing the user to the account box.
          await cdp?.releaseSessionTab?.(ctx.sessionId, tabId);
          if (cdp?.getAttachmentId?.(tabId)) return stopped("busy");
          if ((await current()) !== doc || (await step("inspect", doc)) !== "login")
            return stopped("page_changed");
          check();
          await chrome.tabs.update(tabId, { active: true });
          if ((await current()) !== doc || (await step("inspect", doc)) !== "login")
            return stopped("page_changed");
          check();
          await chrome.windows.update(ctx.agentWindowId, { focused: true });
          // Acknowledge actual activation, never assume windows.update succeeded.
          // Poll status only. Never pull back a window the user switched away from.
          let focused = false;
          for (let attempt = 0; attempt < 8; attempt++) {
            check();
            const win = await chrome.windows.get(ctx.agentWindowId);
            if (win.id !== ctx.agentWindowId) return stopped("wrong_tab");
            if (win.focused && win.state !== "minimized") {
              focused = true;
              break;
            }
            await new Promise((resolve) => setTimeout(resolve, 80));
          }
          if (!focused) return stopped("focus_failed");
          if ((await current()) !== doc) return stopped("page_changed");
          const tab: chrome.tabs.Tab = await chrome.tabs.get(tabId);
          if (tab.id !== tabId || !tab.active || tab.windowId !== ctx.agentWindowId)
            return stopped("wrong_tab");
          if ((await step("focus", doc)) !== "focused") return stopped("focus_failed");
          handedOff = true;
          ctx.refStore.invalidateTab(tabId);
        } else if (!handedOff && Date.now() - start >= 4000) {
          return stopped("no_account_field");
        }
      }
      await new Promise((resolve) => setTimeout(resolve, INTERVAL));
    }
  };

  try {
    if (signal.aborted) return stopped("cancelled");
    return await Promise.race([run(), interrupted]);
  } catch {
    return stopped("unavailable");
  } finally {
    finished = true;
    clearTimeout(timer);
    signal.removeEventListener("abort", abort);
    chrome.runtime.onMessage.removeListener(onCancel);
    unsubscribe();
    if (touched) {
      ctx.refStore.invalidateTab(tabId);
      const clear: LoginMessage = { type: LOGIN_STEP, id, action: "clear" };
      const cleanup = chrome.tabs.sendMessage(tabId, clear, { frameId: 0 }).catch(() => {});
      await Promise.race([cleanup, new Promise((resolve) => setTimeout(resolve, 600))]);
    }
  }
}
