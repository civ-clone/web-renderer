import { escape, h } from '@civ-clone/ui-widgets/lib/html';
import { ShownEnding } from '@civ-clone/ui-client/lib/gameOver';
import Window from '@civ-clone/ui-component-window/Window';
import { button } from '@civ-clone/ui-component-button/button';
import { hallOfFameTable } from './HallOfFameWindow';
import { s } from '@dom111/element';
import { scoreTable } from './CivilizationScoreReport';
import { t } from 'i18next';

/** How the game ended (#176) as a window, for the interface's `gameWindows` slot. */
export class GameOverWindow extends Window {
  constructor({
    reason,
    title,
    text,
    score,
    rating,
    scoringComplete,
    hallOfFame: { entries, current },
    keepPlaying,
    keepWatching,
    passOn,
    toMainMenu,
  }: ShownEnding) {
    // Going on with the game, or, destroyed while the others play on (#2347), staying to watch it.
    const goOn =
        keepPlaying !== null
          ? h(button(t('GameOver.keep-playing'), { variant: 'primary' }), {
              click: keepPlaying,
            })
          : keepWatching !== null
          ? h(button(t('GameOver.keep-watching'), { variant: 'primary' }), {
              click: keepWatching,
            })
          : null,
      mainMenu = h(button(t('GameOver.main-menu')), {
        click: toMainMenu,
      });

    super(
      escape(title),
      s(
        '<div class="content"></div>',
        s(`<p class="ending">${escape(text)}</p>`),
        ...(score === null
          ? []
          : [
              s(
                `<h3>${t('GameOver.score', {
                  score: score.total.toLocaleString(),
                })}</h3>`
              ),
              scoreTable(score),
            ]),
        ...(rating === null
          ? []
          : [s(`<p class="rating">${escape(rating)}</p>`)]),
        // The people away from the game, who see this only from a file (#2347): one for each, to send to them.
        ...(passOn.length === 0
          ? []
          : [
              s(
                '<section class="pass-on"></section>',
                s(`<p>${t('GameOver.pass-on.body')}</p>`),
                ...passOn.map(({ to, download }) =>
                  // A button's label is markup, and who they are is as a file or a person gave it: escaped.
                  h(
                    button(
                      t('GameOver.pass-on.download', { name: escape(to) })
                    ),
                    {
                      click: download,
                    }
                  )
                )
              ),
            ]),
        ...(scoringComplete
          ? [
              s(
                `<p class="scoring-complete">${t(
                  'CivilizationScoreReport.scoring-complete'
                )}</p>`
              ),
            ]
          : []),
        ...(entries.length === 0
          ? []
          : [
              s(`<h3>${t('HallOfFame.title')}</h3>`),
              hallOfFameTable(entries, current),
            ]),
        s('<footer></footer>', ...(goOn === null ? [] : [goOn]), mainMenu)
      ),
      {
        canClose: false,
        classes: ['game-over', `game-over-${reason}`],
        modal: true,
      }
    );

    // Where there's going on to do, it's asked for first. A watched game has only the way out, which isn't given the
    //  keyboard: a key pressed as this appears would leave.
    (goOn ?? (reason === 'destroyed' ? mainMenu : null))?.focus();
  }
}

export default GameOverWindow;
