import path from 'node:path'

export default {
  resolve: {
    alias: [
      { find: /^hono$/, replacement: path.resolve(process.cwd(), 'src/index.ts') },
      { find: /^hono\/ssg$/, replacement: path.resolve(process.cwd(), 'src/helper/ssg/index.ts') },
      { find: /^hono\/stream$/, replacement: path.resolve(process.cwd(), 'src/helper/streaming/index.ts') },
      { find: /^hono\/streaming$/, replacement: path.resolve(process.cwd(), 'src/helper/streaming/index.ts') },
      { find: /^hono\/cookie$/, replacement: path.resolve(process.cwd(), 'src/helper/cookie/index.ts') },
      { find: /^hono\/conninfo$/, replacement: path.resolve(process.cwd(), 'src/helper/conninfo/index.ts') },
      { find: /^hono\/ws$/, replacement: path.resolve(process.cwd(), 'src/helper/websocket/index.ts') },
      { find: /^hono\/utils\/(.+)$/, replacement: path.resolve(process.cwd(), 'src/utils/$1.ts') },
      { find: /^hono\/(.+)$/, replacement: path.resolve(process.cwd(), 'src/middleware/$1/index.ts') },
    ],
  },
  test: {
    globals: true,
    environment: 'node',
  },
}
