// Tipos e utilidades do servidor HTTP (sem framework: node:http).

import type { IncomingMessage, ServerResponse } from "node:http";

export type Ctx = {
  req: IncomingMessage;
  res: ServerResponse;
  url: URL;
  body: any;
  params: Record<string, string>;
};

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export const bad = (m: string) => new HttpError(400, m);
export const missing = (m = "não encontrado") => new HttpError(404, m);

export type Binary = { __binary: true; bytes: Buffer; mime: string; name?: string };
export const binary = (bytes: Buffer, mime: string, name?: string): Binary => ({
  __binary: true,
  bytes,
  mime,
  name,
});
export const isBinary = (v: unknown): v is Binary => Boolean(v && (v as Binary).__binary);

export type Route = { method: string; path: RegExp; run: (c: Ctx) => Promise<unknown> | unknown };
export const route = (method: string, path: RegExp, run: Route["run"]): Route => ({ method, path, run });

export const need = <T>(value: T | null | undefined, msg: string): T => {
  if (value === null || value === undefined || value === "") throw bad(msg);
  return value;
};

export const intParam = (v: string | null | undefined, fallback: number) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
};
