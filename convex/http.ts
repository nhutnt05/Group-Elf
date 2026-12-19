import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { photonWebhook } from "./spikes/photonWebhook";

const http = httpRouter();

// docs/02 §5: liveness check for deploys and uptime monitors.
http.route({
  path: "/health",
  method: "GET",
  handler: httpAction(async () => {
    return new Response(JSON.stringify({ ok: true, time: Date.now() }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }),
});

// Day-1 gate spike (G1–G3). Replaced by the real ingest in Day 2 / P2.1;
// the path stays the same so the Photon webhook registration doesn't change.
http.route({
  path: "/photon/webhook",
  method: "POST",
  handler: photonWebhook,
});

export default http;
