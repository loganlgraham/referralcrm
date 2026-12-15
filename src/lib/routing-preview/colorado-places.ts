// Several Colorado communities share delivery ZIPs with a different postal
// city. Use these for explicit place names only. A ZIP alone cannot identify
// which municipality the agent serves, and city boundaries can split ZIPs.
export const coloradoPlaces: Record<string, string[]> = {
  // https://www.superiorcolorado.gov/Community/News/Historical-Commission-Corner-February-2026
  Superior: ['80027'],
  // https://webdocs.northglenn.org/file/98591/packet/Cr-27.pdf#page=3
  // https://webdocs.northglenn.org/static/presentations/meetings/council/2007-07-12/Hold_Harmless_Pres/text2.html
  Northglenn: ['80233', '80234', '80241', '80260'],
  // https://www.unitedstateszipcodes.org/80221/
  // https://www.zip-codes.com/zip-code/80260/zip-code-80260.asp
  'Federal Heights': ['80221', '80260'],
  // https://www.edgewaterco.gov/your-government/city-departments/police
  Edgewater: ['80214'],
  // https://ci.sheridan.co.us/DocumentCenter/View/117/streetaddressguide
  Sheridan: ['80110', '80236'],
  // https://www.eastvaleca.gov/home/showpublisheddocument/17664/638756598970900000#page=11
  Centennial: ['80015', '80016', '80111', '80112', '80121', '80122'],
  // https://www.greenwoodvillage.com/2802/Contact-Us
  // https://www.greenwoodvillage.com/DocumentCenter/View/29059/Ordinance-08-25---2026-Budget-2nd-Reading#page=12
  'Greenwood Village': ['80111', '80112', '80121'],
  // https://www.cherryhillsvillage.com/374/About-Us
  'Cherry Hills Village': ['80111', '80113', '80121'],
  // https://www.glendale.co.us/190/Street-Address-Locator
  Glendale: ['80246'],
  // https://www.zipdatamaps.com/en/places/us/town/colorado/foxfield
  Foxfield: ['80016'],
  // https://www.littletonco.gov/Community/Map-Gallery/Littleton-ZIP-Codes
  'Highlands Ranch': ['80124', '80126', '80129', '80130'],
  // https://www.castlepinesco.gov/national-zip-code-advocacy-coalition/
  'Castle Pines': ['80108'],
  // https://www.pinery.org/local-services
  'The Pinery': ['80134'],
  // https://artencounters.douglas.co.us/artwork/eye-love-u/
  'Roxborough Park': ['80125'],
  // https://nepco.org/wp-content/uploads/NEPCO-Districts-and-NEPCO.pdf#page=8
  Woodmoor: ['80132'],
  Gleneagle: ['80921'],
  // https://www.uncovercolorado.com/towns/black-forest/
  'Black Forest': ['80106', '80908'],
  // https://clerkandrecorder.elpasoco.com/elections/candidates-and-jurisdictions/school-district-contacts-2/
  Falcon: ['80831'],
  Ellicott: ['80808'],
  // Colorado Department of Revenue DR 0800 pages 11 and 15. Mail for Goodrich
  // runs through Weldona and mail for Prospect Valley through Keenesburg.
  // https://d2l2jhoszs7d12.cloudfront.net/state/Colorado/Colorado%20Department%20of%20Revenue/httpswww.colorado.govpacifictaxinstructions-and-forms-all-tax-types/Sales%20Tax/DR0800.pdf#page=11
  Goodrich: ['80653'],
  'Prospect Valley': ['80643'],
  // https://www.unitedstateszipcodes.org/80654/
  Hoyt: ['80654'],
};
