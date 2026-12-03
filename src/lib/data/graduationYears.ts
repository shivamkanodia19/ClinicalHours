/**
 * Graduation years to offer: never a year that has already ended for most students.
 * From July on the current year is over, so the list starts next year. A year the student already
 * saved (`keep`) is always included so their choice still shows as selected.
 */
export const getGraduationYears = (now: Date = new Date(), keep?: number | null): number[] => {
  const start = now.getMonth() >= 6 ? now.getFullYear() + 1 : now.getFullYear();
  const years: number[] = [];
  for (let i = 0; i <= 10; i++) {
    years.push(start + i);
  }
  if (keep && keep < start && keep >= start - 10) years.unshift(keep);
  return years;
};
