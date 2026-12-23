// Inicia o Vitest pelo caminho canônico do projeto.
//
// No Windows, se o terminal estiver em "d:\..." (letra do disco minúscula, como
// no terminal do VS Code), o Vitest carrega duas cópias de si mesmo
// ("file:///d:/..." e "file:///D:/...") e todos os arquivos falham com
// "Vitest failed to find the runner" ou "Cannot read properties of undefined
// (reading 'config')". Bug conhecido do Vitest 4 e 5:
// https://github.com/vitest-dev/vitest/issues/11872
//
// realpathSync.native devolve o caminho como está no disco ("D:\..."), então o
// Vitest e os testes passam a usar a mesma cópia. Em Linux e macOS nada muda.
// Os argumentos seguem direto para o Vitest: npm test -- tests/core
import { realpathSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

process.chdir(realpathSync.native(process.cwd()));

const cli = fileURLToPath(new URL('../node_modules/vitest/vitest.mjs', import.meta.url));
await import(pathToFileURL(realpathSync.native(cli)).href);
