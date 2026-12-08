// 在 Docker 容器裡執行轉檔工具(D-0008:本機的 .NET 與未簽章執行檔可能被「智慧型應用程式控制」擋下)。
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const IMAGE = 'hd-models';
const here = fileURLToPath(new URL('.', import.meta.url));

function docker(args, opts = {}) {
  // Git Bash 會改寫看起來像路徑的參數(/work → C:/Program Files/Git/work),關掉
  const r = spawnSync('docker', args, {
    stdio: opts.capture ? ['ignore', 'pipe', 'inherit'] : 'inherit',
    encoding: 'utf8',
    env: { ...process.env, MSYS_NO_PATHCONV: '1' },
    maxBuffer: 1 << 28,
  });
  if (r.error) throw new Error(`無法執行 docker:${r.error.message}(要先安裝並啟動 Docker Desktop)`);
  if (r.status !== 0) throw new Error(`docker ${args[0]} 失敗(結束代碼 ${r.status})`);
  return r.stdout;
}

/** 建置轉檔映像檔。Dockerfile 或 C# 原始碼沒變時 Docker 會用快取,幾秒就好。 */
export function buildImage() {
  docker(['build', '-q', '-t', IMAGE, here]);
}

/**
 * @param {{ remake: string, work: string, usmapDir: string }} mounts
 * @param {string[]} cmd 容器裡要執行的指令
 */
export function run(mounts, cmd, opts = {}) {
  return docker(
    [
      'run', '--rm',
      '-v', `${resolve(mounts.remake)}:/remake:ro`,
      '-v', `${resolve(mounts.work)}:/work`,
      '-v', `${resolve(mounts.usmapDir)}:/usmap:ro`,
      IMAGE, ...cmd,
    ],
    opts,
  );
}

/** 執行 C# 的讀檔工具:list / json / gltf */
export function extract(mounts, ...args) {
  return run(mounts, ['dotnet', '/app/Extract.dll', ...args], { capture: true });
}
