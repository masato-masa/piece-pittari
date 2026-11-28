import { defineConfig } from 'vite';

// GitHub Pages のプロジェクトページは /piece-pittari/ 配下。本番ビルドだけベースパスを付ける。
export default defineConfig(({ command }) => ({
  base: command === 'build' ? '/piece-pittari/' : '/',
}));
