import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TypeformFormDetail, TypeformResponseItem } from "@/features/typeform/services/typeform.service";

const mocks = vi.hoisted(() => ({
  currentUser: vi.fn(), workspace: vi.fn(), localForm: vi.fn(), winners: vi.fn(),
  resolve: vi.fn(), remoteWorkspace: vi.fn(), form: vi.fn(), responses: vi.fn(), fixture: vi.fn(),
}));

vi.mock("@/lib/getCurrentUser", () => ({ getCurrentUser: mocks.currentUser }));
vi.mock("next/navigation", () => ({
  notFound: () => { throw new Error("NOT_FOUND"); },
  redirect: (url: string) => { throw new Error(`REDIRECT:${url}`); },
}));
vi.mock("@/lib/prisma", () => ({ prisma: {
  workspace: { findFirst: mocks.workspace },
  form: { findUnique: mocks.localForm },
  formWinner: { findMany: mocks.winners },
} }));
vi.mock("@/features/typeform/services/typeform.service", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/features/typeform/services/typeform.service")>(),
  resolveWorkspaceTypeformId: mocks.resolve,
  getTypeformWorkspace: mocks.remoteWorkspace,
  getTypeformForm: mocks.form,
  isTypeformNotFoundError: (error: unknown) => error instanceof Error && error.message === "REMOTE_404",
}));
vi.mock("@/features/typeform/services/load-form-responses", () => ({ loadFormResponses: mocks.responses }));
vi.mock("@/features/typeform/services/typeform-fixture-mode", () => ({ usesTypeformResponseFixtures: mocks.fixture }));
vi.mock("@/shared/components/Pagination", () => ({ default: () => <nav aria-label="Paginación" /> }));

import { getAdminFormResponses } from "../services/admin-form-responses.service";
import AdminFormResponsesPage from "../../../../../app/admin/workspaces/[workspaceId]/forms/[formId]/responses/page";

const workspace = {
  id: "local-id", name: "Radio", typeformId: "alias-remoto", templateFormTypeformId: null,
  _count: { users: 1, forms: 1 },
};
const form: TypeformFormDetail = {
  id: "form-remoto", title: "Concurso",
  workspace: { href: "https://api.typeform.com/workspaces/remoto-id" },
  fields: [
    { id: "name", title: "Nombre completo", type: "short_text" },
    { id: "email", title: "Correo electrónico", type: "email" },
    { id: "region", title: "Región", type: "short_text" },
    { id: "city", title: "Comuna", type: "short_text" },
  ],
};

function response(token: string, email: string, day: number): TypeformResponseItem {
  return {
    token, submitted_at: `2026-11-${String(day).padStart(2, "0")}T12:00:00Z`,
    hidden: { rut: "12345678-9", campaign: "secreto" },
    answers: [
      { field: { id: "name" }, text: "Nombre Privado" },
      { field: { id: "email" }, email, type: "email" },
      { field: { id: "region" }, text: "Metropolitana" },
      { field: { id: "city" }, text: "Providencia" },
    ],
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.currentUser.mockResolvedValue({ id: "admin", globalRole: "SUPER_ADMIN" });
  mocks.workspace.mockResolvedValue(workspace);
  mocks.resolve.mockResolvedValue("remoto-id");
  mocks.remoteWorkspace.mockResolvedValue({ id: "remoto-id" });
  mocks.form.mockResolvedValue(form);
  mocks.localForm.mockResolvedValue({ id: "form-local", workspaceId: "local-id" });
  mocks.winners.mockResolvedValue([]);
  mocks.responses.mockResolvedValue([]);
  mocks.fixture.mockReturnValue(false);
});

describe("Consulta administrativa de respuestas", () => {
  it.each([null, { id: "cliente", globalRole: "USER" }])("deniega acceso antes de leer datos a %j", async (user) => {
    mocks.currentUser.mockResolvedValue(user);
    await expect(getAdminFormResponses("local-id", "form-remoto")).rejects.toThrow(user ? "NOT_FOUND" : "REDIRECT:/auth/login");
    expect(mocks.workspace).not.toHaveBeenCalled();
    expect(mocks.form).not.toHaveBeenCalled();
    expect(mocks.responses).not.toHaveBeenCalled();
  });

  it("deniega un workspace inexistente antes de consultar Typeform", async () => {
    mocks.workspace.mockResolvedValue(null);
    await expect(getAdminFormResponses("desconocido", "form-remoto")).rejects.toThrow("NOT_FOUND");
    expect(mocks.resolve).not.toHaveBeenCalled();
  });

  it("valida el ID remoto resuelto y la pertenencia del formulario antes de cargar respuestas", async () => {
    mocks.form.mockResolvedValue({ ...form, workspace: { href: "https://api.typeform.com/workspaces/ajeno" } });
    await expect(getAdminFormResponses("local-id", "form-remoto")).rejects.toThrow("NOT_FOUND");
    expect(mocks.resolve).toHaveBeenCalledWith("alias-remoto");
    expect(mocks.remoteWorkspace).toHaveBeenCalledWith("remoto-id");
    expect(mocks.localForm).not.toHaveBeenCalled();
    expect(mocks.responses).not.toHaveBeenCalled();
  });

  it("rechaza un formulario local asociado a otro workspace", async () => {
    mocks.localForm.mockResolvedValue({ id: "form-local", workspaceId: "ajeno" });
    await expect(getAdminFormResponses("local-id", "form-remoto")).rejects.toThrow("NOT_FOUND");
    expect(mocks.responses).not.toHaveBeenCalled();
    expect(mocks.winners).not.toHaveBeenCalled();
  });

  it("permite consultar sin registro local y no consulta ganadores", async () => {
    mocks.localForm.mockResolvedValue(null);
    mocks.responses.mockResolvedValue([response("token-privado", "persona@example.invalid", 1)]);
    const result = await getAdminFormResponses("local-id", "form-remoto");
    expect(result.totalParticipants).toBe(1);
    expect(result.page.items).toEqual([{
      number: 1, region: "Región Metropolitana de Santiago", city: "Providencia", selected: false, missingResponse: false,
    }]);
    expect(mocks.winners).not.toHaveBeenCalled();
    const serialized = JSON.stringify(result);
    for (const secret of ["Nombre Privado", "persona@example.invalid", "token-privado", "12345678-9", "secreto", "submitted_at", "answers", "hidden"]) {
      expect(serialized).not.toContain(secret);
    }
  });

  it("conserva numeración cronológica, deduplica correos y prioriza ganadores incluidos los huérfanos", async () => {
    mocks.responses.mockResolvedValue([
      response("segundo", "otra@example.invalid", 2),
      response("repetido-ganador", "persona@example.invalid", 3),
      response("primero", "persona@example.invalid", 1),
    ]);
    mocks.winners.mockResolvedValue([{ responseToken: "repetido-ganador" }, { responseToken: "eliminado" }]);
    const result = await getAdminFormResponses("local-id", "form-remoto");
    expect(result.totalParticipants).toBe(2);
    expect(result.selectedWinnersCount).toBe(2);
    expect(result.page.totalItems).toBe(4);
    expect(result.page.items.map(({ number }) => number)).toEqual([3, 4, 1, 2]);
    expect(result.page.items.map(({ selected }) => selected)).toEqual([true, true, false, false]);
    expect(result.page.items.filter(({ selected }) => !selected).map(({ number }) => number)).toEqual([1, 2]);
    expect(result.page.items[1].missingResponse).toBe(true);
    expect(mocks.winners).toHaveBeenCalledWith({
      where: { formId: "form-local", workspaceId: "local-id" }, select: { responseToken: true },
    });
  });

  it("pagina sin renumerar y normaliza página y tamaño fuera de rango", async () => {
    mocks.responses.mockResolvedValue(Array.from({ length: 30 }, (_, index) => response(`token-${index}`, `${index}@example.invalid`, 1)));
    const result = await getAdminFormResponses("local-id", "form-remoto", { page: "999", pageSize: "24" });
    expect(result.page).toMatchObject({ currentPage: 2, totalPages: 2, totalItems: 30, itemsPerPage: 24 });
    expect(result.page.items.map(({ number }) => number)).toEqual([25, 26, 27, 28, 29, 30]);
    const invalid = await getAdminFormResponses("local-id", "form-remoto", { page: ["2"], pageSize: "all" });
    expect(invalid.page).toMatchObject({ currentPage: 1, itemsPerPage: 12 });
  });

  it("no mezcla ganadores reales con fixtures", async () => {
    mocks.fixture.mockReturnValue(true);
    const result = await getAdminFormResponses("local-id", "form-remoto");
    expect(result.isFixturePreview).toBe(true);
    expect(result.selectedWinnersCount).toBe(0);
    expect(mocks.winners).not.toHaveBeenCalled();
  });

  it.each(["resolve", "remoteWorkspace", "form"] as const)("convierte 404 remotos de %s en notFound", async (stage) => {
    mocks[stage].mockRejectedValue(new Error("REMOTE_404"));
    await expect(getAdminFormResponses("local-id", "form-remoto")).rejects.toThrow("NOT_FOUND");
    expect(mocks.responses).not.toHaveBeenCalled();
  });

  it.each(["remoteWorkspace", "form", "responses", "winners"] as const)("propaga errores de %s sin fingir una lista vacía", async (stage) => {
    const error = new Error("Servicio no disponible");
    mocks[stage].mockRejectedValue(error);
    await expect(getAdminFormResponses("local-id", "form-remoto")).rejects.toBe(error);
  });
});

describe("Página exclusiva de administración", () => {
  function renderPage() {
    return AdminFormResponsesPage({
      params: Promise.resolve({ workspaceId: "local-id", formId: "form-remoto" }),
      searchParams: Promise.resolve({}),
    }).then(renderToStaticMarkup);
  }

  it("mantiene el retorno a admin y muestra el vacío sin controles de edición", async () => {
    const html = await renderPage();
    expect(html).toContain('href="/admin/workspaces/local-id"');
    expect(html).toContain("Volver al workspace");
    expect(html).toContain("Aún no hay participantes");
    expect(html).toContain("Consulta de solo lectura");
    expect(html).not.toContain('href="/workspaces/');
    expect(html).not.toContain("<form");
  });

  it("renderiza participantes y ubicación sin datos privados ni enlaces cliente", async () => {
    mocks.responses.mockResolvedValue([response("token-privado", "persona@example.invalid", 1)]);
    const html = await renderPage();
    expect(html).toContain("#1");
    expect(html).toContain("Providencia");
    expect(html).toContain("Región Metropolitana de Santiago");
    expect(html).toContain('scope="col"');
    expect(html).toContain("relative overflow-x-auto");
    expect(html).not.toContain("Nombre Privado");
    expect(html).not.toContain("persona@example.invalid");
    expect(html).not.toContain("token-privado");
    expect(html).not.toContain('href="/workspaces/');
    expect(html).not.toContain("<form");
  });

  it("distingue ganadores sin respuesta del formulario sin participantes", async () => {
    mocks.winners.mockResolvedValue([{ responseToken: "eliminado" }]);
    const html = await renderPage();
    expect(html).toContain("Participante no disponible");
    expect(html).toContain("Ganador guardado");
    expect(html).not.toContain("Aún no hay participantes");
    expect(html).not.toContain("eliminado");
  });

  it("identifica la vista previa de fixtures", async () => {
    mocks.fixture.mockReturnValue(true);
    expect(await renderPage()).toContain("Vista previa con respuestas sintéticas");
  });
});