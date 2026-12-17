import { Star } from "lucide-react";
import SearchCommand from "@/components/SearchCommand";
import WatchlistTable from "@/components/WatchlistTable";
import AlertsList from "@/components/AlertsList";
import WatchlistNews from "@/components/WatchlistNews";
import { getWatchlistWithData } from "@/lib/actions/watchlist.actions";
import { getAlerts } from "@/lib/actions/alert.actions";
import { getNews, searchStocks } from "@/lib/actions/finnhub.actions";

export const dynamic = "force-dynamic";

export default async function WatchlistPage() {
  const [watchlist, alerts, rawStocks] = await Promise.all([
    getWatchlistWithData(),
    getAlerts(),
    searchStocks(),
  ]);

  const watchlistSymbols = watchlist.map((item) => item.symbol);
  const watchlistSet = new Set(watchlistSymbols.map((s) => s.toUpperCase()));
  const initialStocks = rawStocks.map((s) => ({
    ...s,
    isInWatchlist: watchlistSet.has(s.symbol.toUpperCase()),
  }));

  if (watchlist.length === 0) {
    return (
      <section className="watchlist-empty-container flex">
        <div className="watchlist-empty">
          <Star className="watchlist-star" />
          <h2 className="empty-title">Your watchlist is empty</h2>
          <p className="empty-description">
            Start building your watchlist by searching for stocks and clicking
            the star icon to add them.
          </p>
          <SearchCommand
            renderAs="button"
            label="Add Stock"
            initialStocks={initialStocks}
          />
        </div>
      </section>
    );
  }

  let news: MarketNewsArticle[] = [];
  try {
    news = await getNews(watchlistSymbols);
  } catch (err) {
    console.error("Failed to fetch watchlist news:", err);
  }

  return (
    <section className="watchlist-container">
      <div className="watchlist">
        <div className="flex items-center justify-between gap-4">
          <h1 className="watchlist-title">Watchlist</h1>
          <SearchCommand
            renderAs="button"
            label="Add Stock"
            initialStocks={initialStocks}
          />
        </div>

        <WatchlistTable watchlist={watchlist} />

        <div className="space-y-4">
          <h2 className="watchlist-title">Watchlist News</h2>
          <WatchlistNews news={news} />
        </div>
      </div>

      <aside className="watchlist-alerts flex">
        <div className="flex items-center justify-between w-full">
          <h2 className="watchlist-title">Alerts</h2>
        </div>
        <AlertsList alertData={alerts} />
      </aside>
    </section>
  );
}
