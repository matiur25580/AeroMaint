import { app } from './app.js';
import { connectToDatabase, disconnectFromDatabase } from './config/database.js';
import { env } from './config/env.js';

async function startServer(): Promise<void> {
  await connectToDatabase();

  const server = app.listen(env.PORT, () => {
    console.info(`AeroMaint API listening on port ${env.PORT}`);
  });

  const shutdown = async (signal: string): Promise<void> => {
    console.info(`${signal} received; shutting down gracefully`);
    server.close(async (error) => {
      if (error) {
        console.error('HTTP server shutdown failed:', error);
        process.exitCode = 1;
      }
      await disconnectFromDatabase();
      process.exit();
    });
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

startServer().catch((error: unknown) => {
  console.error('Failed to start AeroMaint API:', error);
  process.exit(1);
});
