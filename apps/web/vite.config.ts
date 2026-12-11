import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    // Same-origin /api in dev, mirroring CloudFront routing /api/* to API Gateway in AWS.
    proxy: { '/api': 'http://localhost:8787' },
  },
});
