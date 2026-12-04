"use server";

import { notFound, redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getWorkspaceAccessContext } from "@/features/admin/workspaces/services/workspace-access";
import { supportsAdditionalLongTextQuestion } from "../../../../config/radio-workspaces";
import {
  duplicateTypeformForm,
  findWorkspaceFormsByTitle,
  formBelongsToWorkspace,
  getTypeformForm,
  resolveWorkspaceTypeformId,
} from "@/features/typeform/services/typeform.service";
import type { DuplicateFormResult } from "@/features/typeform/types/duplicate-form";
import { prisma } from "@/lib/prisma";
import { createAuditLog } from "@/features/admin/audit/services/audit-log.service";
import { getWorkspaceFormsListPath } from "@/features/typeform/utils/form-redirect";
import { parseExtraLongTextQuestionTitle } from "@/features/typeform/utils/extra-long-text-question";

type Workspace = { id: string; typeformId: string };

const MAX_EXTRA_QUESTION_LINEAGE_DEPTH = 10;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function getFormFieldRef(field: unknown) {
  return isRecord(field) && typeof field.ref === "string" ? field.ref : null;
}

function isLegacyAppExtraQuestion(field: unknown) {
  if (
    !isRecord(field) ||
    field.type !== "long_text" ||
    typeof field.ref !== "string"
  ) {
    return false;
  }

  const validations = field.validations;
  const properties = field.properties;

  return (
    UUID_PATTERN.test(field.ref) &&
    isRecord(validations) &&
    validations.required === true &&
    isRecord(properties) &&
    Object.keys(properties).length === 0
  );
}

function getSourceFormId(metadata: unknown) {
  if (!isRecord(metadata) || typeof metadata.sourceFormId !== "string") {
    return null;
  }

  return metadata.sourceFormId.trim() || null;
}

// Older copies used UUID refs, so inspect audited clone ancestry to find app-added questions.
async function getPreviousAppExtraQuestionRefs(
  workspaceId: string,
  formId: string,
  initialForm?: Awaited<ReturnType<typeof getTypeformForm>>,
) {
  const refs = new Set<string>();
  const seenFormIds = new Set([formId]);
  let currentFormId = formId;
  let currentForm = initialForm;

  for (let depth = 0; depth < MAX_EXTRA_QUESTION_LINEAGE_DEPTH; depth++) {
    const cloneAudit = await prisma.auditLog.findFirst({
      where: {
        action: "FORM_CLONED",
        formId: currentFormId,
        workspaceId,
      },
      orderBy: { createdAt: "desc" },
      select: { metadata: true },
    });

    if (!cloneAudit) {
      break;
    }

    const sourceFormId = getSourceFormId(cloneAudit.metadata);

    if (!sourceFormId || seenFormIds.has(sourceFormId)) {
      break;
    }

    seenFormIds.add(sourceFormId);
    const childForm = currentForm ?? (await getTypeformForm(currentFormId));
    const parentForm = await getTypeformForm(sourceFormId);

    if (!Array.isArray(childForm.fields) || !Array.isArray(parentForm.fields)) {
      throw new Error(
        "Typeform no devolvió los campos necesarios para verificar la copia.",
      );
    }

    const parentRefs = new Set(
      parentForm.fields
        .map(getFormFieldRef)
        .filter((ref): ref is string => ref !== null),
    );

    for (const field of childForm.fields) {
      const ref = getFormFieldRef(field);

      if (ref && !parentRefs.has(ref) && isLegacyAppExtraQuestion(field)) {
        refs.add(ref);
      }
    }

    currentFormId = sourceFormId;
    currentForm = parentForm;
  }

  return [...refs];
}

function revalidateForms(workspace: Workspace) {
  for (const path of [
    `/workspaces/${workspace.id}/forms`,
    `/admin/workspaces/${workspace.typeformId}`,
  ]) {
    try {
      revalidatePath(path);
    } catch (error) {
      // Cache failure must not turn an existing copy into a creation failure.
      console.error("[DUPLICATE_FORM] Failed to revalidate forms", error);
    }
  }
}

function pendingRegistration(
  workspace: Workspace,
  createdFormId: string,
  title: string,
): DuplicateFormResult {
  revalidateForms(workspace);
  return {
    status: "partial",
    createdFormId,
    title,
    message:
      "El formulario ya existe en Typeform. No vuelvas a crear otra copia; recupera su registro para completarlo más tarde.",
  };
}

export async function duplicateFormAction(
  workspaceId: string,
  sourceFormId: string,
  formData: FormData,
): Promise<DuplicateFormResult> {
  const { user, workspace, canCreateForms } =
    await getWorkspaceAccessContext(workspaceId);

  if (!canCreateForms) {
    notFound();
  }

  const rawTitle = formData.get("title");
  const title = typeof rawTitle === "string" ? rawTitle.trim() : "";

  if (!title) {
    return {
      status: "failed",
      message: "Debes ingresar un nombre para el formulario duplicado",
      retrySafe: true,
    };
  }

  const extraQuestion = parseExtraLongTextQuestionTitle(
    formData,
    supportsAdditionalLongTextQuestion(workspace),
  );

  if (!extraQuestion.ok) {
    return {
      status: "failed",
      message: extraQuestion.message,
      retrySafe: true,
    };
  }

  // Explicit confirmation permits legitimate repeated titles. The duplicate
  // service still checks source membership before creating the remote copy.
  if (formData.get("_allowSameTitle") !== "1") {
    let matches: Awaited<ReturnType<typeof findWorkspaceFormsByTitle>>;
    try {
      matches = await findWorkspaceFormsByTitle(workspace.typeformId, title);
    } catch {
      return {
        status: "failed",
        message:
          "No pudimos comprobar el nombre del formulario. No se creó ninguna copia; vuelve a intentarlo.",
        retrySafe: true,
      };
    }
    if (matches.length > 0) {
      return {
        status: "name-conflict",
        message:
          "Ya existen formularios con este nombre en el workspace. Confirma si deseas crear otra copia con el mismo nombre.",
        matches,
      };
    }
  }

  let previousExtraQuestionRefs: string[] = [];
  let baseForm: Awaited<ReturnType<typeof getTypeformForm>> | undefined;

  if (extraQuestion.title) {
    try {
      previousExtraQuestionRefs = await getPreviousAppExtraQuestionRefs(
        workspace.id,
        sourceFormId,
      );
    } catch {
      return {
        status: "failed",
        message:
          "No pudimos revisar las preguntas extra del formulario base. No se creó una copia; vuelve a intentarlo.",
        retrySafe: true,
      };
    }
  } else if (supportsAdditionalLongTextQuestion(workspace)) {
    let baseFormForDuplication: Awaited<ReturnType<typeof getTypeformForm>>;
    let canonicalWorkspaceId: string;

    try {
      [baseFormForDuplication, canonicalWorkspaceId] = await Promise.all([
        getTypeformForm(sourceFormId),
        resolveWorkspaceTypeformId(workspace.typeformId),
      ]);
    } catch {
      return {
        status: "failed",
        message:
          "No pudimos verificar el formulario base. No se creó ninguna copia; vuelve a intentarlo.",
        retrySafe: true,
      };
    }

    if (!formBelongsToWorkspace(baseFormForDuplication, canonicalWorkspaceId)) {
      notFound();
    }

    baseForm = baseFormForDuplication;

    if (
      Array.isArray(baseFormForDuplication.fields) &&
      baseFormForDuplication.fields.some(isLegacyAppExtraQuestion)
    ) {
      try {
        previousExtraQuestionRefs = await getPreviousAppExtraQuestionRefs(
          workspace.id,
          sourceFormId,
          baseFormForDuplication,
        );
      } catch {
        return {
          status: "failed",
          message:
            "No pudimos revisar las preguntas extra del formulario base. No se creó una copia; vuelve a intentarlo.",
          retrySafe: true,
        };
      }
    }
  }

  // Create API documents no maximum length for the form's title:
  // https://www.typeform.com/developers/create/reference/create-form/
  let duplicated: Awaited<ReturnType<typeof duplicateTypeformForm>>;
  try {
    duplicated = await duplicateTypeformForm({
      formId: sourceFormId,
      workspaceTypeformId: workspace.typeformId,
      title,
      ...(extraQuestion.title
        ? { extraQuestionTitle: extraQuestion.title }
        : {}),
      ...(baseForm ? { baseForm } : {}),
      ...(previousExtraQuestionRefs.length > 0
        ? { previousExtraQuestionRefs }
        : {}),
    });
  } catch {
    // Without an ID we cannot know whether the provider accepted the POST.
    revalidateForms(workspace);
    return {
      status: "failed",
      message:
        "No se pudo confirmar la creación en Typeform. Revisa el listado de formularios antes de reintentar para evitar otra copia.",
      retrySafe: false,
    };
  }

  if (!duplicated) {
    notFound();
  }

  const createdFormId = duplicated.createdForm.id;

  try {
    await prisma.form.upsert({
      where: { typeformId: createdFormId, workspaceId: workspace.id },
      create: {
        title,
        description: `Duplicado desde ${duplicated.baseForm.title}`,
        typeformId: createdFormId,
        selfUrl: duplicated.createdForm.self?.href ?? null,
        workspaceId: workspace.id,
      },
      update: {
        title,
        description: `Duplicado desde ${duplicated.baseForm.title}`,
        selfUrl: duplicated.createdForm.self?.href ?? null,
      },
    });
  } catch {
    return pendingRegistration(workspace, createdFormId, title);
  }

  try {
    await createAuditLog({
      action: "FORM_CLONED",
      actor: user,
      target: { type: "form", id: createdFormId },
      context: {
        workspaceId: workspace.id,
        workspaceName: workspace.name,
        formId: createdFormId,
        formTitle: title,
        metadata: {
          sourceFormId,
          sourceFormTitle: duplicated.baseForm.title ?? null,
        },
      },
    });
  } catch (error) {
    console.error("[DUPLICATE_FORM] Failed to audit persisted copy", error);
  }

  revalidateForms(workspace);

  if (formData.get("_skipRedirect") === "1") {
    return { status: "success", form: { id: createdFormId, title } };
  }

  redirect(getWorkspaceFormsListPath(workspace.id));
}

export async function recoverDuplicatedFormAction(
  workspaceId: string,
  sourceFormId: string,
  createdFormId: string,
): Promise<DuplicateFormResult> {
  const { workspace, canCreateForms } =
    await getWorkspaceAccessContext(workspaceId);

  if (!canCreateForms) {
    notFound();
  }

  sourceFormId = sourceFormId.trim();
  createdFormId = createdFormId.trim();
  if (!sourceFormId || !createdFormId || sourceFormId === createdFormId) {
    return {
      status: "failed",
      message:
        "Se requieren dos identificadores de formulario distintos y no vacíos.",
      retrySafe: true,
    };
  }

  let remote: Awaited<ReturnType<typeof getTypeformForm>>[];
  let canonicalWorkspaceId: string;
  try {
    [canonicalWorkspaceId, ...remote] = await Promise.all([
      resolveWorkspaceTypeformId(workspace.typeformId),
      getTypeformForm(sourceFormId),
      getTypeformForm(createdFormId),
    ]);
  } catch {
    return pendingRegistration(workspace, createdFormId, "Formulario creado");
  }

  const [sourceForm, destinationForm] = remote;
  if (
    sourceForm.id !== sourceFormId ||
    destinationForm.id !== createdFormId ||
    !formBelongsToWorkspace(sourceForm, canonicalWorkspaceId) ||
    !formBelongsToWorkspace(destinationForm, canonicalWorkspaceId)
  ) {
    notFound();
  }

  const title = destinationForm.title;
  let existing;
  try {
    existing = await prisma.form.findUnique({
      where: { typeformId: createdFormId },
    });
  } catch {
    return pendingRegistration(workspace, createdFormId, title);
  }

  if (existing && existing.workspaceId !== workspace.id) {
    notFound();
  }

  try {
    await prisma.form.upsert({
      // Scope the update too: a concurrent foreign registration must fail the
      // unique typeformId constraint, never be reassigned to this workspace.
      where: { typeformId: createdFormId, workspaceId: workspace.id },
      create: {
        typeformId: createdFormId,
        title,
        selfUrl: destinationForm.self?.href ?? null,
        workspaceId: workspace.id,
      },
      update: {},
    });
  } catch {
    const concurrent = await prisma.form
      .findUnique({ where: { typeformId: createdFormId } })
      .catch(() => null);
    if (concurrent && concurrent.workspaceId !== workspace.id) {
      notFound();
    }
    return pendingRegistration(workspace, createdFormId, title);
  }

  // Recovery only registers an existing remote form. Client-supplied IDs do
  // not prove clone provenance, so do not invent a FORM_CLONED audit event or
  // a "Duplicado desde" description here. This path never creates remotely.
  revalidateForms(workspace);
  return { status: "success", form: { id: createdFormId, title } };
}
