import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// docs/02 §6: re-send outbox rows still pending 30 s after they were due.
crons.interval("outbox retry", { minutes: 1 }, internal.outbox.retry, {});

// docs/02 §6: re-check watched product prices (Firecrawl, Anchor fallback).
crons.interval("price watch", { hours: 6 }, internal.priceWatchRun.runAll, {});

export default crons;
