import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CreateDefaultFormButton } from "./CreateDefaultFormButton";

describe("CreateDefaultFormButton", () => {
  it("only shows the extra question field when the workspace supports it", () => {
    const action = vi.fn();
    const regularWorkspace = renderToStaticMarkup(
      <CreateDefaultFormButton action={action} />,
    );
    const rockAndPopWorkspace = renderToStaticMarkup(
      <CreateDefaultFormButton action={action} allowExtraQuestion />,
    );

    expect(regularWorkspace).not.toContain('name="extraQuestionTitle"');
    expect(rockAndPopWorkspace).toContain('name="extraQuestionTitle"');
    expect(rockAndPopWorkspace).toContain("Pregunta extra (opcional)");
    expect(rockAndPopWorkspace).toContain(
      "pregunta obligatoria de texto largo",
    );
  });
});
