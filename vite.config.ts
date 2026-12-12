import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// 本地预览「待上传」的新图（只在 npm run dev 时有，不进线上构建）：
// 读 ~/Codex/02_个人网站/姿势参考素材/*/poses.json 里还没有 "uploaded" 的批次（skill pose-atlas-import 生成），
// GET /__pending/list 返回这些姿势，图片从 /__pending/<批次文件夹>/<文件> 读。
const MATERIAL = path.join(os.homedir(), 'Codex/02_个人网站/姿势参考素材');
function pendingPoses(): Plugin {
  return {
    name: 'pending-poses',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__pending', (req, res, next) => {
        const url = decodeURIComponent((req.url || '/').split('?')[0]);
        if (url === '/list') {
          const out: unknown[] = [];
          if (existsSync(MATERIAL)) for (const d of readdirSync(MATERIAL)) {
            const f = path.join(MATERIAL, d, 'poses.json');
            if (!existsSync(f)) continue;
            try {
              const spec = JSON.parse(readFileSync(f, 'utf8'));
              if (spec.uploaded) continue;
              for (const p of spec.poses || []) out.push({ ...p, batch: d, image_url: `/__pending/${encodeURIComponent(d)}/${encodeURIComponent(p.file)}` });
            } catch { /* 写到一半的 json 先跳过 */ }
          }
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          res.end(JSON.stringify(out));
          return;
        }
        const file = path.join(MATERIAL, url);
        if (!file.startsWith(MATERIAL + path.sep) || !existsSync(file)) return next();
        const type = ({ '.webp': 'image/webp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png' } as Record<string, string>)[path.extname(file).toLowerCase()];
        if (!type) return next();
        res.setHeader('Content-Type', type);
        res.end(readFileSync(file));
      });
    },
  };
}

// Project Pages URL: https://<username>.github.io/pose-atlas/
export default defineConfig({
  plugins: [react(), pendingPoses()],
  base: process.env.GITHUB_PAGES === 'true' ? '/pose-atlas/' : '/',
});
