"use node";
// Nothing imports this file. It exists so Convex installs the gRPC peers that
// @photon-ai/advanced-imessage loads dynamically. Without a static import,
// convex.json `node.externalPackages` entries are silently never installed.
// Source: @spectrum-ts/convex README (npm), section "Sending".
export * as _grpcJs from "@grpc/grpc-js";
export * as _niceGrpc from "nice-grpc";
export * as _niceGrpcCommon from "nice-grpc-common";
