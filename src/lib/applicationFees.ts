/** Centralized-application primary fee: `first` for the first program, `additional` for each one after. 0 programs costs 0. */
export function primaryFee(first: number, additional: number, programs: number): number {
  if (!(programs > 0)) return 0;
  return first + (Math.floor(programs) - 1) * additional;
}
