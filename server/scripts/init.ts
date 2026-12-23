import { connect, disconnect } from "../src/db/connection.js";
await connect();
console.log("MongoDB is connected. Collections and indexes are ready.");
await disconnect();
