/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as http from "../http.js";
import type * as lib_spectrumSignature from "../lib/spectrumSignature.js";
import type * as spikes_grpcPeers from "../spikes/grpcPeers.js";
import type * as spikes_mastraAgent from "../spikes/mastraAgent.js";
import type * as spikes_photonSend from "../spikes/photonSend.js";
import type * as spikes_photonWebhook from "../spikes/photonWebhook.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  http: typeof http;
  "lib/spectrumSignature": typeof lib_spectrumSignature;
  "spikes/grpcPeers": typeof spikes_grpcPeers;
  "spikes/mastraAgent": typeof spikes_mastraAgent;
  "spikes/photonSend": typeof spikes_photonSend;
  "spikes/photonWebhook": typeof spikes_photonWebhook;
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

export declare const components: {};
