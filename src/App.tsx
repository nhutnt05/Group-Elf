import { useRoute } from "@/lib/router";
import { BoardPage } from "@/pages/BoardPage";
import { Landing } from "@/pages/Landing";
import { SantaPage } from "@/pages/SantaPage";

// Routes (docs/04 §1): /, /g/:shareToken (?me=), /santa/:revealToken.
export default function App() {
  const route = useRoute();
  switch (route.page) {
    case "landing":
      return <Landing />;
    case "board":
      return <BoardPage key={route.shareToken} shareToken={route.shareToken} />;
    case "santa":
      return <SantaPage revealToken={route.revealToken} />;
    case "notFound":
      return (
        <div className="flex min-h-screen items-center justify-center bg-canvas px-6 text-center text-ink">
          <div>
            <h1 className="text-2xl font-bold">There's no page here</h1>
            <a href="/" className="mt-4 inline-block font-medium text-ink underline underline-offset-4">
              Go to GroupElf
            </a>
          </div>
        </div>
      );
  }
}
