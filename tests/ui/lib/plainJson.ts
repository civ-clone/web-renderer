// A value as JSON, with any yield it marks (`yieldMark`, #1995) left unmarked: a check of what a player reads, which
//  the marks don't change, as they're invisible and become icons on the page.
import { withoutYieldMarks } from '@civ-clone/ui-protocol/yieldMark';

export const plainJson = (value: unknown): string | undefined => {
  const json = JSON.stringify(value);

  return json === undefined ? json : withoutYieldMarks(json);
};

export default plainJson;
