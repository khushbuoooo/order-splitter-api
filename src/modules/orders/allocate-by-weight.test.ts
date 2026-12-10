import { describe, expect, it } from 'vitest';
import { Decimal } from '../../shared/lib/decimal';
import { allocateByWeight } from './allocate-by-weight';

const weights = (...values: string[]) => values.map((value) => ({ weight: new Decimal(value) }));
const amounts = (total: string, ...values: string[]) =>
  allocateByWeight(new Decimal(total), weights(...values), 2).map((share) => share.amount.toFixed(2));

describe('allocateByWeight', () => {
  it('IONIXX-OS AC-2: splits $100 at 60/40 into $60.00 and $40.00', () => {
    expect(amounts('100', '60', '40')).toEqual(['60.00', '40.00']);
  });

  it('IONIXX-OS X-2: gives leftover cents to the largest remainders so lines add up to the total', () => {
    expect(amounts('100', '33.3333', '33.3333', '33.3334')).toEqual(['33.33', '33.33', '33.34']);
    expect(amounts('10', '33.3333', '33.3333', '33.3334')).toEqual(['3.33', '3.33', '3.34']);
  });

  it('IONIXX-OS X-2: breaks remainder ties by portfolio order', () => {
    expect(amounts('0.01', '50', '50')).toEqual(['0.01', '0.00']);
    expect(amounts('1', '33.3333', '33.3334', '33.3333')).toEqual(['0.33', '0.34', '0.33']);
  });

  it('IONIXX-OS X-2: always sums exactly to the total for awkward amounts', () => {
    const split = allocateByWeight(new Decimal('999999.99'), weights('12.5', '17.25', '0.0001', '70.2499'), 2);
    const sum = Decimal.sum(...split.map((share) => share.amount));
    expect(sum.toFixed(2)).toBe('999999.99');
  });

  it('IONIXX-OS AC-10: handles a single-stock portfolio', () => {
    expect(amounts('250.75', '100')).toEqual(['250.75']);
  });
});
