import { defineConfig, type Plugin } from 'vite';
import type { ApiRequest, ApiResponse } from './api/ai/_shared';
import { handleChronicle } from './api/ai/chronicle';
import { handlePoemToScene } from './api/ai/poem-to-scene';

function createLocalAiApiPlugin(): Plugin {
  const handleMiddleware = (
    req: unknown,
    res: unknown,
    next: () => void,
  ): void => {
    const rawUrl = (req as { url?: string }).url;
    const pathname = (rawUrl || '').split('?')[0];
    if (pathname === '/api/ai/poem-to-scene') {
      void handlePoemToScene(
        req as unknown as ApiRequest,
        res as unknown as ApiResponse,
      );
      return;
    }
    if (pathname === '/api/ai/chronicle') {
      void handleChronicle(
        req as unknown as ApiRequest,
        res as unknown as ApiResponse,
      );
      return;
    }
    next();
  };

  return {
    name: 'jiangnan-local-ai-api',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        handleMiddleware(req, res, next);
      });
    },
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        handleMiddleware(req, res, next);
      });
    },
  };
}

export default defineConfig({
  plugins: [createLocalAiApiPlugin()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('/node_modules/three/')) return;
          if (id.endsWith('/controls/OrbitControls.js')) return 'vendor-orbit-controls';
          // Follow Three's own core/renderer boundary without pulling business code into vendor.
          if (id.endsWith('/build/three.core.js')) return 'vendor-three-core';
          if (id.endsWith('/build/three.module.js')) return 'vendor-three-renderer';
          return 'vendor-three-addons';
        },
      },
    },
  },
});
