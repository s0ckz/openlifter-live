export interface ScoresheetReference {
  meetName: string;
  date: string;
  entries: Array<{
    lot: number;
    sourceName: string;
    firstName: string;
    surname: string;
    year: number;
    division: string;
  }>;
}
