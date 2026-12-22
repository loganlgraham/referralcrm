declare module 'zipcodes' {
  export type PostalLocation = { city: string; state: string; latitude: number; longitude: number; zip: string };
  export const codes: Record<string, PostalLocation>;
  export function radius(zip: string, miles: number): string[];
  export function lookup(zip: string): PostalLocation | undefined;
  export function lookupByState(state: string): PostalLocation[];
}
