import { Layout } from "@/Layout";

// Placeholder until the board and landing page (docs/04) are built on Day 4.
export default function App() {
  return (
    <Layout>
      <div className="container flex grow flex-col items-center justify-center gap-3 py-16 text-center">
        <h2 className="text-3xl font-bold">GroupElf 🎄</h2>
        <p className="max-w-md text-muted-foreground">
          A holiday assistant for your group chat. The shared board is coming
          soon.
        </p>
      </div>
    </Layout>
  );
}
