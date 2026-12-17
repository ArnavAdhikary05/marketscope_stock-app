import Link from "next/link";
import { formatTimeAgo } from "@/lib/utils";

const WatchlistNews = ({ news }: WatchlistNewsProps) => {
  if (!news || news.length === 0) {
    return (
      <div className="bg-gray-800 border border-gray-600 rounded-lg p-6 text-center text-gray-500">
        No recent news available for your watchlist stocks.
      </div>
    );
  }

  return (
    <div className="watchlist-news">
      {news.map((article) => (
        <Link
          key={article.id}
          href={article.url}
          target="_blank"
          rel="noopener noreferrer"
          className="news-item flex flex-col justify-between"
        >
          <div>
            <span className="news-tag">
              {article.related || article.category || "MARKET"}
            </span>
            <h3 className="news-title">{article.headline}</h3>
            <div className="news-meta">
              <span>{article.source}</span>
              <span className="mx-2">•</span>
              <span>{formatTimeAgo(article.datetime)}</span>
            </div>
            <p className="news-summary">{article.summary}</p>
          </div>
          <span className="news-cta">Read More →</span>
        </Link>
      ))}
    </div>
  );
};

export default WatchlistNews;
