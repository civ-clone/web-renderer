// Opens a city's screen as the interface in use does, as the window both interfaces' are.
import City from '@civ-clone/ui-city/components/City';
import openCityScreen from '@civ-clone/ui-city/components/openCity';

export const openCity = (...args: Parameters<typeof openCityScreen>): City =>
  openCityScreen(...args) as City;

export default openCity;
