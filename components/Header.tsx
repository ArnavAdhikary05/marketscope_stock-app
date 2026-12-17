import Link from "next/link";
import Image from "next/image";
import NavItems from "@/components/NavItems";
import UserDropdown from "@/components/UserDropdown";
import {searchStocks} from "@/lib/actions/finnhub.actions";
import {getWatchlistSymbols} from "@/lib/actions/watchlist.actions";

const Header = async ({ user }: { user: User }) => {
    const [rawStocks, watchlistSymbols] = await Promise.all([
        searchStocks(),
        getWatchlistSymbols(),
    ]);
    const watchlistSet = new Set(watchlistSymbols);
    const initialStocks = rawStocks.map((s) => ({
        ...s,
        isInWatchlist: watchlistSet.has(s.symbol.toUpperCase()),
    }));

    return (
        <header className="sticky top-0 header">
            <div className="container header-wrapper">
                <Link href="/">
                    <Image src="/assets/icons/logo.svg" alt="Market Scope logo" width={175} height={32} className="h-8 w-auto cursor-pointer" />
                </Link>
                <nav className="hidden sm:block">
                    <NavItems initialStocks={initialStocks} />
                </nav>

                <UserDropdown user={user} initialStocks={initialStocks} />
            </div>
        </header>
    )
}
export default Header
