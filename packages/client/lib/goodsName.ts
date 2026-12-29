import plainText from '@civ-clone/ui-platform/lib/plainText';

/** What some goods are called, as text, by the key a trade route or a unit has them by (`TradeRoute.goods.*`). */
export const goodsName = (goods: string): string =>
  plainText(`TradeRoute.goods.${goods}`, { defaultValue: goods });

export default goodsName;
