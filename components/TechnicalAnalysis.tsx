import { formatChangePercent, formatPrice, getChangeColorClass } from "@/lib/utils";

type TechnicalSummaryData = {
  symbol: string;
  currentPrice?: number;
  changePercent?: number;
  dayLow?: number;
  dayHigh?: number;
  prevClose?: number;
  week52High?: number;
  week52Low?: number;
  beta?: number;
  avgVol10D?: number;
  return5D?: number;
  return13W?: number;
  return52W?: number;
  returnYTD?: number;
  recommendation: {
    period: string;
    strongBuy: number;
    buy: number;
    hold: number;
    sell: number;
    strongSell: number;
  } | null;
};

function getConsensusLabel(rec: NonNullable<TechnicalSummaryData["recommendation"]>) {
  const bullish = rec.strongBuy + rec.buy;
  const bearish = rec.sell + rec.strongSell;
  const total = bullish + rec.hold + bearish;
  if (total === 0) return { label: "Neutral", color: "text-gray-300" };
  const score = (rec.strongBuy * 2 + rec.buy - rec.sell - rec.strongSell * 2) / total;
  if (score >= 0.8) return { label: "Strong Buy", color: "text-green-400" };
  if (score >= 0.25) return { label: "Buy", color: "text-green-500" };
  if (score <= -0.8) return { label: "Strong Sell", color: "text-red-400" };
  if (score <= -0.25) return { label: "Sell", color: "text-red-500" };
  return { label: "Hold", color: "text-yellow-400" };
}

const TechnicalAnalysis = ({ data }: { data: TechnicalSummaryData | null }) => {
  if (!data) {
    return (
      <div className="bg-gray-800 border border-gray-600 rounded-lg p-6 text-center text-gray-500">
        Technical summary unavailable for this symbol.
      </div>
    );
  }

  const rec = data.recommendation;
  const totalAnalysts = rec
    ? rec.strongBuy + rec.buy + rec.hold + rec.sell + rec.strongSell
    : 0;
  const consensus = rec ? getConsensusLabel(rec) : null;

  const has52WRange =
    data.currentPrice !== undefined &&
    data.week52Low !== undefined &&
    data.week52High !== undefined &&
    data.week52High > data.week52Low;

  const rangePercent = has52WRange
    ? Math.min(
        100,
        Math.max(
          0,
          ((data.currentPrice! - data.week52Low!) /
            (data.week52High! - data.week52Low!)) *
            100
        )
      )
    : 50;

  const returns = [
    { label: "5D", value: data.return5D },
    { label: "13W", value: data.return13W },
    { label: "52W", value: data.return52W },
    { label: "YTD", value: data.returnYTD },
  ];

  return (
    <div className="bg-gray-800 border border-gray-600 rounded-lg p-5 space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-semibold text-gray-100">
            Technical &amp; Analyst Summary
          </h3>
          <p className="text-xs text-gray-500">
            {data.symbol} Market Consensus &amp; Momentum
          </p>
        </div>
        {consensus && (
          <span
            className={`px-3 py-1 rounded-full text-sm font-semibold bg-gray-700 border border-gray-600 ${consensus.color}`}
          >
            {consensus.label}
          </span>
        )}
      </div>

      {rec && totalAnalysts > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs text-gray-400">
            <span>Analyst Ratings ({totalAnalysts})</span>
            <span>Period: {rec.period}</span>
          </div>
          <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-gray-700">
            {rec.strongBuy > 0 && (
              <div
                style={{ width: `${(rec.strongBuy / totalAnalysts) * 100}%` }}
                className="bg-emerald-500"
                title={`Strong Buy: ${rec.strongBuy}`}
              />
            )}
            {rec.buy > 0 && (
              <div
                style={{ width: `${(rec.buy / totalAnalysts) * 100}%` }}
                className="bg-green-500"
                title={`Buy: ${rec.buy}`}
              />
            )}
            {rec.hold > 0 && (
              <div
                style={{ width: `${(rec.hold / totalAnalysts) * 100}%` }}
                className="bg-yellow-500"
                title={`Hold: ${rec.hold}`}
              />
            )}
            {rec.sell > 0 && (
              <div
                style={{ width: `${(rec.sell / totalAnalysts) * 100}%` }}
                className="bg-orange-500"
                title={`Sell: ${rec.sell}`}
              />
            )}
            {rec.strongSell > 0 && (
              <div
                style={{ width: `${(rec.strongSell / totalAnalysts) * 100}%` }}
                className="bg-red-500"
                title={`Strong Sell: ${rec.strongSell}`}
              />
            )}
          </div>
          <div className="flex justify-between text-xs text-gray-400">
            <span className="text-green-400">
              Buy: {rec.strongBuy + rec.buy}
            </span>
            <span className="text-yellow-400">Hold: {rec.hold}</span>
            <span className="text-red-400">
              Sell: {rec.sell + rec.strongSell}
            </span>
          </div>
        </div>
      )}

      {has52WRange && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs text-gray-400">
            <span>52W Low: {formatPrice(data.week52Low!)}</span>
            <span>52W High: {formatPrice(data.week52High!)}</span>
          </div>
          <div className="relative h-2 rounded-full bg-gray-700">
            <div
              style={{ width: `${rangePercent}%` }}
              className="h-full rounded-full bg-yellow-500"
            />
          </div>
        </div>
      )}

      <div className="grid grid-cols-4 gap-2">
        {returns.map((item) => (
          <div
            key={item.label}
            className="bg-gray-700/60 border border-gray-600 rounded p-2.5 text-center"
          >
            <div className="text-xs text-gray-400">{item.label}</div>
            <div
              className={`text-sm font-semibold mt-0.5 ${getChangeColorClass(
                item.value
              )}`}
            >
              {item.value !== undefined ? formatChangePercent(item.value) : "N/A"}
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-3 pt-1 text-sm border-t border-gray-700">
        <div className="flex justify-between">
          <span className="text-gray-400">Day Range</span>
          <span className="text-gray-200 font-medium">
            {data.dayLow !== undefined && data.dayHigh !== undefined
              ? `${formatPrice(data.dayLow)} - ${formatPrice(data.dayHigh)}`
              : "N/A"}
          </span>
        </div>
        <div className="flex justify-between">
          <span className="text-gray-400">Prev Close</span>
          <span className="text-gray-200 font-medium">
            {data.prevClose !== undefined ? formatPrice(data.prevClose) : "N/A"}
          </span>
        </div>
        <div className="flex justify-between">
          <span className="text-gray-400">Beta</span>
          <span className="text-gray-200 font-medium">
            {data.beta !== undefined ? data.beta.toFixed(2) : "N/A"}
          </span>
        </div>
        <div className="flex justify-between">
          <span className="text-gray-400">10D Avg Vol</span>
          <span className="text-gray-200 font-medium">
            {data.avgVol10D !== undefined ? `${data.avgVol10D.toFixed(2)}M` : "N/A"}
          </span>
        </div>
      </div>
    </div>
  );
};

export default TechnicalAnalysis;
