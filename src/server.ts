import { buildApplication } from './container';
import { ConfigError, loadConfig, loadEnvFile } from './config';
import { createLogger } from './shared/lib/logger';

const SHUTDOWN_GRACE_MS = 10_000;
const EXIT_SUCCESS = 0;
const EXIT_FAILURE = 1;

function start(): void {
  loadEnvFile();
  const config = loadConfig();
  const logger = createLogger(config.log);
  const app = buildApplication(config, logger);
  const fail = (message: string) => (error: unknown) => {
    logger.fatal({ err: error }, message);
    process.exit(EXIT_FAILURE);
  };
  const server = app.listen(config.port, (error) => {
    if (error !== undefined) {
      fail('HTTP server failed to start')(error);
      return;
    }
    logger.info({ port: config.port, env: config.nodeEnv }, 'Order splitter API listening');
  });
  server.on('error', fail('HTTP server failed'));
  process.on('unhandledRejection', fail('Unhandled promise rejection'));
  process.on('uncaughtException', fail('Uncaught exception'));

  let shuttingDown = false;
  const shutdown = (signal: NodeJS.Signals): void => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    logger.info({ signal }, 'Shutting down: no new connections, draining in-flight requests');
    setTimeout(() => process.exit(EXIT_FAILURE), SHUTDOWN_GRACE_MS).unref();
    server.close((error) => {
      if (error !== undefined) {
        logger.error({ err: error }, 'Error while closing the HTTP server');
      }
      process.exit(error === undefined ? EXIT_SUCCESS : EXIT_FAILURE);
    });
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

try {
  start();
} catch (error) {
  const message = error instanceof ConfigError ? error.message : String(error);
  process.stderr.write(`Failed to start: ${message}\n`);
  process.exit(EXIT_FAILURE);
}
