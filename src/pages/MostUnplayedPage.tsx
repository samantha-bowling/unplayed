import { useState } from 'react';
import { Link } from 'react-router-dom';
import PageMeta from '@/components/PageMeta';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import { Chip, TabPanel } from '@/components/classic/parts';
import { Art } from '@/components/classic/today/TodayPanels';
import { useAuth } from '@/context/AuthContext';
import { useFloorShelf, useFloorTotals } from '@/hooks/use-floor';
import { usePhone } from '@/hooks/use-phone';
import { MIN_SHELF, SHARE_MIN_OWNERS, rankShelf, sealedPercent, type ShelfRow, type ShelfSort } from '@/lib/floor-shelf';

const FIRST = 12;
const ALL = 50;
const count = (n: number) => n.toLocaleString('en-US');
const art = (r: ShelfRow) => ({ capsuleUrl: r.library_capsule, coverUrl: null, headerUrl: r.header_image });
const STRIPES = 'bg-[repeating-linear-gradient(135deg,#2A2A3E_0_6px,#33334A_6px_12px)]';

const RULES: Array<[term: string, text: string]> = [
  ['Whose games?', "Unplayed members', not all of Steam. We count games, never names."],
  ['Unplayed means', "Under 30 minutes of playtime. Installing it doesn't count."],
  ['How fresh', "The list is recounted every hour. A member's playtime updates when they visit."],
  [
    "What's left out",
    "Games rated under Mostly Positive or with fewer than 500 reviews, and anything 90% of owners haven't played. Those usually came free with something else.",
  ],
  ["What isn't", "Free upgrades to games you already owned, like the Remastered and Enhanced ones. They're on the shelf, so they count."],
  ['Highest share', `Out of the 300 games the most members haven't played, the ones ${SHARE_MIN_OWNERS} or more members own, so one impulse buy can't win.`],
];

/** The top three, box art out front: first place bigger. */
function Podium({ rows }: { rows: ShelfRow[] }) {
  return (
    <div className="flex items-end gap-3.5 md:gap-7">
      {rows.map((r, k) => (
        <figure key={r.id} className={`m-0 flex min-w-0 flex-col gap-2.5 ${k ? 'w-[92px] md:w-[168px]' : 'w-[138px] md:w-[232px]'}`}>
          <span className={`block aspect-[2/3] overflow-hidden border-[3px] border-black shadow-[6px_6px_0_#000] ${STRIPES}`}>
            <Art item={art(r)} className="h-full w-full object-cover" />
          </span>
          <figcaption className="leading-snug">
            <span className="sr-only">{r.name}: </span>
            <span className="block font-vt text-[34px] leading-[0.9] text-unplayed-pink md:text-[40px]">{count(r.sealed)}</span>
            <span className="text-[13px] text-[#C9D1C9] md:text-sm">of {count(r.owners)} owners haven't played it</span>
          </figcaption>
        </figure>
      ))}
    </div>
  );
}

function Thumb({ row, className }: { row: ShelfRow; className: string }) {
  return (
    <span aria-hidden="true" className={`block flex-none overflow-hidden border-2 border-black ${STRIPES} ${className}`}>
      <Art item={art(row)} wide className="h-full w-full object-cover" />
    </span>
  );
}

/** Rows past `shown` stay in the page, hidden, so search engines read the whole top 50. */
function ListTable({ rows, shown }: { rows: ShelfRow[]; shown: number }) {
  return (
    <table className="w-full table-fixed border-separate border-spacing-0 text-left font-bold">
      <thead>
        <tr className="text-[13px] text-[#A8B2A8] [&>th]:border-b-[3px] [&>th]:border-[#2E352F] [&>th]:px-3 [&>th]:py-2">
          <th scope="col" className="w-[8%]">#</th>
          <th scope="col" className="w-[42%]">Game</th>
          <th scope="col" className="w-[14%] text-right">Haven't played</th>
          <th scope="col" className="w-[12%] text-right">Own it</th>
          <th scope="col" className="w-[24%]">Share unplayed</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r, k) => (
          <tr key={r.id} hidden={k >= shown} className="[&>*]:border-b-2 [&>*]:border-dotted [&>*]:border-[#2E352F] [&>*]:px-3 [&>*]:py-2">
            <td className="font-vt text-[28px] font-normal leading-none text-unplayed-amber">{k + 1}</td>
            <th scope="row">
              <span className="flex items-center gap-4">
                <Thumb row={r} className="h-[50px] w-[108px]" />
                <span className="min-w-0 break-words">{r.name}</span>
              </span>
            </th>
            <td className="text-right text-unplayed-pink">{count(r.sealed)}</td>
            <td className="text-right text-[#C9D1C9]">{count(r.owners)}</td>
            <td>
              <span className="flex items-center gap-3">
                <span aria-hidden="true" className="block h-4 flex-1 border-2 border-[#2E352F] bg-[#0B0C0B]">
                  <i className="block h-full bg-unplayed-pink" style={{ width: `${sealedPercent(r)}%` }} />
                </span>
                <span className="w-11 text-right">{sealedPercent(r)}%</span>
              </span>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function ListPhone({ rows, shown }: { rows: ShelfRow[]; shown: number }) {
  return (
    <ol className="m-0 flex list-none flex-col p-0">
      {rows.map((r, k) => (
        <li key={r.id} hidden={k >= shown} className="border-b-2 border-dotted border-[#2E352F] py-2.5">
          <div className="flex items-center gap-3">
            <span className="w-6 flex-none font-vt text-[28px] leading-none text-unplayed-amber">{k + 1}</span>
            <Thumb row={r} className="h-10 w-[86px]" />
            <div className="min-w-0">
              <div className="break-words text-sm font-bold leading-tight">{r.name}</div>
              <div className="text-[13px] text-[#C9D1C9]">
                <b className="text-unplayed-pink">{count(r.sealed)}</b> of {count(r.owners)} haven't, {sealedPercent(r)}%
              </div>
            </div>
          </div>
        </li>
      ))}
    </ol>
  );
}

function TheList({ rows }: { rows: ShelfRow[] }) {
  const phone = usePhone();
  const { data: totals } = useFloorTotals();
  const [sort, setSort] = useState<ShelfSort>('most');
  const [open, setOpen] = useState(false);
  const ranked = rankShelf(rows, sort).slice(0, ALL);
  const shown = open ? ALL : FIRST;
  return (
    <TabPanel tab="THE LIST" color="bg-unplayed-pink">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <div role="group" aria-label="Sort the list" className="flex flex-wrap gap-2 [&>button]:min-h-[44px] [&>button]:px-4 [&>button]:text-sm">
          <Chip on={sort === 'most'} onClick={() => setSort('most')}>
            Most people
          </Chip>
          <Chip on={sort === 'share'} onClick={() => setSort('share')}>
            Highest share
          </Chip>
        </div>
        <p className="m-0 text-[13px] text-[#A8B2A8] md:text-sm">
          {totals && totals.members > 0 ? `Counted across ${count(totals.members)} members. ` : ''}Recounted every hour.
        </p>
      </div>
      {phone ? <ListPhone rows={ranked} shown={shown} /> : <ListTable rows={ranked} shown={shown} />}
      {ranked.length > FIRST && (
        <button
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className="min-h-[44px] border-[3px] border-[#2E352F] bg-[#0B0C0B] px-4 text-sm font-bold text-[#C9D1C9] hover:text-unplayed-mint md:mt-2 md:self-center"
        >
          {open ? `SHOW THE TOP ${FIRST}` : `SHOW THE TOP ${ranked.length}`}
        </button>
      )}
    </TabPanel>
  );
}

/**
 * /most-unplayed-steam-games: a public page for people who search for exactly that (board MostUnplayed).
 * It reads the same saved shelf as the front page's picker: games and counts, never who owns them.
 */
export default function MostUnplayedPage() {
  const { user } = useAuth();
  const { data, isPending } = useFloorShelf();
  const rows = data && data.length >= MIN_SHELF ? data : null;
  const podium = rows ? rankShelf(rows, 'most').slice(0, 3) : [];
  const top = podium[0];
  return (
    <div className="flex min-h-screen flex-col">
      <PageMeta
        title="The most unplayed Steam games"
        description="The well-reviewed Steam games the most people own and haven't played, ranked from Unplayed members' real libraries and recounted every hour."
        path="/most-unplayed-steam-games"
      />
      <Header />
      <div className="classic-page flex-grow">
        <main id="main-content" className="mx-auto flex max-w-[1240px] flex-col gap-9 px-4 pb-10 pt-7 md:gap-14 md:px-8 md:pb-[72px] md:pt-14">
          <section className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between lg:gap-10">
            <div className="flex max-w-[520px] flex-col gap-4 md:gap-5">
              <h1 className="m-0 font-vt text-[56px] font-normal leading-[0.88] text-white [text-shadow:4px_4px_0_#000] md:text-[84px]">The most unplayed Steam games</h1>
              <p className="m-0 leading-relaxed text-[#C9D1C9] md:text-[17px]">
                {top && `${count(top.owners)} Unplayed members own ${top.name}, and ${count(top.sealed)} of them haven't played it. `}
                These are the well-reviewed games sitting on the most shelves, still in the wrap.
              </p>
              <div className="flex flex-col gap-3 md:flex-row md:items-center md:gap-4">
                <Link to={user ? '/dust' : '/auth'} className="classic-btn bg-unplayed-pink">
                  HOW MANY ARE YOURS?
                </Link>
                {!user && <span className="text-center text-sm text-[#A8B2A8] md:text-left">Free. Link Steam and see.</span>}
              </div>
            </div>
            {top && <Podium rows={podium} />}
          </section>

          {rows ? (
            <TheList rows={rows} />
          ) : (
            <TabPanel tab="THE LIST" color="bg-unplayed-pink">
              <p className="m-0 text-sm text-[#A8B2A8]" role="status">
                {isPending ? 'Counting the shelves…' : "The list didn't load. Try again in a minute."}
              </p>
            </TabPanel>
          )}

          <TabPanel tab="HOW WE COUNT" color="bg-unplayed-amber">
            <dl className="m-0 grid gap-x-8 gap-y-5 md:grid-cols-2 lg:grid-cols-3">
              {RULES.map(([term, text]) => (
                <div key={term}>
                  <dt className="font-bold text-unplayed-amber">{term}</dt>
                  <dd className="m-0 mt-1 text-[15px] leading-relaxed text-[#C9D1C9]">{text}</dd>
                </div>
              ))}
            </dl>
          </TabPanel>

          <section className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between md:border-y-2 md:border-dashed md:border-[#2E352F] md:py-10">
            <div>
              <h2 className="m-0 font-vt text-[42px] font-normal leading-[0.95] text-white [text-shadow:3px_3px_0_#000] md:text-[52px]">Yours is probably worse.</h2>
              <p className="m-0 mt-2 text-[#C9D1C9]">
                {user ? 'Your Dust Report has the details.' : 'Link Steam to see your own list. Then we pick one for tonight.'}
              </p>
            </div>
            <Link to={user ? '/dust' : '/auth'} className="classic-btn flex-none whitespace-nowrap bg-unplayed-pink">
              {user ? 'SEE MY DUST' : "JOIN · IT'S FREE"}
            </Link>
          </section>
        </main>
      </div>
      <Footer />
    </div>
  );
}
