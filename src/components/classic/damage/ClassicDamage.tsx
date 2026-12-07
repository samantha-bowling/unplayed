import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { useUserGames } from '@/hooks/use-user-games';
import { useUnifiedSpendingDataV2 } from '@/hooks/useUnifiedSpendingDataV2';
import { buildInventory } from '@/store/data/inventory';
import { useStoreSales } from '@/store/data/useStoreSales';
import { genreStats } from '@/lib/library-stats';
import { priciestSealed, receipt, usd } from '@/lib/damage';
import SteamLoader from '@/components/SteamLoader';
import { Art } from '../today/TodayPanels';
import { BarRow, Label, PageTitle, TabPanel, steamPage } from '../parts';
import { PlayOrTonight } from '../PlayOrTonight';

/**
 * Classic v2's The Damage (board V2Damage): the library at today's Steam prices (games.price_cents,
 * the current list price), never what was paid. Worked out from the games that count, so it matches
 * the header. ON SALE TODAY uses the store's get-sales (Steam's discount right now).
 */

/** The receipt rows: label on the left, amount on the right. */
function Line({ label, value }: { label: string; value?: string }) {
  return (
    <div className="flex justify-between gap-2.5">
      <span>{label}</span>
      <span className="whitespace-nowrap">{value ?? ''}</span>
    </div>
  );
}

export default function ClassicDamage() {
  const { user } = useAuth();
  const { data: rows, isLoading } = useUserGames();
  const inv = useMemo(() => buildInventory(rows ?? []), [rows]);
  const sales = useStoreSales(inv, false);
  const { data: spending } = useUnifiedSpendingDataV2();
  const r = useMemo(() => receipt(inv.counted, sales.available ? sales.byAppId : null), [inv, sales.available, sales.byAppId]);
  const pricey = useMemo(() => priciestSealed(inv.counted), [inv]);
  const genres = useMemo(() => genreStats(inv.counted).slice(0, 6), [inv]);

  let body: JSX.Element;
  if (!user) {
    body = (
      <p className="m-0 text-[#C9D1C9]">
        The damage report is for members.{' '}
        <Link to="/auth" className="font-bold text-unplayed-mint hover:text-unplayed-amber">
          JOIN ▸
        </Link>
      </p>
    );
  } else if (isLoading && !rows) {
    body = (
      <div className="flex justify-center py-20">
        <SteamLoader message="Totting up the damage..." size="md" variant="secondary" />
      </div>
    );
  } else if (!inv.counted.length) {
    body = (
      <p className="m-0 text-[#C9D1C9]">
        Nothing on the shelves yet.{' '}
        <Link to="/" className="font-bold text-unplayed-mint hover:text-unplayed-amber">
          LINK STEAM ON TODAY ▸
        </Link>
      </p>
    );
  } else {
    const updated = spending?.lastCalculated ? new Date(spending.lastCalculated).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : null;
    body = (
      <>
        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)] lg:gap-10">
          {/* the receipt */}
          <div
            className="-rotate-1 border-[3px] border-black bg-[#F2EEDD] px-5 pb-7 pt-5 font-vt text-[21px] leading-[1.15] text-[#1B1C22] shadow-[6px_6px_0_#000] md:px-6 md:text-2xl"
            style={{
              clipPath:
                'polygon(0 0,100% 0,100% 97%,95% 100%,90% 97%,85% 100%,80% 97%,75% 100%,70% 97%,65% 100%,60% 97%,55% 100%,50% 97%,45% 100%,40% 97%,35% 100%,30% 97%,25% 100%,20% 97%,15% 100%,10% 97%,5% 100%,0 97%)',
            }}
            aria-label="Your library at today's prices"
          >
            <div className="mb-1 text-center font-pixel text-xs">UNPLAYED</div>
            <div className="mb-3 text-center text-lg">LIBRARY VALUE · AT TODAY'S PRICES</div>
            <Line label={`${r.games.toLocaleString()} GAMES ON THE SHELF`} />
            <Line label={`${r.priced.toLocaleString()} WITH A PRICE TAG`} value={usd(r.pricedCents)} />
            <Line label={`${r.unpriced.toLocaleString()} FREE OR DELISTED`} value={usd(0)} />
            <Line label="AVG PRICE PER GAME" value={usd(r.avgCents)} />
            <div className="my-1.5 border-t-2 border-dashed border-[#8a8678]" />
            <Line label={`SEALED, NEVER OPENED (${r.sealed.toLocaleString()})`} value={usd(r.sealedCents)} />
            {r.onSale && r.onSale.count > 0 && <Line label={`ON SALE TODAY: ${r.onSale.count.toLocaleString()} SEALED`} value={`${usd(r.onSale.offCents)} OFF`} />}
            {r.perHourCents != null && <Line label="PER HOUR ACTUALLY PLAYED" value={usd(r.perHourCents)} />}
            <div className="mt-3.5 flex justify-between border-t-[3px] border-[#1B1C22] pt-2 text-[30px] md:text-[34px]">
              <span>SITTING THERE</span>
              <span className="text-[#C2321E]">{usd(r.sealedCents, true)}</span>
            </div>
            <div className="mt-2.5 text-center text-lg">THANK YOU FOR NOT PLAYING</div>
          </div>

          <div className="flex flex-col gap-8">
            <TabPanel tab="PRICIEST SEALED" color="bg-[#FF3C38]">
              <p className="m-0 text-xs text-[#A8B2A8]">Your priciest backlog investments, waiting to be played.</p>
              {pricey.length ? (
                pricey.map((i) => (
                  <div key={i.key} className="flex min-h-[44px] items-center gap-2.5 border-b-2 border-dotted border-[#2E352F] text-[13px] font-bold">
                    <span aria-hidden="true" className="block h-[26px] w-[56px] flex-none overflow-hidden border-2 border-black bg-[repeating-linear-gradient(135deg,#3B3A2A_0_6px,#46452F_6px_12px)]">
                      <Art item={i} wide className="h-full w-full object-cover" />
                    </span>
                    <a href={steamPage(i.appId)} target="_blank" rel="noopener noreferrer" className="min-w-0 flex-1 truncate text-[#E8EDE8] hover:text-unplayed-amber">
                      {i.title.toUpperCase()}
                    </a>
                    <span className="text-unplayed-amber">{usd(i.priceCents ?? 0)}</span>
                    <PlayOrTonight item={i} look="link" play="whitespace-nowrap text-unplayed-mint hover:text-unplayed-amber" tonight="text-[13px]" />
                  </div>
                ))
              ) : (
                <p className="m-0 text-sm text-[#A8B2A8]">Nothing sealed with a price tag. Impressive.</p>
              )}
            </TabPanel>
            <TabPanel tab="WHAT YOU COLLECT" color="bg-unplayed-mint">
              <p className="m-0 text-xs text-[#A8B2A8]">Library composition: games per genre (a game can be in several).</p>
              {genres.map((g) => (
                <BarRow key={g.genre} label={g.genre.toUpperCase()} parts={[[g.total, '#A3F7BF']]} max={genres[0].total} value={g.total.toLocaleString()} valueColor="text-unplayed-mint" />
              ))}
            </TabPanel>
          </div>
        </div>

        <TabPanel tab="THE FINE PRINT" color="bg-unplayed-amber">
          <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
            <div className="flex flex-col gap-1.5">
              <Label color="text-unplayed-amber">NOT WHAT YOU PAID</Label>
              <p className="m-0 text-sm text-[#C9D1C9]">
                Steam's current list price, in USD, for each game. Sales you caught aren't in it, gifts aren't either.
                {r.onSale ? " ON SALE TODAY is Steam's discount right now on games you haven't opened." : ''}
              </p>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label color="text-unplayed-amber">MISSING PRICES</Label>
              <p className="m-0 text-sm text-[#C9D1C9]">
                {r.unpriced
                  ? `${r.unpriced.toLocaleString()} ${r.unpriced === 1 ? 'game has' : 'games have'} no price: free to play, delisted, or region-locked. They count as $0.`
                  : 'Every game has a price. Steam would be proud.'}
              </p>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label color="text-unplayed-amber">WHERE PRICES COME FROM</Label>
              <p className="m-0 text-sm text-[#C9D1C9]">
                Steam's store, re-checked in the background as your library updates. Hidden games, extras and software aren't counted.
                {updated ? ` Totals last saved ${updated}.` : ''}
              </p>
            </div>
          </div>
        </TabPanel>
      </>
    );
  }

  return (
    <div className="classic-page flex-grow">
      <main id="main-content" className="mx-auto flex max-w-[1240px] flex-col gap-8 px-4 pb-16 pt-8 md:gap-11 md:px-8 md:pb-16 md:pt-11">
        <PageTitle title="THE DAMAGE" line="What your library would cost at today's Steam prices. Not what you paid. Emotional damage not included." />
        {body}
      </main>
    </div>
  );
}
