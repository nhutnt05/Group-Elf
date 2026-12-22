/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as activity from "../activity.js";
import type * as adapters_anchor from "../adapters/anchor.js";
import type * as adapters_assemblyai from "../adapters/assemblyai.js";
import type * as adapters_firecrawl from "../adapters/firecrawl.js";
import type * as adapters_grpcPeers from "../adapters/grpcPeers.js";
import type * as adapters_photon from "../adapters/photon.js";
import type * as adapters_photonWebhook from "../adapters/photonWebhook.js";
import type * as adapters_sentry from "../adapters/sentry.js";
import type * as adapters_supermemory from "../adapters/supermemory.js";
import type * as adapters_treg from "../adapters/treg.js";
import type * as agent_data from "../agent/data.js";
import type * as agent_mastra from "../agent/mastra.js";
import type * as agent_process from "../agent/process.js";
import type * as agent_prompts from "../agent/prompts.js";
import type * as agent_toolSpecs from "../agent/toolSpecs.js";
import type * as agentRuns from "../agentRuns.js";
import type * as board from "../board.js";
import type * as crons from "../crons.js";
import type * as demo from "../demo.js";
import type * as dm from "../dm.js";
import type * as events from "../events.js";
import type * as expenses from "../expenses.js";
import type * as gifts from "../gifts.js";
import type * as groups from "../groups.js";
import type * as http from "../http.js";
import type * as lib_crypto from "../lib/crypto.js";
import type * as lib_facts from "../lib/facts.js";
import type * as lib_gifts from "../lib/gifts.js";
import type * as lib_members from "../lib/members.js";
import type * as lib_money from "../lib/money.js";
import type * as lib_notices from "../lib/notices.js";
import type * as lib_photonPayload from "../lib/photonPayload.js";
import type * as lib_priceRule from "../lib/priceRule.js";
import type * as lib_product from "../lib/product.js";
import type * as lib_quietHours from "../lib/quietHours.js";
import type * as lib_respond from "../lib/respond.js";
import type * as lib_santa from "../lib/santa.js";
import type * as lib_settle from "../lib/settle.js";
import type * as lib_spectrumSignature from "../lib/spectrumSignature.js";
import type * as lib_text from "../lib/text.js";
import type * as lib_treg from "../lib/treg.js";
import type * as lib_voice from "../lib/voice.js";
import type * as lib_when from "../lib/when.js";
import type * as members from "../members.js";
import type * as memories from "../memories.js";
import type * as messages from "../messages.js";
import type * as outbox from "../outbox.js";
import type * as outboxSend from "../outboxSend.js";
import type * as pilot from "../pilot.js";
import type * as priceWatch from "../priceWatch.js";
import type * as priceWatchRun from "../priceWatchRun.js";
import type * as rateLimits from "../rateLimits.js";
import type * as santa from "../santa.js";
import type * as spikes_photonSend from "../spikes/photonSend.js";
import type * as webChat from "../webChat.js";
import type * as wishlist from "../wishlist.js";
import type * as wrapped from "../wrapped.js";
import type * as wrappedRun from "../wrappedRun.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  activity: typeof activity;
  "adapters/anchor": typeof adapters_anchor;
  "adapters/assemblyai": typeof adapters_assemblyai;
  "adapters/firecrawl": typeof adapters_firecrawl;
  "adapters/grpcPeers": typeof adapters_grpcPeers;
  "adapters/photon": typeof adapters_photon;
  "adapters/photonWebhook": typeof adapters_photonWebhook;
  "adapters/sentry": typeof adapters_sentry;
  "adapters/supermemory": typeof adapters_supermemory;
  "adapters/treg": typeof adapters_treg;
  "agent/data": typeof agent_data;
  "agent/mastra": typeof agent_mastra;
  "agent/process": typeof agent_process;
  "agent/prompts": typeof agent_prompts;
  "agent/toolSpecs": typeof agent_toolSpecs;
  agentRuns: typeof agentRuns;
  board: typeof board;
  crons: typeof crons;
  demo: typeof demo;
  dm: typeof dm;
  events: typeof events;
  expenses: typeof expenses;
  gifts: typeof gifts;
  groups: typeof groups;
  http: typeof http;
  "lib/crypto": typeof lib_crypto;
  "lib/facts": typeof lib_facts;
  "lib/gifts": typeof lib_gifts;
  "lib/members": typeof lib_members;
  "lib/money": typeof lib_money;
  "lib/notices": typeof lib_notices;
  "lib/photonPayload": typeof lib_photonPayload;
  "lib/priceRule": typeof lib_priceRule;
  "lib/product": typeof lib_product;
  "lib/quietHours": typeof lib_quietHours;
  "lib/respond": typeof lib_respond;
  "lib/santa": typeof lib_santa;
  "lib/settle": typeof lib_settle;
  "lib/spectrumSignature": typeof lib_spectrumSignature;
  "lib/text": typeof lib_text;
  "lib/treg": typeof lib_treg;
  "lib/voice": typeof lib_voice;
  "lib/when": typeof lib_when;
  members: typeof members;
  memories: typeof memories;
  messages: typeof messages;
  outbox: typeof outbox;
  outboxSend: typeof outboxSend;
  pilot: typeof pilot;
  priceWatch: typeof priceWatch;
  priceWatchRun: typeof priceWatchRun;
  rateLimits: typeof rateLimits;
  santa: typeof santa;
  "spikes/photonSend": typeof spikes_photonSend;
  webChat: typeof webChat;
  wishlist: typeof wishlist;
  wrapped: typeof wrapped;
  wrappedRun: typeof wrappedRun;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  rateLimiter: import("@convex-dev/rate-limiter/_generated/component.js").ComponentApi<"rateLimiter">;
};
