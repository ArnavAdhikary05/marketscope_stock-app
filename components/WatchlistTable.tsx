"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { BellPlus, Trash2 } from "lucide-react";
import { getChangeColorClass } from "@/lib/utils";
import { removeFromWatchlist } from "@/lib/actions/watchlist.actions";
import AlertModal from "@/components/AlertModal";
import { toast } from "sonner";

const WatchlistTable = ({ watchlist }: WatchlistTableProps) => {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [selectedStock, setSelectedStock] = useState<SelectedStock | null>(null);
  const [alertOpen, setAlertOpen] = useState(false);

  const handleRemove = (e: React.MouseEvent, symbol: string) => {
    e.stopPropagation();
    if (isPending) return;

    startTransition(async () => {
      const res = await removeFromWatchlist(symbol);
      if (!res?.success) {
        toast.error(res?.error || "Failed to remove stock");
        return;
      }
      toast.success(`${symbol} removed from Watchlist`);
      router.refresh();
    });
  };

  const handleAddAlert = (e: React.MouseEvent, stock: StockWithData) => {
    e.stopPropagation();
    setSelectedStock({
      symbol: stock.symbol,
      company: stock.company,
      currentPrice: stock.currentPrice,
    });
    setAlertOpen(true);
  };

  return (
    <>
      <div className="watchlist-table overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="table-header-row">
              <th className="py-3 px-4 table-header">Company</th>
              <th className="py-3 px-4 table-header">Symbol</th>
              <th className="py-3 px-4 table-header">Price</th>
              <th className="py-3 px-4 table-header">Change</th>
              <th className="py-3 px-4 table-header">Market Cap</th>
              <th className="py-3 px-4 table-header">P/E Ratio</th>
              <th className="py-3 px-4 table-header">Alert</th>
              <th className="py-3 px-4 table-header text-right">Action</th>
            </tr>
          </thead>
          <tbody>
            {watchlist.map((stock) => (
              <tr
                key={stock.symbol}
                onClick={() => router.push(`/stocks/${stock.symbol}`)}
                className="table-row"
              >
                <td className="py-4 px-4 table-cell">{stock.company}</td>
                <td className="py-4 px-4 table-cell font-mono text-gray-300">
                  {stock.symbol}
                </td>
                <td className="py-4 px-4 table-cell">
                  {stock.priceFormatted || "N/A"}
                </td>
                <td
                  className={`py-4 px-4 table-cell ${getChangeColorClass(
                    stock.changePercent
                  )}`}
                >
                  {stock.changeFormatted || "N/A"}
                </td>
                <td className="py-4 px-4 table-cell">
                  {stock.marketCap || "N/A"}
                </td>
                <td className="py-4 px-4 table-cell">
                  {stock.peRatio || "N/A"}
                </td>
                <td className="py-4 px-4 table-cell">
                  <button
                    type="button"
                    onClick={(e) => handleAddAlert(e, stock)}
                    className="add-alert"
                  >
                    <BellPlus className="h-4 w-4" />
                    <span>Add Alert</span>
                  </button>
                </td>
                <td className="py-4 px-4 table-cell text-right">
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={(e) => handleRemove(e, stock.symbol)}
                    title={`Remove ${stock.symbol} from watchlist`}
                    aria-label={`Remove ${stock.symbol} from watchlist`}
                    className="p-2 rounded-full hover:bg-red-600/15 cursor-pointer transition-colors"
                  >
                    <Trash2 className="trash-icon" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <AlertModal
        open={alertOpen}
        setOpen={setAlertOpen}
        action="create"
        alertData={
          selectedStock
            ? {
                symbol: selectedStock.symbol,
                company: selectedStock.company,
                alertName: `${selectedStock.symbol} Price Alert`,
                alertType: "upper",
                threshold: selectedStock.currentPrice
                  ? selectedStock.currentPrice.toFixed(2)
                  : "",
              }
            : undefined
        }
      />
    </>
  );
};

export default WatchlistTable;
