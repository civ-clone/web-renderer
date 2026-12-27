// Cancels Space's keyup, on which some browsers click the focused button whatever its keydown did. By then the focus
//  may be on a button that opens what was just opened again, or on a window's confirm button, which would answer it
//  unasked (#2149). Called from the keydown that acts on Space.
export const cancelSpaceUp = (pressed: KeyboardEvent): void => {
  const done = (): void => {
      window.removeEventListener('keyup', keyup, true);
      window.removeEventListener('keydown', keydown, true);
      window.removeEventListener('blur', done);
    },
    keyup = (event: KeyboardEvent): void => {
      if (event.key !== ' ') {
        return;
      }

      event.preventDefault();
      done();
    },
    // Its keyup never came (the app switched away with Space down), and this is another press of it: any other key can
    //  be pressed while it's still down (#2343).
    keydown = (event: KeyboardEvent): void => {
      if (event.key === ' ' && event !== pressed && !event.repeat) {
        done();
      }
    };

  window.addEventListener('keyup', keyup, true);
  window.addEventListener('keydown', keydown, true);
  window.addEventListener('blur', done);
};

export default cancelSpaceUp;
