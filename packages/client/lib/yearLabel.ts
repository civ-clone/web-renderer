import plainText from '@civ-clone/ui-platform/lib/plainText';

// The months of the Julian calendar, which every year before 1582 was counted in, and whose months are as long as ours.
const MONTHS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

// Every fourth year is a leap year: 4 CE and each fourth after it, 1 BCE and each fourth before it. `year` is as a game
//  counts it, -1 for 1 BCE.
const isLeapYear = (year: number): boolean =>
  year > 0 ? year % 4 === 0 : year < 0 && -year % 4 === 1;

// Five minutes, the finest a time of day is said to.
const STEPS_PER_HOUR = 12,
  STEPS_PER_DAY = 24 * STEPS_PER_HOUR;

/**
 * Whether a game's turns are short enough for its years to be said as dates: any shorter than a month, thirty days
 *  among them, but not twelve to the year.
 */
export const saysDates = (yearsPerTurn: number | null): boolean =>
  yearsPerTurn !== null && yearsPerTurn > 0 && yearsPerTurn < 0.0825;

/**
 * The day `year` is, by the part of it that has gone, and the time of day where a turn is shorter than a day. The part
 *  is of a year of 365 days, or 366 in a leap year: noon on 2 January is 1.5 days of it. Worked out to the nearest five
 *  minutes before it's told apart, so that a day that comes out a hair short of itself, as sums of parts of a year do,
 *  is still that day.
 */
const dateLabel = (year: number, yearsPerTurn: number): string => {
  let whole = Math.floor(year),
    days = isLeapYear(whole) ? 366 : 365,
    steps = Math.round((year - whole) * days * STEPS_PER_DAY);

  // The last moment of a year is the first of the next.
  if (steps >= days * STEPS_PER_DAY) {
    whole++;
    steps = 0;
    days = isLeapYear(whole) ? 366 : 365;
  }

  let day = Math.floor(steps / STEPS_PER_DAY),
    month = 0;

  const lengthOf = (month: number): number =>
    MONTHS[month]! + (month === 1 && days === 366 ? 1 : 0);

  while (day >= lengthOf(month)) {
    day -= lengthOf(month);
    month++;
  }

  const date = plainText('GameDetails.date', {
    day: day + 1,
    month: plainText(`GameDetails.month.${month + 1}`),
    year: Math.abs(whole) || 1,
    context: whole < 0 ? 'bce' : 'ce',
  });

  // A day a turn is the same time every day, however long the year it was worked out from.
  if (yearsPerTurn * days > 0.99) {
    return date;
  }

  const time = steps % STEPS_PER_DAY,
    twoDigits = (value: number): string => String(value).padStart(2, '0');

  return plainText('GameDetails.date-time', {
    date,
    time: plainText('GameDetails.time', {
      hours: twoDigits(Math.floor(time / STEPS_PER_HOUR)),
      minutes: twoDigits((time % STEPS_PER_HOUR) * (60 / STEPS_PER_HOUR)),
    }),
  });
};

/**
 * A year as the page says it, wherever it does (the status window, a meeting, Continue, the Hall of Fame, how a game
 *  ended): 4000 BCE, 1 CE. There's no year 0, which is said as 1 CE. The words have nothing in them to escape, so
 *  they are right as text and in markup alike.
 *
 * A game with more than one turn to the year (#2124) has years with a part to them, 200.5. `yearsPerTurn` is what the
 *  worker says of such a game (`GameData.yearsPerTurn`), and nothing in a game of whole years, whose years are said
 *  as they always were. With two turns to the year (0.5) the two are told apart: Early 200 CE for 200 and Late 200 CE
 *  for 200.5, and Early 201 BCE for -201 and Late 201 BCE for -200.5, which comes before -200. With turns shorter than a
 *  month (`saysDates`) it is the day: 20 September 1066, and with turns shorter than a day, the time too. With any other part
 *  there are no words for which, and each is said as the whole year it is in.
 */
export const yearLabel = (
  year: number,
  yearsPerTurn: number | null = null
): string => {
  if (yearsPerTurn !== null && saysDates(yearsPerTurn)) {
    return dateLabel(year, yearsPerTurn);
  }

  const whole = Math.floor(year),
    label = plainText('GameDetails.year', {
      year: Math.abs(whole) || 1,
      context: whole < 0 ? 'bce' : 'ce',
    }),
    part = year - whole;

  return yearsPerTurn === 0.5 && (part === 0 || part === 0.5)
    ? plainText('GameDetails.half-year', {
        year: label,
        context: part === 0 ? 'early' : 'late',
      })
    : label;
};

export default yearLabel;
