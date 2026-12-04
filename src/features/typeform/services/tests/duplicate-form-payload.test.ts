import { describe, expect, it } from "vitest";
import { buildDuplicateFormPayload } from "../typeform.service";

const baseForm = {
  id: "base-form",
  title: "Formulario base",
  fields: [
    {
      id: "base-field-id",
      ref: "base-field-ref",
      title: "Pregunta original",
      type: "short_text",
    },
  ],
};

describe("buildDuplicateFormPayload", () => {
  it("appends a required long-text question without changing the original fields", () => {
    const payload = buildDuplicateFormPayload(
      baseForm,
      "target-workspace",
      "Formulario nuevo",
      "¿Cuál es tu canción favorita?",
    );

    expect(payload.fields).toHaveLength(2);
    expect(payload.fields?.[0]).toEqual({
      ref: "base-field-ref",
      title: "Pregunta original",
      type: "short_text",
    });
    expect(payload.fields?.[1]).toMatchObject({
      title: "¿Cuál es tu canción favorita?",
      properties: {},
      validations: { required: true },
      type: "long_text",
      ref: expect.stringMatching(
        /^app-rock-pop-extra-question-[0-9a-f-]{36}$/i,
      ),
    });
    expect(payload.fields?.[1]).not.toHaveProperty("id");
  });

  it("replaces the previous app-managed question and preserves template questions", () => {
    const sourceWithPreviousQuestion = {
      ...baseForm,
      fields: [
        ...baseForm.fields,
        {
          id: "template-long-text-id",
          ref: "template-long-text-ref",
          title: "Pregunta larga de la plantilla",
          type: "long_text",
          validations: { required: true },
        },
        {
          id: "previous-extra-id",
          ref: "app-rock-pop-extra-question-previous-ref",
          title: "Pregunta agregada anteriormente",
          properties: {},
          validations: { required: true },
          type: "long_text",
        },
      ],
    };

    const payload = buildDuplicateFormPayload(
      sourceWithPreviousQuestion,
      "target-workspace",
      "Formulario nuevo",
      "Nueva pregunta extra",
    );

    expect(payload.fields).toHaveLength(3);
    expect(payload.fields?.[1]).toMatchObject({
      ref: "template-long-text-ref",
      title: "Pregunta larga de la plantilla",
    });
    expect(payload.fields?.[2]).toMatchObject({
      ref: "app-rock-pop-extra-question-previous-ref",
      title: "Nueva pregunta extra",
      type: "long_text",
    });
    expect(
      payload.fields?.some(
        (field) =>
          typeof field === "object" &&
          field !== null &&
          "title" in field &&
          field.title === "Pregunta agregada anteriormente",
      ),
    ).toBe(false);
  });

  it("deduplicates an existing legacy question with the same title", () => {
    const sourceWithLegacyQuestion = {
      ...baseForm,
      fields: [
        ...baseForm.fields,
        {
          id: "legacy-extra-id",
          ref: "legacy-ref",
          title: "¿Cuál es tu canción favorita?",
          properties: {},
          validations: { required: true },
          type: "long_text",
        },
      ],
    };

    const payload = buildDuplicateFormPayload(
      sourceWithLegacyQuestion,
      "target-workspace",
      "Formulario nuevo",
      "  ¿Cuál es tu canción favorita?  ",
    );

    expect(payload.fields).toHaveLength(2);
    expect(payload.fields?.[1]).toMatchObject({
      ref: "legacy-ref",
      title: "  ¿Cuál es tu canción favorita?  ",
      type: "long_text",
    });
  });

  it("replaces an older app question even when its title changed", () => {
    const previousRef = "f08e497a-174f-4c00-b71f-9c43fb9c5f3a";
    const sourceWithLegacyQuestion = {
      ...baseForm,
      fields: [
        ...baseForm.fields,
        {
          id: "legacy-extra-id",
          ref: previousRef,
          title: "Pregunta anterior",
          properties: {},
          validations: { required: true },
          type: "long_text",
        },
      ],
    };

    const payload = buildDuplicateFormPayload(
      sourceWithLegacyQuestion,
      "target-workspace",
      "Formulario nuevo",
      "Pregunta nueva",
      [previousRef],
    );

    expect(payload.fields).toHaveLength(2);
    expect(payload.fields?.[1]).toMatchObject({
      ref: previousRef,
      title: "Pregunta nueva",
      type: "long_text",
    });
    expect(payload.fields?.some((field) =>
      typeof field === "object" &&
      field !== null &&
      "title" in field &&
      field.title === "Pregunta anterior",
    )).toBe(false);
  });

  it("removes prior app-managed questions when no optional question is provided", () => {
    const previousExtraRef = "f08e497a-174f-4c00-b71f-9c43fb9c5f3a";
    const sourceWithExtraQuestions = {
      ...baseForm,
      fields: [
        ...baseForm.fields,
        {
          ref: "app-rock-pop-extra-question-current-ref",
          title: "Pregunta extra actual",
          properties: {},
          validations: { required: true },
          type: "long_text",
        },
        {
          ref: previousExtraRef,
          title: "Pregunta extra anterior",
          properties: {},
          validations: { required: true },
          type: "long_text",
        },
      ],
    };

    const payload = buildDuplicateFormPayload(
      sourceWithExtraQuestions,
      "target-workspace",
      "Formulario nuevo",
      undefined,
      [previousExtraRef],
    );

    expect(payload.fields).toHaveLength(1);
    expect(payload.fields?.[0]).toMatchObject({
      ref: "base-field-ref",
      title: "Pregunta original",
    });
  });
});
