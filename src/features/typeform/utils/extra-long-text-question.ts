export type ExtraLongTextQuestionTitleResult =
  | { ok: true; title: string | null }
  | { ok: false; message: string };

export function parseExtraLongTextQuestionTitle(
  formData: FormData,
  allowed: boolean,
): ExtraLongTextQuestionTitleResult {
  const value = formData.get("extraQuestionTitle");

  if (value === null) {
    return { ok: true, title: null };
  }

  if (typeof value !== "string") {
    return { ok: false, message: "La pregunta extra debe ser texto." };
  }

  const title = value.trim();

  if (!title) {
    return { ok: true, title: null };
  }

  if (!allowed) {
    return {
      ok: false,
      message: "La pregunta extra solo está disponible para Rock & Pop.",
    };
  }

  return { ok: true, title };
}
