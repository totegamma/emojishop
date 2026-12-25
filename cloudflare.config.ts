import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./worker/index.ts" with { type: "cf-worker" };

export default defineConfig(({ mode }) => ({
  worker: {
    name: "emojishop",
    entrypoint,
    compatibilityDate: "2026-12-17",
    observability: {
      enabled: true
    },
    assets: {
      notFoundHandling: "single-page-application",
      runWorkerFirst: ["/api/*", "/auth/*", "/images/*"]
    },
    domains: ["emojishop.worldfile.cc"],
    env: {
      DB: bindings.d1({ id: "003ce37d-8c0f-4a5b-9138-4c6891ea2751", name: "emojishop" }),
      BUCKET: bindings.r2({ name: "concrnt-emojis" }),
      PUBLIC_BASE: bindings.text(mode === "development" ? "http://localhost:5180/images" : "https://emojis.worldfile.cc")
    }
  }
}));
