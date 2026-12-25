/** The HTTP server: who may ask, and the two things that can be asked. */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import type { Problem } from "../domain/api.js";
import type { PlanarMap } from "../domain/map.js";
import { ReadFailed } from "../domain/read.js";
import type { Viewers } from "../domain/viewers.js";
import { NoViewer } from "../libs/forma.js";
import type { Asset } from "./static.js";

const MOST_BODY = 4_096;

const HEADERS = {
  "Content-Security-Policy":
    "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Cache-Control": "no-store",
};

export interface Services {
  assets: Map<string, Asset>;
  read: () => Promise<PlanarMap>;
  viewers: Viewers;
}

/** A refusal with the status it is answered with. */
class Refused extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

function send(response: ServerResponse, status: number, type: string, body: string | Buffer): void {
  response.writeHead(status, {
    ...HEADERS,
    "Content-Type": type,
    "Content-Length": Buffer.byteLength(body),
  });
  response.end(body);
}

const sendJson = (response: ServerResponse, status: number, value: unknown): void =>
  send(response, status, "application/json; charset=utf-8", JSON.stringify(value));

/**
 * Refuses a request made to another host name, as by a DNS name rebound to this
 * machine, or by a page of another origin.
 */
function guard(request: IncomingMessage, port: number): string {
  const host = request.headers.host?.toLowerCase();
  if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) {
    throw new Refused(403, "This server answers requests for this machine only.");
  }
  const origin = request.headers.origin;
  if (origin !== undefined && origin !== `http://${host}`) {
    throw new Refused(403, "This server answers its own page only.");
  }
  return `http://${host}`;
}

async function body(request: IncomingMessage): Promise<unknown> {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const part of request as AsyncIterable<Buffer>) {
    size += part.length;
    if (size > MOST_BODY) throw new Refused(413, "The request is too large.");
    parts.push(part);
  }
  try {
    return JSON.parse(Buffer.concat(parts).toString("utf8"));
  } catch {
    throw new Refused(400, "The request is not JSON.");
  }
}

/** Opens the viewer of a registered project, whose folder is planar's answer. */
async function open(services: Services, request: unknown): Promise<string> {
  const id =
    typeof request === "object" && request !== null && "project" in request
      ? request.project
      : undefined;
  if (typeof id !== "string") throw new Refused(400, "The request names no project.");
  const map = await services.read();
  const project = map.projects.find((one) => one.id === id);
  if (!project) throw new Refused(404, "planar knows no such project.");
  if (!project.folder_present) throw new Refused(409, "The project's folder is not there.");
  return services.viewers.open(project.folder);
}

async function route(
  services: Services,
  port: number,
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  const origin = guard(request, port);
  const path = (request.url ?? "").split("?", 1)[0] ?? "";
  const method = request.method ?? "";
  const site = request.headers["sec-fetch-site"];
  const foreign = site !== undefined && site !== "same-origin" && site !== "none";

  if (path === "/api/map") {
    if (method !== "GET") throw new Refused(405, "Only GET is accepted here.");
    if (foreign) throw new Refused(403, "This server answers its own page only.");
    return sendJson(response, 200, await services.read());
  }
  if (path === "/api/open") {
    if (method !== "POST") throw new Refused(405, "Only POST is accepted here.");
    if (request.headers.origin !== origin || foreign) {
      throw new Refused(403, "A project is opened from this server's own page only.");
    }
    if (request.headers["content-type"]?.split(";")[0]?.trim() !== "application/json") {
      throw new Refused(415, "Only application/json is accepted here.");
    }
    return sendJson(response, 200, { url: await open(services, await body(request)) });
  }
  const asset = services.assets.get(path);
  if (!asset) throw new Refused(404, "There is nothing here.");
  if (method !== "GET" && method !== "HEAD") throw new Refused(405, "Only GET is accepted here.");
  send(response, 200, asset.type, asset.body);
}

/** A server of the page. The caller listens on the loopback address. */
export function createExplorer(services: Services): Server {
  const server = createServer((request, response) => {
    const { port } = server.address() as AddressInfo;
    route(services, port, request, response).catch((error: unknown) => {
      let status = 500;
      const problem: Problem = { message: "The explorer failed.", said: "" };
      if (error instanceof Refused) {
        status = error.status;
        problem.message = error.message;
      } else if (error instanceof ReadFailed || error instanceof NoViewer) {
        status = 502;
        problem.message = error.message;
        problem.said = error.said;
      } else {
        console.error("planar-explorer:", error);
      }
      if (!response.headersSent) sendJson(response, status, problem);
    });
  });
  return server;
}
