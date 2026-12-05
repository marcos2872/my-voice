// Cliente da API /api (SQLite + arquivos no servidor).

export type Voice = {
  id: string;
  name: string;
  description: string;
  type: string;
  lang: string;
  favorite: 0 | 1;
  archived: 0 | 1;
  refText: string;
  refMs: number;
  consentAt: number | null;
  seed: number | null;
  uses: number;
  lastUsedAt: number | null;
  createdAt: number;
  hasRef: 0 | 1;
};

export type Version = {
  id: string;
  kind: "geracao" | "ajuste";
  durMs: number;
  params: Record<string, unknown>;
  seed: number | null;
  current: 0 | 1;
  createdAt: number;
};

export type AudioItem = {
  id: string;
  kind: "simples" | "multi" | "lote";
  title: string;
  text: string;
  projectId: string | null;
  voiceId: string | null;
  meta: Record<string, any>;
  createdAt: number;
  versionId: string;
  durMs: number;
  versions: number;
};

export type AudioDetail = Omit<AudioItem, "versions"> & {
  versions: Version[];
  project: { id: string; name: string } | null;
  voice: { id: string; name: string } | null;
};

export type BatchLine = {
  id: string;
  lineNo: number;
  text: string;
  voiceId: string | null;
  speed: string;
  status: string;
  error: string;
  audioId: string | null;
  durMs: number;
};

export type Batch = {
  id: string;
  name: string;
  projectId: string | null;
  defaultVoiceId: string | null;
  createdAt: number;
  total: number;
  done: number;
  failed: number;
  working: number;
  pending: number;
  status: string;
  lines?: BatchLine[];
};

export type ScriptLine = { id: string; slot: string; text: string; pauseMs: number | null; lineNo: number };

export type Script = {
  id: string;
  name: string;
  projectId: string | null;
  defaultPauseMs: number;
  createdAt: number;
  slots: Record<string, { voiceId?: string; displayName?: string }>;
  lines: ScriptLine[];
  pendings: number[];
  lastError: string;
  audioId: string | null;
  voices?: { id: string; name: string }[];
};

export type ScriptSummary = Omit<Script, "lines" | "slots" | "pendings"> & {
  lineCount: number;
  slotCount: number;
  pendings: number;
  status: string;
};

export type Project = {
  id: string;
  name: string;
  description: string;
  createdAt: number;
  audios: number;
  batches: number;
  scripts: number;
};

export type Prefs = { historyLimit: number };

export type Health = {
  ok: boolean;
  engine: { ok: boolean; detail: string; id: string; model: string; url: string };
  queue: { busy: boolean; pending: number };
  counts: { audios: number; voices: number };
};

const qs = (params: Record<string, string | number | undefined | null>) => {
  const search = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== "") search.set(k, String(v));
  const s = search.toString();
  return s ? `?${s}` : "";
};

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, {
    ...init,
    headers: { "content-type": "application/json", ...(init?.headers || {}) },
  });
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    // proxy/502 devolve HTML: não deixe virar "Unexpected token <"
    if (res.ok) throw new Error(`resposta inválida do servidor (HTTP ${res.status})`);
  }
  if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
  return data as T;
}

const send = <T>(method: string) => (path: string, body?: unknown) =>
  req<T>(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });

const post = send<any>("POST");
const patch = send<any>("PATCH");
const del = send<any>("DELETE");

/** amostras de voz já carregadas (sai do cache quando a amostra é trocada) */
const refCache = new Map<string, string>();

export const api = {
  health: () => req<Health>("/health"),
  stats: () => req<{ audios: number; durMs: number; voices: number; projects: number; batches: number; scripts: number }>("/stats"),

  voices: {
    list: (p: { q?: string; sort?: string; favorites?: 0 | 1; archived?: 0 | 1 } = {}) => req<Voice[]>(`/voices${qs(p)}`),
    get: (id: string) => req<Voice>(`/voices/${id}`),
    create: (body: unknown) => post("/voices", body) as Promise<Voice>,
    update: (id: string, body: { ref?: string } & Record<string, unknown>) =>
      (patch(`/voices/${id}`, body) as Promise<Voice>).then((voice) => {
        // amostra trocada: a referência em cache não serve mais
        if (body?.ref) refCache.delete(id);
        return voice;
      }),
    duplicate: (id: string) => post(`/voices/${id}/duplicate`) as Promise<Voice>,
    remove: (id: string) => del(`/voices/${id}`),
    refUrl: (id: string) => `/api/voices/${id}/ref`,
  },

  audios: {
    list: (p: { kind?: string; projectId?: string; voiceId?: string; q?: string; limit?: number } = {}) =>
      req<AudioItem[]>(`/audios${qs(p)}`),
    get: (id: string) => req<AudioDetail>(`/audios/${id}`),
    create: (body: unknown) => post("/audios", body) as Promise<{ id: string; versionId: string; durMs: number }>,
    addVersion: (id: string, body: unknown) =>
      post(`/audios/${id}/versions`, body) as Promise<{ id: string; durMs: number }>,
    update: (id: string, body: unknown) => patch(`/audios/${id}`, body) as Promise<AudioDetail>,
    remove: (id: string) => del(`/audios/${id}`),
    setCurrent: (id: string, versionId: string) => post(`/audios/${id}/versions/${versionId}/current`) as Promise<AudioDetail>,
    wavUrl: (id: string, versionId?: string) => `/api/audios/${id}/wav${qs({ version: versionId })}`,
    mp3Url: (id: string, versionId?: string) => `/api/audios/${id}/mp3${qs({ version: versionId })}`,
  },

  batches: {
    list: (p: { q?: string; status?: string } = {}) => req<Batch[]>(`/batches${qs(p)}`),
    get: (id: string) => req<Batch>(`/batches/${id}`),
    create: (body: unknown) => post("/batches", body) as Promise<Batch>,
    update: (id: string, body: unknown) => patch(`/batches/${id}`, body) as Promise<Batch>,
    remove: (id: string) => del(`/batches/${id}`),
    addLine: (id: string, body: unknown) => post(`/batches/${id}/lines`, body) as Promise<BatchLine[]>,
    updateLine: (id: string, lineId: string, body: unknown) =>
      patch(`/batches/${id}/lines/${lineId}`, body) as Promise<BatchLine[]>,
    removeLine: (id: string, lineId: string) => del(`/batches/${id}/lines/${lineId}`) as Promise<BatchLine[]>,
    reorder: (id: string, ids: string[]) => post(`/batches/${id}/lines/reorder`, { ids }) as Promise<BatchLine[]>,
    regenerate: (id: string, lineId: string) =>
      post(`/batches/${id}/lines/${lineId}/regenerate`) as Promise<BatchLine[]>,
    generate: (id: string) => post(`/batches/${id}/generate`) as Promise<Batch>,
    zipUrl: (id: string) => `/api/batches/${id}/zip`,
  },

  scripts: {
    list: () => req<ScriptSummary[]>("/scripts"),
    get: (id: string) => req<Script>(`/scripts/${id}`),
    create: (body: unknown) => post("/scripts", body) as Promise<Script>,
    update: (id: string, body: unknown) => patch(`/scripts/${id}`, body) as Promise<Script>,
    remove: (id: string) => del(`/scripts/${id}`),
    generate: (id: string) => post(`/scripts/${id}/generate`) as Promise<{ queued: boolean }>,
  },

  projects: {
    list: () => req<Project[]>("/projects"),
    create: (body: unknown) => post("/projects", body) as Promise<Project>,
    update: (id: string, body: unknown) => patch(`/projects/${id}`, body) as Promise<Project>,
    remove: (id: string) => del(`/projects/${id}`),
  },

  prefs: {
    get: () => req<Prefs>("/prefs"),
    put: (body: Partial<Prefs>) => req<Prefs>("/prefs", { method: "PUT", body: JSON.stringify(body) }),
  },
};

/** referência de voz como data URL (o motor recebe base64) */
export async function voiceReference(voiceId: string, text: string) {
  let dataUrl = refCache.get(voiceId);
  if (!dataUrl) {
    const res = await fetch(api.voices.refUrl(voiceId));
    if (!res.ok) throw new Error("não consegui carregar a amostra da voz");
    dataUrl = await blobToDataUrl(await res.blob());
    refCache.set(voiceId, dataUrl);
  }
  return { dataUrl, text };
}

export const blobToDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
