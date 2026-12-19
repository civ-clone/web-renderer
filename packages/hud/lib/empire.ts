// Each trade rate's colour in a tax bar (`--panel-*` tokens), in Civ1's order, whatever order they arrive in: the top
//  bar's and the trade rates window's alike.
export const rateClasses: { [key: string]: string } = {
  Tax: 'tax',
  Luxuries: 'luxury',
  Research: 'science',
};

const rateOrder = Object.keys(rateClasses);

export const ratePosition = (rate: string): number =>
  rateOrder.includes(rate) ? rateOrder.indexOf(rate) : rateOrder.length;

// The yield icon for each rate, where it isn't the rate's own name.
export const rateIcons: { [key: string]: string } = {
  Tax: 'Gold',
};
