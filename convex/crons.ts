import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// docs/02 §6: re-send outbox rows still pending 30 s after they were due.
crons.interval("outbox retry", { minutes: 1 }, internal.outbox.retry, {});

export default crons;
