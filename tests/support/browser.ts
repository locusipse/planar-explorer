/**
 * A headless Chromium driven over its debugging protocol, with what Node has.
 * PLANAR_EXPLORER_BROWSER names one; else the Playwright download is used.
 */
import { type ChildProcess, spawn } from "node:child_process";
import { existsSync, globSync, mkdtempSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";

export function findBrowser(): string | undefined {
  const named = process.env.PLANAR_EXPLORER_BROWSER;
  if (named) return existsSync(named) ? named : undefined;
  const found = ["Library/Caches", ".cache"].flatMap((cache) =>
    globSync(
      join(homedir(), cache, "ms-playwright/chromium_headless_shell-*/*/chrome-headless-shell"),
    ),
  );
  return found.sort().at(-1);
}

type Message = {
  id?: number;
  method?: string;
  params?: Record<string, unknown>;
  result?: Record<string, unknown>;
  error?: { message: string };
  sessionId?: string;
};

export interface Page {
  send(method: string, params?: Record<string, unknown>): Promise<Record<string, unknown>>;
  /** The value of an expression in the page. */
  run<T>(expression: string): Promise<T>;
  goto(url: string): Promise<void>;
  size(width: number, height: number, scheme?: "light" | "dark"): Promise<void>;
  /** Clicks the element with this accessibility role and name. */
  click(role: string, name: string | RegExp): Promise<void>;
  key(key: string): Promise<void>;
  screenshot(): Promise<Buffer>;
  /** Errors of scripts and of the console, the content policy's included. */
  errors: string[];
  /** Addresses of every request of the page. */
  requests: string[];
}

export interface Browser {
  page: Page;
  /** The addresses of the tabs the page opened. */
  tabs(): Promise<string[]>;
  close(): Promise<void>;
}

const KEYS: Record<string, number> = {
  Tab: 9,
  Enter: 13,
  Escape: 27,
  ArrowLeft: 37,
  ArrowUp: 38,
  ArrowRight: 39,
  ArrowDown: 40,
};

export async function launch(program: string): Promise<Browser> {
  const profile = mkdtempSync(join(tmpdir(), "pe-browser-"));
  const child: ChildProcess = spawn(
    program,
    [
      "--headless",
      "--no-first-run",
      "--disable-gpu",
      "--remote-debugging-port=0",
      `--user-data-dir=${profile}`,
    ],
    { stdio: ["ignore", "ignore", "pipe"] },
  );
  const exited = new Promise<void>((resolve) => child.once("exit", () => resolve()));
  const address = await new Promise<string>((resolve, reject) => {
    let said = "";
    child.stderr?.setEncoding("utf8").on("data", (part: string) => {
      said += part;
      const found = /DevTools listening on (ws:\S+)/.exec(said);
      if (found) resolve(found[1] as string);
    });
    void exited.then(() => reject(new Error(`the browser ended: ${said}`)));
  });
  const socket = new WebSocket(address);
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve);
    socket.addEventListener("error", reject);
  });
  const waiting = new Map<number, (message: Message) => void>();
  const errors: string[] = [];
  const requests: string[] = [];
  let session = "";
  let last = 0;
  socket.addEventListener("message", (event) => {
    const message: Message = JSON.parse(String(event.data));
    if (message.id !== undefined) return waiting.get(message.id)?.(message);
    if (message.sessionId !== session) return;
    const { method, params } = message;
    if (method === "Runtime.exceptionThrown") errors.push(JSON.stringify(params));
    if (method === "Log.entryAdded") {
      const { entry } = params as { entry: { level: string; text: string } };
      if (entry.level === "error") errors.push(entry.text);
    }
    if (method === "Network.requestWillBeSent") {
      requests.push((params as { request: { url: string } }).request.url);
    }
  });
  const call = (method: string, params: Record<string, unknown> = {}, sessionId?: string) =>
    new Promise<Record<string, unknown>>((resolve, reject) => {
      const id = ++last;
      const late = setTimeout(() => reject(new Error(`${method} got no answer`)), 60_000);
      waiting.set(id, (message) => {
        clearTimeout(late);
        waiting.delete(id);
        if (message.error) reject(new Error(`${method}: ${message.error.message}`));
        else resolve(message.result ?? {});
      });
      socket.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    });

  const { targetId } = await call("Target.createTarget", { url: "about:blank" });
  ({ sessionId: session } = (await call("Target.attachToTarget", {
    targetId,
    flatten: true,
  })) as { sessionId: string });
  const send = (method: string, params?: Record<string, unknown>) => call(method, params, session);
  for (const domain of ["Page", "Runtime", "Log", "Network", "DOM", "Accessibility"]) {
    await send(`${domain}.enable`);
  }

  const run = async <T>(expression: string): Promise<T> => {
    const answer = (await send("Runtime.evaluate", {
      expression,
      returnByValue: true,
      awaitPromise: true,
    })) as { result: { value: T }; exceptionDetails?: unknown };
    if (answer.exceptionDetails) throw new Error(JSON.stringify(answer.exceptionDetails));
    return answer.result.value;
  };

  const page: Page = {
    send,
    run,
    errors,
    requests,
    async goto(url) {
      await send("Page.navigate", { url });
    },
    async size(width, height, scheme = "light") {
      await send("Emulation.setDeviceMetricsOverride", {
        width,
        height,
        deviceScaleFactor: 1,
        mobile: false,
      });
      await send("Emulation.setEmulatedMedia", {
        features: [{ name: "prefers-color-scheme", value: scheme }],
      });
    },
    async click(role, name) {
      const { root } = (await send("DOM.getDocument", { depth: 0 })) as {
        root: { backendNodeId: number };
      };
      const { nodes } = (await send("Accessibility.queryAXTree", {
        backendNodeId: root.backendNodeId,
        role,
      })) as { nodes: { name?: { value: string }; backendDOMNodeId: number; ignored: boolean }[] };
      const found = nodes.find((node) => {
        const its = node.name?.value ?? "";
        return !node.ignored && (typeof name === "string" ? its === name : name.test(its));
      });
      if (!found) {
        const names = nodes.map((node) => node.name?.value).join(" | ");
        throw new Error(`no ${role} named ${name}; there are: ${names}`);
      }
      const { object } = (await send("DOM.resolveNode", {
        backendNodeId: found.backendDOMNodeId,
      })) as { object: { objectId: string } };
      const { result } = (await send("Runtime.callFunctionOn", {
        objectId: object.objectId,
        returnByValue: true,
        functionDeclaration: `function () {
          this.scrollIntoView({ block: "nearest", inline: "nearest" });
          const box = this.getBoundingClientRect();
          return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
        }`,
      })) as { result: { value: { x: number; y: number } } };
      for (const type of ["mousePressed", "mouseReleased"]) {
        await send("Input.dispatchMouseEvent", {
          type,
          ...result.value,
          button: "left",
          clickCount: 1,
        });
      }
    },
    async key(key) {
      const code = KEYS[key] ?? key.toUpperCase().charCodeAt(0);
      const text = key === "Enter" ? "\r" : key.length === 1 ? key : "";
      await send("Input.dispatchKeyEvent", {
        type: text ? "keyDown" : "rawKeyDown",
        key,
        windowsVirtualKeyCode: code,
        ...(text ? { text } : {}),
      });
      await send("Input.dispatchKeyEvent", { type: "keyUp", key, windowsVirtualKeyCode: code });
    },
    async screenshot() {
      const { data } = (await send("Page.captureScreenshot")) as { data: string };
      return Buffer.from(data, "base64");
    },
  };

  return {
    page,
    async tabs() {
      const { targetInfos } = (await call("Target.getTargets")) as {
        targetInfos: { targetId: string; type: string; url: string }[];
      };
      return targetInfos
        .filter((one) => one.type === "page" && one.targetId !== targetId)
        .map((one) => one.url);
    },
    async close() {
      socket.close();
      child.kill("SIGKILL");
      await exited;
      rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
    },
  };
}
