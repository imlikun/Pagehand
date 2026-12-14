// Only run a fixture build with BSK_DAEMON_WS_URL=ws://127.0.0.1:57381.
// Run from apps/extension with playwright and ws on NODE_PATH or installed.
const assert = require("node:assert/strict");
const { readFileSync, mkdtempSync } = require("node:fs");
const { resolve } = require("node:path");
const { createServer } = require("node:http");
const { once } = require("node:events");
const { setTimeout: sleep } = require("node:timers/promises");
const { chromium } = require("playwright");
const { WebSocketServer } = require("ws");
const extension = process.env.PAGEHAND_FIXTURE_BUILD || resolve(__dirname, "../dist/chrome-mv3");
const sw = readFileSync(resolve(extension, "background.js"), "utf8");
assert(
  sw.includes("ws://127.0.0.1:57381") && !sw.includes("ws://127.0.0.1:52800"),
  "Use the isolated build",
);
const login =
  '<form><input id="account" autocomplete="username" placeholder="账号"><input type="password" autocomplete="current-password"><button type="button" id="confirm">确认</button></form>';
const marker = '<main id="signed-in">模拟工作台</main>';
const pages = {
  "/login": login,
  "/challenge": '<input autocomplete="one-time-code" placeholder="验证码">',
  "/done": marker,
  "/empty": "<main>等待加载</main>",
  "/ambiguous": login + '<input autocomplete="username">',
  "/trap": login + '<div style="position:fixed;inset:0;z-index:1000"></div>',
};
const fixture = createServer((req, res) => {
  const body = pages[req.url] ?? "<main>其他页面</main>";
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.end(
    '<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><style>body { margin: 20vh auto; width: 420px } input,button {display:block; padding:12px; margin:10px}</style>' +
      body +
      '<script>window.clicks=0;window.accountClicks=0;window.submits=0;window.focuses=0;document.addEventListener("click",e=>{clicks++;if(e.isTrusted&&e.target.id==="account")accountClicks++});document.addEventListener("submit",e=>{submits++;e.preventDefault()});document.addEventListener("focusin",e=>{if(e.target.id==="account")focuses++});document.querySelector("#confirm")?.addEventListener("click",()=>location.assign("/challenge"));</script>',
  );
});

async function run() {
  // The background talks only to the in-memory protocol fixture, never a daemon.
  const wss = new WebSocketServer({ host: "127.0.0.1", port: 57381 });
  await once(wss, "listening");
  fixture.listen(0, "127.0.0.1");
  await once(fixture, "listening");
  const origin = "http://127.0.0.1:" + fixture.address().port;
  let browser,
    socket,
    serial = 0;
  const pending = new Map();
  const handshake = Promise.withResolvers();
  wss.on("connection", (client) => {
    console.log("Fixture connected");
    client.on("message", (raw) => {
      const msg = JSON.parse(raw);
      if (msg.method === "system.handshake") console.log("Fixture build", msg.params.version);
      if (msg.method === "system.handshake" && msg.params.version === "0.3.6") {
        socket = client;
        client.send(
          JSON.stringify({
            id: msg.id,
            result: {
              server: "fixture",
              version: "0.3.3",
              protocol_version: "1.3",
              min_compatible_protocol: "1.0",
            },
          }),
        );
        handshake.resolve();
      } else if (client === socket && pending.has(msg.id)) {
        pending.get(msg.id)(msg);
        pending.delete(msg.id);
      }
    });
  });
  const rpc = (method, params) => {
    const id = "fixture-" + ++serial;
    return new Promise((resolveReply, reject) => {
      const timer = setTimeout(() => reject(new Error("fixture timed out " + method)), 16000);
      pending.set(id, (reply) => {
        clearTimeout(timer);
        resolveReply(reply);
      });
      socket.send(JSON.stringify({ id, method, params }));
    });
  };
  try {
    const root = process.env.PAGEHAND_FIXTURE_ROOT || process.cwd();
    const userData = mkdtempSync(resolve(root, "fixture-profile-"));
    browser = await chromium.launchPersistentContext(userData, {
      headless: true,
      channel: "chromium",
      chromiumSandbox: true,
      ignoreDefaultArgs: ["--disable-extensions"],
      executablePath: process.env.PAGEHAND_CHROMIUM || chromium.executablePath(),
      args: [
        "--headless=new",
        "--disable-extensions-except=" + extension,
        "--load-extension=" + extension,
        "--disable-background-networking",
        "--disable-sync",
        "--no-first-run",
      ],
      viewport: { width: 1100, height: 760 },
      timeout: 12000,
    });
    console.log("Isolated Chromium", browser.browser()?.version());
    browser.on("serviceworker", (worker) => console.log("Fixture extension worker", new URL(worker.url()).protocol));
    browser.on("requestfailed", (request) =>
      console.log(
        "Fixture request failed",
        request.resourceType(),
        new URL(request.url()).protocol,
      ),
    );
    await browser.pages()[0].goto(origin + "/empty");
    await Promise.race([
      handshake.promise,
      sleep(12500, null, { ref: false }).then(() => {
        throw new Error("no fixture handshake; service workers: " + browser.serviceWorkers().length);
      }),
    ]);
    const session_id = "login-fixture";
    const started = await rpc("tool.session_start", {
      session_id,
      agent_name: "Test",
      task_name: "本地模拟登录",
    });
    assert(started.result?.agent_window_id, JSON.stringify(started.error));
    const swContext = browser.serviceWorkers()[0];
    const tab_id = await swContext.evaluate(async (wid) => {
      const tabs = await chrome.tabs.query({ windowId: wid, active: true });
      return tabs[0].id;
    }, started.result.agent_window_id);
    const active = browser.pages().at(-1);
    active.setDefaultTimeout(6000);
    const goto = async (path) => {
      await active.goto(origin + path);
    };
    const show = active.locator('[data-slot="login-assist"]');
    const aliyun = "https://account.aliyun.com/login/login.htm";
    const aliFrame = "https://passport.aliyun.com/havanaone/login/login.htm";
    const assist = (path = "/login", goal = "/done", ms = 12000) =>
      rpc("tool.request_help", {
        session_id,
        tab_id,
        timeout_ms: ms,
        prompt: "请在浏览器中选择账号。",
        targets: [
          { selector: ["pagehand:login:v1", origin + path, origin + goal, "#signed-in"].join("|") },
        ],
      });
    const nav = await rpc("tool.navigate", {
      session_id,
      tab_id,
      url: origin + "/login",
      wait_until: "load",
      timeout_ms: 6000,
    });
    assert.equal(nav.result?.tab_id, tab_id, JSON.stringify(nav.error));
    assert.equal(nav.result?.reached, "load");
    // Bring a second tab to front before the request, without touching any user profile.
    await browser.pages()[0].bringToFront();
    let completed = false;
    const result = assist().then((r) => {
      completed = true;
      return r;
    });
    await Promise.race([
      show.waitFor(),
      result.then(async (r) => {
        console.log("Fixture foreground diagnostics", await swContext.evaluate(async (id) => {
          const tab = await chrome.tabs.get(id);
          const win = await chrome.windows.get(tab.windowId);
          return { active: tab.active, focused: win.focused, minimized: win.state === "minimized" };
        }, tab_id), await active.evaluate(() => {
          const input = document.querySelector("#account");
          const box = input.getBoundingClientRect();
          return { visibility: document.visibilityState, focused: document.activeElement?.tagName,
            hit: document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)?.tagName };
        }));
        throw new Error("login stopped early " + JSON.stringify(r));
      }),
    ]);
    await active.waitForFunction(
      () => document.activeElement?.id === "account" && document.visibilityState === "visible",
    );
    assert.deepEqual(
      await swContext.evaluate(async (id) => {
        const t = await chrome.tabs.get(id);
        return [t.active, (await chrome.windows.get(t.windowId)).focused];
      }, tab_id),
      [true, true],
    );
    assert.equal(await show.locator("input,textarea").count(), 0);
    assert.equal(await show.locator("button").count(), 1);
    const fieldOutline = active.locator('[data-slot="login-field"]');
    await fieldOutline.waitFor();
    assert.deepEqual(
      await fieldOutline.boundingBox(),
      await active.locator("#account").boundingBox(),
    );
    await active.waitForFunction(() => window.accountClicks === 1);
    assert.deepEqual(await active.evaluate(() => [window.clicks, window.submits]), [1, 0]);
    assert.ok(
      await show.locator("img").evaluate((image) => image.complete && image.naturalWidth > 0),
    );
    console.log(
      "PASS one trusted account-field click in the active window, zero submits",
    );
    const busy = await rpc("tool.observe", { session_id, tab_id });
    assert.equal(busy.error?.code, "permission_denied");
    await active.locator("#confirm").click();
    await active.waitForURL(origin + "/challenge");
    await show.waitFor();
    await sleep(1700);
    assert.equal(completed, false);
    assert.deepEqual(await active.evaluate(() => [window.clicks, window.submits]), [0, 0]);
    console.log("PASS login handoff blocks concurrent tool and waits on user verification");
    await goto("/done");
    await sleep(700);
    assert.equal(completed, false);
    await goto("/empty");
    await sleep(1700);
    assert.equal(completed, false);
    await goto("/done");
    const returned = await result;
    assert.deepEqual(returned.result, {
      outcome: "completed",
      completed_by: "system",
      tab_id,
      resolved_targets: [{ matched: true, selector: "pagehand:login:v1" }],
    });
    await show.waitFor({ state: "hidden" });
    console.log(
      "PASS brief redirect reset, stable target confirmed, banner removed, original RPC notified",
    );
    const ready = await assist();
    assert.equal(ready.result?.outcome, "completed");
    assert.equal(await show.count(), 0);
    console.log("PASS already returned skips handoff");
    await goto("/login");
    await active.bringToFront();
    const cancel = assist();
    await show.waitFor();
    await active.waitForFunction(() => window.accountClicks === 1);
    assert.deepEqual(
      await active.evaluate(() => [window.focuses, window.clicks, window.submits]),
      [1, 1, 0],
    );
    console.log("PASS foreground document receives one trusted click without submission");
    await show.locator("button").click();
    assert.equal((await cancel).result?.outcome, "cancelled");
    await show.waitFor({ state: "hidden" });
    console.log("PASS explicit cancel");
    await goto("/ambiguous");
    assert.equal((await assist("/ambiguous")).result?.note, "ambiguous");
    assert.equal(await active.evaluate(() => window.focuses), 0);
    await goto("/trap");
    assert.equal((await assist("/trap")).result?.note, "blocked");
    assert.equal(await active.evaluate(() => window.focuses), 0);
    console.log("PASS ambiguous and occluded fields do not receive focus");
    // Serve both Aliyun origins from the fixture. Do not contact Aliyun or a real profile.
    await browser.route(/^https:\/\/(?:account|passport)\.aliyun\.com\//, async (route) => {
      const url = new URL(route.request().url());
      const body =
        url.hostname === "account.aliyun.com"
          ? '<style>iframe{margin:130px;width:550px;height:280px;border:3px solid}</style>' +
            '<iframe src="' + aliFrame + '?fixture=1"></iframe>'
          : '<form style="margin:35px"><input id="fm-login-id" name="fm-login-id"><input type="password"></form>' +
            '<script>window.trustedAccounts=0;window.submits=0;document.addEventListener("click",e=>{if(e.isTrusted&&e.target.id==="fm-login-id")trustedAccounts++});document.addEventListener("submit",e=>{submits++;e.preventDefault()});</script>';
      await route.fulfill({ contentType: "text/html", body });
    });
    await active.goto(aliyun + "?fixture=1");
    const ali = rpc("tool.request_help", {
      session_id, tab_id, timeout_ms: 9000, prompt: "登录测试",
      targets: [
        { selector: ["pagehand:login:v1", aliyun, origin + "/done", "#signed-in"].join("|") },
      ],
    });
    const frame = active.frames().find((child) => child.url().startsWith(aliFrame));
    assert(frame);
    await frame.waitForFunction(() => window.trustedAccounts === 1);
    assert.equal(await frame.evaluate(() => window.submits), 0);
    await goto("/done");
    assert.equal((await ali).result?.outcome, "completed");
    console.log("PASS one trusted click in the Aliyun cross-origin fixture; no credential input or submit");
    await goto("/login");
    const wrong = await rpc("tool.request_help", {
      session_id,
      tab_id,
      timeout_ms: 5500,
      prompt: "login",
      targets: [
        {
          selector: [
            "pagehand:login:v1",
            "https://id.example.test/login",
            "https://app.example.test/home",
            "#signed-in",
          ].join("|"),
        },
      ],
    });
    assert.equal(wrong.result?.note, "wrong_site");
    assert.equal(await active.evaluate(() => window.focuses), 0);
    console.log("PASS mismatched login origin rejected");
    const spa = assist();
    await show.waitFor();
    await active.evaluate((html) => {
      window.history.pushState(null, "", "/done");
      document.body.innerHTML = html;
    }, marker + '<input autocomplete="one-time-code">');
    await sleep(2100);
    assert.equal(await show.count(), 1);
    await active.evaluate(() => document.querySelector("input").remove());
    assert.equal((await spa).result?.outcome, "completed");
    console.log("PASS SPA waits for verification to disappear even with the target marker present");
    await goto("/login");
    const timed = await assist("/login", "/done", 5000);
    assert.equal(timed.result?.outcome, "timed_out");
    await show.waitFor({ state: "hidden" });
    console.log("PASS timeout cleanup");
    const stopped = await rpc("tool.session_stop", { session_id });
    assert.ok(stopped.result);
    console.log("PASS isolated fixture session stopped");
  } finally {
    for (const client of wss.clients) client.terminate();
    wss.close();
    fixture.close();
    await browser?.close();
  }
}

run().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
