import { connect, disconnect } from "../src/db/connection.js";
import { isEmpty } from "../src/services/backup.js";
import { loadDemoData } from "../src/services/demo.js";
await connect();
if (await isEmpty()) {
  await loadDemoData({ id: "seed", name: "Sample data", role: "OWNER" });
  console.log("Sample data added.");
} else console.log("There is already data here, so nothing was added. Run `npm run db:reset` first if you want to start over.");
await disconnect();
