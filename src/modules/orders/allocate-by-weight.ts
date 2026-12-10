import { Decimal } from '../../shared/lib/decimal';

/** An item and the share of the total it receives. */
export interface WeightedShare<Item> {
  readonly item: Item;
  readonly amount: Decimal;
}

/** Splits a total by weight at fixed decimals; largest remainder keeps the shares summing to the total exactly. */
export function allocateByWeight<Item extends { readonly weight: Decimal }>(
  total: Decimal,
  items: ReadonlyArray<Item>,
  decimalPlaces: number,
): Array<WeightedShare<Item>> {
  const unit = new Decimal(1).dividedBy(new Decimal(10).pow(decimalPlaces));
  const totalWeight = Decimal.sum(...items.map((item) => item.weight));
  const shares = items.map((item, index) => {
    const exact = total.times(item.weight).dividedBy(totalWeight);
    const floored = exact.toDecimalPlaces(decimalPlaces, Decimal.ROUND_DOWN);
    return { item, index, amount: floored, remainder: exact.minus(floored) };
  });
  const allocated = Decimal.sum(...shares.map((share) => share.amount));
  const leftoverUnits = total.minus(allocated).dividedBy(unit).toNumber();
  const receivingUnit = new Set(
    [...shares]
      .sort((left, right) => right.remainder.comparedTo(left.remainder) || left.index - right.index)
      .slice(0, leftoverUnits)
      .map((share) => share.index),
  );
  return shares.map(({ item, index, amount }) => ({
    item,
    amount: receivingUnit.has(index) ? amount.plus(unit) : amount,
  }));
}
