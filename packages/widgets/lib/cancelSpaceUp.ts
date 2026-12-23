// Cancels Space's keyup, on which some browsers click the focused button whatever its keydown did. By then the focus
//  may be on a button that opens what was just opened again, or on a window's confirm button, which would answer it
//  unasked (#2149). Called from the keydown that acts on Space.
export const cancelSpaceUp = (): void => {
  const keyup = (event: KeyboardEvent): void => {
    if (event.key !== ' ') {
      return;
    }

    event.preventDefault();
    window.removeEventListener('keyup', keyup, true);
  };

  window.addEventListener('keyup', keyup, true);
};

export default cancelSpaceUp;
