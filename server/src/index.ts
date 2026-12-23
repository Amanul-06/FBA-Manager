import { createApp } from "./app.js";
import { connect } from "./db/connection.js";

try {
  await connect();
} catch (e) {
  console.error(`\nCould not connect to MongoDB.\n${(e as Error).message}\n`);
  process.exit(1);
}
const port = Number(process.env.PORT) || 4000;
createApp().listen(port, (e?: Error & { code?: string }) => {
  if (!e) return console.log(`FBA Manager is running at http://localhost:${port}`);
  console.error(e.code === "EADDRINUSE" ? `\nPort ${port} is already in use. Close the other copy of the app, or change PORT in server/.env.\n` : `\n${e.message}\n`);
  process.exit(1);
});
