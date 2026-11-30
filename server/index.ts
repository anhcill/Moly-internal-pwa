import { buildServer } from './app.js';
import { loadConfig } from './config.js';

const config = loadConfig();
const app = await buildServer({ config });

try {
  await app.listen({ port: config.port, host: config.host });
  console.log(`MOLY PWA BFF listening on http://${config.host}:${config.port}`);
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
