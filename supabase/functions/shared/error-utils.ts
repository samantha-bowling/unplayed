// supabase/functions/shared/error-utils.ts
//
// A value thrown into a `catch` block is typed `unknown`, so reading `.message`
// off it directly is a type error. This narrows any thrown value to a printable
// message so edge functions can report failures without unsafe casts.

export const getErrorMessage = (error: unknown): string => {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  return String(error);
};
