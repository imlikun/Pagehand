import { attachRecordFrameAgent } from "@/content/recording/frame-agent";
import { receiveLoginFrame } from "@/content/login-assist";
import { LOGIN_FRAME_STEP, type LoginFrameMessage, type LoginReply } from "@/lib/login-assist";

export default defineContentScript({
  matches: ["<all_urls>"],
  runAt: "document_start",
  allFrames: true,
  matchAboutBlank: true,
  matchOriginAsFallback: true,

  main(ctx) {
    const dispose = attachRecordFrameAgent();
    ctx.onInvalidated(dispose);
    if (
      window !== window.top &&
      window.parent === window.top &&
      window.location.origin === "https://passport.aliyun.com" &&
      window.location.pathname === "/havanaone/login/login.htm"
    ) {
      const onMessage = (
        message: LoginFrameMessage,
        _sender: chrome.runtime.MessageSender,
        respond: (reply: LoginReply) => void,
      ) => {
        if (message?.type !== LOGIN_FRAME_STEP) return;
        try {
          respond(receiveLoginFrame(message));
        } catch {
          respond("blocked");
        }
      };
      chrome.runtime.onMessage.addListener(onMessage);
      ctx.onInvalidated(() => chrome.runtime.onMessage.removeListener(onMessage));
    }
  },
});
