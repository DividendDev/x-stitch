import { useMemo } from 'react';
import type { ThreadInput } from '../../core/stash/stash';
import {
  DEFAULT_SKEIN_PRICE,
  DEFAULT_STITCHES_PER_HOUR,
  estimatePattern,
  hourADayText,
  hoursText,
} from '../../core/stats/estimate';
import { useSetting } from '../app/settings';
import { InfoTip } from '../components/InfoTip';
import { fmtInt } from '../stats/format';

const CURRENCIES = ['GBP', 'EUR', 'USD', 'CAD', 'AUD', 'NZD'] as const;

/** A starting currency from the browser's region; changeable on the card. */
function localCurrency(): string {
  const region = (navigator.language.split('-')[1] ?? '').toUpperCase();
  const byRegion: Record<string, string> = {
    GB: 'GBP',
    US: 'USD',
    CA: 'CAD',
    AU: 'AUD',
    NZ: 'NZD',
  };
  if (byRegion[region]) return byRegion[region];
  const euro = ['IE', 'DE', 'FR', 'ES', 'IT', 'NL', 'BE', 'AT', 'PT', 'FI', 'GR', 'LU'];
  return euro.includes(region) ? 'EUR' : 'GBP';
}

const money = (n: number, currency: string) =>
  n.toLocaleString(undefined, { style: 'currency', currency, maximumFractionDigits: 2 });

const symbol = (currency: string) =>
  (0)
    .toLocaleString(undefined, { style: 'currency', currency, maximumFractionDigits: 0 })
    .replace(/[\d\s.,]/g, '');

/** Approximate thread cost (nothing owned) and stitching time for the pattern as it stands. */
export function EstimateCard({ chart }: { chart: ThreadInput }) {
  const [price, setPrice] = useSetting<number>('skeinPrice', DEFAULT_SKEIN_PRICE);
  const [rate, setRate] = useSetting<number>('stitchesPerHour', DEFAULT_STITCHES_PER_HOUR);
  const [currency, setCurrency] = useSetting<string>('currency', localCurrency());
  const e = useMemo(
    () => estimatePattern(chart, { skeinPrice: price, stitchesPerHour: rate }),
    [chart, price, rate],
  );

  return (
    <section className="estimate" aria-label="Estimate">
      <div className="estimate-head">
        <span className="field-label">
          Estimate
          <InfoTip label="Estimate">
            A rough guide, not a quote. Cost assumes you own none of the threads and buy every skein
            at the price below; brands and shops vary, and fabric, needles and a hoop are extra.
            Time assumes a steady pace of full crosses: beginners often manage around 40–60 an hour
            and practised stitchers 100 or more, and confetti, colour changes and part stitches all
            slow things down.
          </InfoTip>
        </span>
      </div>
      <div className="estimate-grid">
        <div>
          <span className="estimate-value">{money(e.cost, currency)}</span>
          <span className="muted">
            {e.skeins} {e.skeins === 1 ? 'skein' : 'skeins'} · {e.threads}{' '}
            {e.threads === 1 ? 'thread' : 'threads'}
          </span>
        </div>
        <div>
          <span className="estimate-value">{hoursText(e.hours)}</span>
          <span className="muted">
            {fmtInt(e.crosses)} stitches · {hourADayText(e.hours)} at an hour a day
          </span>
        </div>
      </div>
      <div className="estimate-inputs">
        <label>
          <span>Per skein</span>
          <span className="estimate-money">
            <select
              aria-label="Currency"
              value={currency}
              onChange={(ev) => setCurrency(ev.target.value)}
            >
              {CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {symbol(c)} {c}
                </option>
              ))}
            </select>
            <input
              type="number"
              inputMode="decimal"
              min={0}
              max={100}
              step={0.05}
              aria-label="Price per skein"
              value={price}
              onChange={(ev) => {
                // Leave a cleared box alone while a new price is typed.
                if (ev.target.value === '') return;
                const v = Number(ev.target.value);
                if (Number.isFinite(v) && v >= 0) setPrice(Math.min(v, 100));
              }}
            />
          </span>
        </label>
        <label>
          <span>Stitches an hour</span>
          <input
            type="number"
            inputMode="numeric"
            min={5}
            max={1000}
            step={5}
            aria-label="Stitches an hour"
            value={rate}
            onChange={(ev) => {
              if (ev.target.value === '') return;
              const v = Math.round(Number(ev.target.value));
              if (Number.isFinite(v) && v >= 1) setRate(Math.min(v, 1000));
            }}
          />
        </label>
      </div>
    </section>
  );
}
