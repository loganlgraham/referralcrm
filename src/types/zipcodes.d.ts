declare module 'zipcodes' {
  export function radius(zip: string, miles: number): string[];
  export function lookup(zip: string): { city: string; state: string; latitude: number; longitude: number } | undefined;
  export function lookupByState(state: string): { city: string; state: string; zip: string }[];
}
