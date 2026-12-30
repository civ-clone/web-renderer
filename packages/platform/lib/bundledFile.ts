/**
 * Where the page finds a file the build wrote beside its scripts: a `.jpg` a module imports is given as its name from
 *  there (`./guandu-7KQ2.jpg`), and the page's own address is a level up. Any other address is as it is.
 */
export const bundledFile = (address: string): string =>
  address.startsWith('./') ? `dist/${address.slice(2)}` : address;

export default bundledFile;
