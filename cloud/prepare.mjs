import { build } from 'esbuild'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

// Build a self-contained module from the same prompt, validation and streaming
// code as the local server. A deployed function can only use its injected key.
await build({
  absWorkingDir: fileURLToPath(new URL('.', import.meta.url)),
  entryPoints: ['../chat-server.js'],
  outfile: 'shared-chat.js',
  platform: 'node',
  target: 'node22',
  format: 'esm',
  bundle: true,
  plugins: [{
    name: 'no-local-credentials',
    setup(builder) {
      // The shared conversation helpers import the local diary UI's data.
      // Drop the unused data module, including the full milestone catalogue.
      builder.onResolve({ filter: /^\.\/journal\.js$/ }, args => ({
        path: resolve(args.resolveDir, args.path), sideEffects: false,
      }))
      builder.onLoad({ filter: /[/\\]openai-key\.js$/ }, () => ({
        contents: 'export const getOpenAIKey = () => ""',
      }))
    },
  }],
})
