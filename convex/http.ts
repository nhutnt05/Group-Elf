import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { photonWebhook } from "./integrations/photonWebhook";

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

// docs/01 §3: Photon inbound (signature check → hash sender → ingest).
// Same path as the Day-1 spike, so the Photon webhook registration doesn't change.
http.route({
  path: "/photon/webhook",
  method: "POST",
  handler: photonWebhook,
});

export default http;
