/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_TTS_ENGINE?: "sglang" | "audiocpp";
  readonly VITE_TTS_MODEL?: string;
  readonly VITE_TTS_SAMPLE_RATE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
