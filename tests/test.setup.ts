/// <reference types="vite/client" />
// Every Convex function module, for convexTest(schema, modules).
// Matches files with a single extension, so *.test.ts is excluded.
export const modules = import.meta.glob("../convex/**/!(*.*.*)*.*s");
