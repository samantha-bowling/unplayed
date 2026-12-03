
/**
 * Date calculation utilities for ShelfLife component
 */
import { parseDateOnly, formatReleaseDate, isFutureDate } from './date-only';

export const calculateReleaseAge = (dateString: string | null | undefined) => {
  const releaseDate = parseDateOnly(dateString);
  const today = new Date();

  if (!releaseDate) {
    return 'Unknown';
  }

  if (isFutureDate(releaseDate, today)) {
    return 'Upcoming';
  }
  
  // Validate the date - Steam launched in 2003, so anything before that is suspicious
  if (releaseDate.getFullYear() < 1980) {
    return 'Retro game';
  }
  
  const yearDiff = today.getFullYear() - releaseDate.getFullYear();
  const monthDiff = today.getMonth() - releaseDate.getMonth();
  const dayDiff = today.getDate() - releaseDate.getDate();
  
  let totalMonths = yearDiff * 12 + monthDiff;
  
  // Adjust for day differences
  if (dayDiff < 0) {
    totalMonths--;
  }
  
  const years = Math.floor(totalMonths / 12);
  const months = totalMonths % 12;
  
  if (years > 0) {
    if (months > 0) {
      return `${years}y ${months}m`;
    }
    return `${years} ${years === 1 ? 'year' : 'years'}`;
  } else if (months > 0) {
    return `${months} ${months === 1 ? 'month' : 'months'}`;
  } else {
    return 'This month';
  }
};

export const formatDate = (dateString: string | null | undefined) =>
  formatReleaseDate(dateString, {
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  });
